const { getDatabase } = require('firebase-admin/database');
const { getMessaging } = require('firebase-admin/messaging');
const { initializeApp } = require('firebase-admin/app');
const { logger } = require('firebase-functions');
const { onValueCreated, onValueWritten } = require('firebase-functions/v2/database');
const { HttpsError, onCall } = require('firebase-functions/v2/https');

const ADMIN_UID = 'We2k838paUUWzdkXaMhRkVid9O83';
const REGION = 'us-central1';
const DATABASE_INSTANCE = 'bakkal-30cfb-default-rtdb';
const DATABASE_URL = `https://${DATABASE_INSTANCE}.firebaseio.com`;
const MAX_MULTICAST_TOKENS = 500;
const MAX_EXPO_PUSH_MESSAGES = 100;
const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const EXPO_PUSH_TOKEN_PATTERN = /^(Expo|Exponent)PushToken\[[^\]\s]{1,1024}\]$/;
const IMPORTANT_SALE_TOTAL_TRY = 1000;
const IMPORTANT_SALE_ITEM_COUNT = 20;
const IMPORTANT_SALE_LINE_COUNT = 5;
const SIGNIFICANT_STOCK_DELTA = 20;

initializeApp({ databaseURL: DATABASE_URL });

const database = getDatabase();

const currencyFormatter = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
});
const quantityFormatter = new Intl.NumberFormat('tr-TR', {
  maximumFractionDigits: 2,
});

function assertAdminRequest(request) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Firebase hesabıyla giriş yapmalısınız.');
  }

  if (request.auth.uid !== ADMIN_UID) {
    throw new HttpsError('permission-denied', 'Bu işlem yalnızca yöneticiye açıktır.');
  }
}

function assertValidUid(uid) {
  if (typeof uid !== 'string' || !UID_PATTERN.test(uid)) {
    throw new HttpsError('invalid-argument', 'Geçerli bir kullanıcı seçilmedi.');
  }
  return uid;
}

function normalizeNotificationText(value, fieldName, maxLength) {
  if (typeof value !== 'string') {
    throw new HttpsError('invalid-argument', `${fieldName} metin olmalıdır.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new HttpsError('invalid-argument', `${fieldName} boş bırakılamaz.`);
  }
  if (trimmed.length > maxLength) {
    throw new HttpsError(
      'invalid-argument',
      `${fieldName} en fazla ${maxLength} karakter olabilir.`
    );
  }
  return trimmed;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function toFiniteNumber(value, fallback = null) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function formatQuantity(value, unit) {
  const unitLabel = unit === 'Kg' ? 'Kg' : 'Adet';
  return `${quantityFormatter.format(value)} ${unitLabel}`;
}

function getStockLevel(stock, minimumStock) {
  if (stock <= 0) {
    return 'out';
  }
  if (stock <= minimumStock) {
    return 'critical';
  }
  return 'normal';
}

function collectValidPushTokens(uid, tokenRecords, tokenMap, malformedRefs) {
  if (!isRecord(tokenRecords)) {
    return 0;
  }

  let validEntries = 0;
  for (const [tokenId, record] of Object.entries(tokenRecords)) {
    if (!isRecord(record) || !['android', 'web'].includes(record.platform)) {
      continue;
    }

    if (typeof record.token !== 'string' || record.token.trim().length === 0) {
      malformedRefs.push(database.ref(`pushTokens/${uid}/${tokenId}`));
      continue;
    }

    validEntries += 1;
    const refs = tokenMap.get(record.token) ?? [];
    refs.push(database.ref(`pushTokens/${uid}/${tokenId}`));
    tokenMap.set(record.token, refs);
  }
  return validEntries;
}

function collectValidExpoPushTokens(uid, tokenRecords, tokenMap, malformedRefs, tokenIds) {
  if (!isRecord(tokenRecords)) {
    return 0;
  }

  let validEntries = 0;
  for (const [tokenId, record] of Object.entries(tokenRecords)) {
    if (!isRecord(record) || record.platform !== 'android') {
      continue;
    }

    if (
      typeof record.token !== 'string' ||
      !EXPO_PUSH_TOKEN_PATTERN.test(record.token)
    ) {
      malformedRefs.push(database.ref(`users/${uid}/pushTokens/${tokenId}`));
      continue;
    }

    validEntries += 1;
    tokenIds.add(tokenId);
    const refs = tokenMap.get(record.token) ?? [];
    refs.push(database.ref(`users/${uid}/pushTokens/${tokenId}`));
    tokenMap.set(record.token, refs);
  }
  return validEntries;
}

function collectValidAdminFcmTokens(
  uid,
  tokenRecords,
  expoTokenIds,
  tokenMap,
  malformedRefs
) {
  if (!isRecord(tokenRecords)) {
    return 0;
  }

  let validEntries = 0;
  for (const [tokenId, record] of Object.entries(tokenRecords)) {
    if (!isRecord(record) || !['android', 'web'].includes(record.platform)) {
      continue;
    }

    if (record.platform === 'android' && expoTokenIds.has(tokenId)) {
      continue;
    }

    if (typeof record.token !== 'string' || record.token.trim().length === 0) {
      malformedRefs.push(database.ref(`pushTokens/${uid}/${tokenId}`));
      continue;
    }

    validEntries += 1;
    const refs = tokenMap.get(record.token) ?? [];
    refs.push(database.ref(`pushTokens/${uid}/${tokenId}`));
    tokenMap.set(record.token, refs);
  }
  return validEntries;
}

async function cleanupTokenRefs(refs, reason) {
  if (refs.length === 0) {
    return;
  }
  const results = await Promise.allSettled(refs.map((reference) => reference.remove()));
  if (results.some((result) => result.status === 'rejected')) {
    logger.warn(`One or more push token records could not be removed (${reason}).`);
  }
}

async function sendToTokenMap(tokenMap, malformedRefs, { title, body, data }) {
  await cleanupTokenRefs(malformedRefs, 'malformed');

  const uniqueTokens = [...tokenMap.keys()];
  if (uniqueTokens.length === 0) {
    return {
      attemptedCount: 0,
      successCount: 0,
      failureCount: 0,
    };
  }

  let successCount = 0;
  let failureCount = 0;
  const invalidTokenRefs = [];

  for (let offset = 0; offset < uniqueTokens.length; offset += MAX_MULTICAST_TOKENS) {
    const batchTokens = uniqueTokens.slice(offset, offset + MAX_MULTICAST_TOKENS);
    const sendResult = await getMessaging().sendEachForMulticast({
      tokens: batchTokens,
      notification: { title, body },
      android: {
        priority: 'high',
        notification: { channelId: 'default', sound: 'default' },
      },
      webpush: {
        notification: { icon: '/favicon.ico' },
      },
      data,
    });

    successCount += sendResult.successCount;
    failureCount += sendResult.failureCount;

    sendResult.responses.forEach((response, index) => {
      if (
        ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(
          response.error?.code
        )
      ) {
        const refs = tokenMap.get(batchTokens[index]) ?? [];
        invalidTokenRefs.push(...refs);
      }
    });
  }

  await cleanupTokenRefs(invalidTokenRefs, 'invalid-fcm-token');

  return {
    attemptedCount: uniqueTokens.length,
    successCount,
    failureCount,
  };
}

async function sendExpoTokenMap(tokenMap, { title, body, data }) {
  const uniqueTokens = [...tokenMap.keys()];
  let successCount = 0;
  let failureCount = 0;
  const errors = [];
  const invalidTokenRefs = [];

  for (
    let offset = 0;
    offset < uniqueTokens.length;
    offset += MAX_EXPO_PUSH_MESSAGES
  ) {
    const batchTokens = uniqueTokens.slice(offset, offset + MAX_EXPO_PUSH_MESSAGES);
    let response;
    try {
      response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify(
          batchTokens.map((token) => ({
            to: token,
            sound: 'default',
            title,
            body,
            data,
            channelId: 'default',
          }))
        ),
      });
    } catch (error) {
      logger.error('Expo Push API request failed.', {
        error: error instanceof Error ? error.message : String(error),
      });
      failureCount += batchTokens.length;
      errors.push('Expo Push API bağlantısı başarısız oldu.');
      continue;
    }

    let result;
    try {
      result = await response.json();
    } catch (error) {
      logger.error('Expo Push API returned invalid JSON.', {
        status: response.status,
        error: error instanceof Error ? error.message : String(error),
      });
      failureCount += batchTokens.length;
      errors.push(`Expo Push API geçersiz yanıt verdi (HTTP ${response.status}).`);
      continue;
    }

    if (!response.ok || !isRecord(result) || !Array.isArray(result.data)) {
      logger.error('Expo Push API rejected a batch.', {
        status: response.status,
        errors: result?.errors,
      });
      failureCount += batchTokens.length;
      errors.push(`Expo Push API isteği reddetti (HTTP ${response.status}).`);
      continue;
    }

    if (result.data.length !== batchTokens.length) {
      logger.error('Expo Push API ticket count did not match the batch size.', {
        expected: batchTokens.length,
        received: result.data.length,
      });
      failureCount += batchTokens.length;
      errors.push('Expo Push API beklenmeyen sayıda sonuç döndürdü.');
      continue;
    }

    result.data.forEach((ticket, index) => {
      if (isRecord(ticket) && ticket.status === 'ok') {
        successCount += 1;
        return;
      }

      failureCount += 1;
      const errorCode = isRecord(ticket) && isRecord(ticket.details)
        ? ticket.details.error
        : null;
      if (errorCode === 'DeviceNotRegistered') {
        const refs = tokenMap.get(batchTokens[index]) ?? [];
        invalidTokenRefs.push(...refs);
      }

      if (typeof errorCode === 'string') {
        errors.push(errorCode);
      } else {
        errors.push('Expo Push bildirimi kabul edilmedi.');
      }
    });
  }

  await cleanupTokenRefs(invalidTokenRefs, 'invalid-expo-push-token');

  return {
    attemptedCount: uniqueTokens.length,
    successCount,
    failureCount,
    errors: [...new Set(errors)],
  };
}

async function sendNotificationToSingleUser(uid, payload, { requireTokens = false } = {}) {
  const [userSnapshot, tokensSnapshot] = await Promise.all([
    database.ref(`users/${uid}`).get(),
    database.ref(`pushTokens/${uid}`).get(),
  ]);

  if (!userSnapshot.exists()) {
    if (requireTokens) {
      throw new HttpsError('not-found', 'Kullanıcı bulunamadı.');
    }
    return null;
  }

  if (userSnapshot.child('banned').val() === true) {
    if (requireTokens) {
      throw new HttpsError('failed-precondition', 'Askıya alınmış kullanıcıya bildirim gönderilemez.');
    }
    return null;
  }

  const tokenMap = new Map();
  const malformedRefs = [];
  collectValidPushTokens(uid, tokensSnapshot.val(), tokenMap, malformedRefs);

  if (tokenMap.size === 0) {
    await cleanupTokenRefs(malformedRefs, 'malformed');
    if (requireTokens) {
      throw new HttpsError(
        'failed-precondition',
        'Bu kullanıcı için kayıtlı bir bildirim cihazı yok. Uygulamada bildirim iznini açın.'
      );
    }
    return { attemptedCount: 0, successCount: 0, failureCount: 0 };
  }

  return sendToTokenMap(tokenMap, malformedRefs, payload);
}

async function sendAdminNotificationToUsers(
  userEntries,
  legacyTokensByUid,
  payload,
  { requireTokens = false } = {}
) {
  const expoTokenMap = new Map();
  const webTokenMap = new Map();
  const malformedRefs = [];
  let targetedUserCount = 0;
  let usersWithTokensCount = 0;

  for (const [uid, userRecord] of userEntries) {
    if (!UID_PATTERN.test(uid) || !isRecord(userRecord) || userRecord.banned === true) {
      continue;
    }

    targetedUserCount += 1;
    const expoTokenIds = new Set();
    const expoTokenCount = collectValidExpoPushTokens(
      uid,
      userRecord.pushTokens,
      expoTokenMap,
      malformedRefs,
      expoTokenIds
    );
    const fcmTokenCount = collectValidAdminFcmTokens(
      uid,
      legacyTokensByUid[uid],
      expoTokenIds,
      webTokenMap,
      malformedRefs
    );
    if (expoTokenCount > 0 || fcmTokenCount > 0) {
      usersWithTokensCount += 1;
    }
  }

  await cleanupTokenRefs(malformedRefs, 'malformed-admin-push-token');

  const attemptedDeviceCount = expoTokenMap.size + webTokenMap.size;
  if (attemptedDeviceCount === 0) {
    if (requireTokens) {
      throw new HttpsError(
        'failed-precondition',
        'Bu kullanıcı için geçerli Android Expo veya Web FCM tokenı bulunamadı.'
      );
    }
    throw new HttpsError(
      'failed-precondition',
      'Bildirim izni vermiş aktif Android veya Web kullanıcısı bulunamadı.'
    );
  }

  const [expoOutcome, webOutcome] = await Promise.allSettled([
    sendExpoTokenMap(expoTokenMap, payload),
    sendToTokenMap(webTokenMap, [], payload),
  ]);
  let expoResult = {
    attemptedCount: expoTokenMap.size,
    successCount: 0,
    failureCount: expoTokenMap.size,
    errors: [],
  };
  let webResult = {
    attemptedCount: webTokenMap.size,
    successCount: 0,
    failureCount: webTokenMap.size,
    errors: [],
  };

  if (expoOutcome.status === 'fulfilled') {
    expoResult = expoOutcome.value;
  } else {
    logger.error('Expo Push notification batch failed.', {
      error:
        expoOutcome.reason instanceof Error
          ? expoOutcome.reason.message
          : String(expoOutcome.reason),
    });
    expoResult.errors = ['Android Expo Push gönderimi tamamlanamadı.'];
  }

  if (webOutcome.status === 'fulfilled') {
    webResult = { ...webOutcome.value, errors: [] };
  } else {
    logger.error('Web FCM notification batch failed.', {
      error:
        webOutcome.reason instanceof Error
          ? webOutcome.reason.message
          : String(webOutcome.reason),
    });
    webResult.errors = ['Web FCM gönderimi tamamlanamadı.'];
  }

  return {
    targetedUserCount,
    usersWithTokensCount,
    attemptedDeviceCount,
    successCount: expoResult.successCount + webResult.successCount,
    failureCount: expoResult.failureCount + webResult.failureCount,
    errors: [...new Set([...expoResult.errors, ...webResult.errors])],
  };
}

exports.getAdminPushTokens = onCall(
  { region: REGION, maxInstances: 1, timeoutSeconds: 15 },
  async (request) => {
    assertAdminRequest(request);
    const targetUid = assertValidUid(request.data?.targetUid);

    const [userSnapshot, tokensSnapshot] = await Promise.all([
      database.ref(`users/${targetUid}`).get(),
      database.ref(`pushTokens/${targetUid}`).get(),
    ]);

    if (!userSnapshot.exists()) {
      throw new HttpsError('not-found', 'Kullanıcı bulunamadı.');
    }

    const tokenMap = new Map();
    const malformedRefs = [];
    collectValidPushTokens(targetUid, tokensSnapshot.val(), tokenMap, malformedRefs);

    return { tokens: [...tokenMap.keys()].slice(0, MAX_MULTICAST_TOKENS) };
  }
);

exports.sendAdminTestNotification = onCall(
  { region: REGION, maxInstances: 1, timeoutSeconds: 30 },
  async (request) => {
    assertAdminRequest(request);
    const targetUid = assertValidUid(request.data?.targetUid);

    const title =
      typeof request.data?.title === 'string' && request.data.title.trim()
        ? normalizeNotificationText(request.data.title, 'Bildirim başlığı', 120)
        : 'Bakkalım bildirim testi';
    const body =
      typeof request.data?.body === 'string' && request.data.body.trim()
        ? normalizeNotificationText(request.data.body, 'Bildirim mesajı', 500)
        : 'Test bildirimi yönetici panelinden gönderildi.';

    return sendNotificationToSingleUser(
      targetUid,
      {
        title,
        body,
        data: { type: 'admin-test' },
      },
      { requireTokens: true }
    );
  }
);

exports.sendAdminNotification = onCall(
  { region: REGION, maxInstances: 1, timeoutSeconds: 60 },
  async (request) => {
    assertAdminRequest(request);

    const scope = request.data?.scope === 'user' ? 'user' : 'all';
    const title = normalizeNotificationText(request.data?.title, 'Bildirim başlığı', 120);
    const body = normalizeNotificationText(request.data?.body, 'Bildirim mesajı', 500);

    const requestId = request.data?.requestId;
    if (requestId !== undefined) {
      if (typeof requestId !== 'string' || !REQUEST_ID_PATTERN.test(requestId)) {
        throw new HttpsError('invalid-argument', 'Geçersiz istek kimliği.');
      }

      const idempotencyResult = await database
        .ref(`notificationState/adminRequests/${requestId}`)
        .transaction((current) => {
          if (current !== null) {
            return;
          }
          return {
            scope,
            createdAt: Date.now(),
          };
        });

      if (!idempotencyResult.committed) {
        throw new HttpsError(
          'already-exists',
          'Bu bildirim isteği zaten işlendi. Mükerrer gönderim engellendi.'
        );
      }
    }

    if (scope === 'user') {
      const targetUid = assertValidUid(request.data?.targetUid);
      const result = await sendNotificationToSingleUser(
        targetUid,
        {
          title,
          body,
          data: { type: 'admin-direct', targetUid },
        },
        { requireTokens: true }
      );

      return {
        scope: 'user',
        targetedUserCount: 1,
        usersWithTokensCount: result.attemptedCount > 0 ? 1 : 0,
        attemptedDeviceCount: result.attemptedCount,
        successCount: result.successCount,
        failureCount: result.failureCount,
      };
    }

    const [usersSnapshot, allTokensSnapshot] = await Promise.all([
      database.ref('users').get(),
      database.ref('pushTokens').get(),
    ]);

    const usersVal = isRecord(usersSnapshot.val()) ? usersSnapshot.val() : {};
    const allTokensVal = isRecord(allTokensSnapshot.val()) ? allTokensSnapshot.val() : {};

    const tokenMap = new Map();
    const malformedRefs = [];
    let targetedUserCount = 0;
    let usersWithTokensCount = 0;

    for (const [uid, userRecord] of Object.entries(usersVal)) {
      if (!UID_PATTERN.test(uid) || !isRecord(userRecord) || userRecord.banned === true) {
        continue;
      }

      targetedUserCount += 1;
      const beforeSize = tokenMap.size;
      const validEntries = collectValidPushTokens(uid, allTokensVal[uid], tokenMap, malformedRefs);
      if (validEntries > 0 || tokenMap.size > beforeSize) {
        usersWithTokensCount += 1;
      }
    }

    if (tokenMap.size === 0) {
      await cleanupTokenRefs(malformedRefs, 'malformed');
      throw new HttpsError(
        'failed-precondition',
        'Bildirim izni vermiş aktif kullanıcı bulunamadı.'
      );
    }

    const result = await sendToTokenMap(tokenMap, malformedRefs, {
      title,
      body,
      data: { type: 'admin-broadcast' },
    });

    return {
      scope: 'all',
      targetedUserCount,
      usersWithTokensCount,
      attemptedDeviceCount: result.attemptedCount,
      successCount: result.successCount,
      failureCount: result.failureCount,
    };
  }
);

exports.sendNotification = onCall(
  { region: REGION, maxInstances: 1, timeoutSeconds: 120 },
  async (request) => {
    assertAdminRequest(request);

    const scope = request.data?.scope;
    if (scope !== 'user' && scope !== 'all') {
      throw new HttpsError('invalid-argument', 'Bildirim hedefi user veya all olmalıdır.');
    }

    const title = normalizeNotificationText(request.data?.title, 'Bildirim başlığı', 120);
    const body = normalizeNotificationText(request.data?.body, 'Bildirim mesajı', 500);
    const requestId = request.data?.requestId;
    if (typeof requestId !== 'string' || !REQUEST_ID_PATTERN.test(requestId)) {
      throw new HttpsError('invalid-argument', 'Geçersiz istek kimliği.');
    }

    const idempotencyResult = await database
      .ref(`notificationState/adminRequests/${requestId}`)
      .transaction((current) => {
        if (current !== null) {
          return;
        }
        return {
          scope,
          createdAt: Date.now(),
        };
      });

    if (!idempotencyResult.committed) {
      throw new HttpsError(
        'already-exists',
        'Bu bildirim isteği zaten işlendi. Mükerrer gönderim engellendi.'
      );
    }

    let userEntries;
    let legacyTokensByUid;
    let targetUid;

    if (scope === 'user') {
      targetUid = assertValidUid(request.data?.targetUid);
      const [userSnapshot, tokensSnapshot] = await Promise.all([
        database.ref(`users/${targetUid}`).get(),
        database.ref(`pushTokens/${targetUid}`).get(),
      ]);

      if (!userSnapshot.exists()) {
        throw new HttpsError('not-found', 'Kullanıcı bulunamadı.');
      }

      const userRecord = userSnapshot.val();
      if (!isRecord(userRecord)) {
        throw new HttpsError('failed-precondition', 'Kullanıcı kaydı geçersiz.');
      }
      if (userRecord.banned === true) {
        throw new HttpsError(
          'failed-precondition',
          'Askıya alınmış kullanıcıya bildirim gönderilemez.'
        );
      }

      userEntries = [[targetUid, userRecord]];
      legacyTokensByUid = { [targetUid]: tokensSnapshot.val() };
    } else {
      const [usersSnapshot, tokensSnapshot] = await Promise.all([
        database.ref('users').get(),
        database.ref('pushTokens').get(),
      ]);
      const usersValue = usersSnapshot.val();
      const tokensValue = tokensSnapshot.val();

      userEntries = isRecord(usersValue) ? Object.entries(usersValue) : [];
      legacyTokensByUid = isRecord(tokensValue) ? tokensValue : {};
    }

    const result = await sendAdminNotificationToUsers(
      userEntries,
      legacyTokensByUid,
      {
        title,
        body,
        data: {
          type: scope === 'user' ? 'admin-direct' : 'admin-broadcast',
          ...(targetUid ? { targetUid } : {}),
        },
      },
      { requireTokens: scope === 'user' }
    );

    return {
      scope,
      ...result,
    };
  }
);

exports.onProductStockWritten = onValueWritten(
  {
    ref: '/products/{uid}/{productId}',
    instance: DATABASE_INSTANCE,
    region: REGION,
    maxInstances: 1,
    timeoutSeconds: 30,
  },
  async (event) => {
    const { uid, productId } = event.params;
    if (!UID_PATTERN.test(uid) || !UID_PATTERN.test(productId)) {
      return;
    }

    const stateRef = database.ref(`notificationState/products/${uid}/${productId}`);
    if (!event.data.after.exists()) {
      await stateRef.remove().catch(() => {});
      return;
    }

    const afterVal = event.data.after.val();
    if (!isRecord(afterVal)) {
      return;
    }

    const afterStock = toFiniteNumber(afterVal.stok);
    if (afterStock === null) {
      return;
    }

    const afterMinStock = Math.max(0, toFiniteNumber(afterVal.minimumStok, 0));
    const afterLevel = getStockLevel(afterStock, afterMinStock);
    const unit = afterVal.birim === 'Kg' ? 'Kg' : 'Adet';
    const productName =
      typeof afterVal.ad === 'string' && afterVal.ad.trim() ? afterVal.ad.trim() : 'Ürün';

    const beforeVal = event.data.before.exists() && isRecord(event.data.before.val())
      ? event.data.before.val()
      : null;
    const beforeStockValue = beforeVal ? toFiniteNumber(beforeVal.stok) : null;
    const beforeMinStockValue = beforeVal
      ? Math.max(0, toFiniteNumber(beforeVal.minimumStok, 0))
      : 0;

    let decision = null;
    let stockDelta = 0;

    const txResult = await stateRef.transaction((current) => {
      decision = null;
      stockDelta = 0;

      if (isRecord(current) && current.lastEventId === event.id) {
        return;
      }

      const prevLevel =
        isRecord(current) && typeof current.lastLevel === 'string'
          ? current.lastLevel
          : beforeStockValue !== null
            ? getStockLevel(beforeStockValue, beforeMinStockValue)
            : null;
      const prevStock =
        beforeStockValue !== null
          ? beforeStockValue
          : isRecord(current)
            ? toFiniteNumber(current.lastStock)
            : null;

      if (afterLevel === 'out' && prevLevel !== 'out') {
        decision = 'out';
      } else if (
        afterLevel === 'critical' &&
        (prevLevel === null || prevLevel === 'normal')
      ) {
        decision = 'critical';
      } else if (prevStock !== null) {
        stockDelta = afterStock - prevStock;
        const absDelta = Math.abs(stockDelta);
        const significantByPercent =
          prevStock >= 10 && absDelta / prevStock >= 0.5 && absDelta >= 5;
        if (absDelta >= SIGNIFICANT_STOCK_DELTA || significantByPercent) {
          decision = 'movement';
        }
      }

      return {
        lastEventId: event.id,
        lastLevel: afterLevel,
        lastStock: afterStock,
        lastNotificationType:
          decision ?? (isRecord(current) ? current.lastNotificationType ?? null : null),
        updatedAt: Date.now(),
      };
    });

    if (!txResult.committed || !decision) {
      return;
    }

    let payload;
    if (decision === 'out') {
      payload = {
        title: 'Stok Tükendi',
        body: `${productName} stoğu sıfırlandı. Yeni stok girişi yapmanız gerekiyor.`,
        data: { type: 'stock-out', productId },
      };
    } else if (decision === 'critical') {
      payload = {
        title: 'Kritik Stok Uyarısı',
        body: `${productName} kritik stok seviyesine düştü. Kalan stok: ${formatQuantity(afterStock, unit)} (alt sınır: ${formatQuantity(afterMinStock, unit)}).`,
        data: { type: 'stock-critical', productId },
      };
    } else {
      const direction = stockDelta > 0 ? 'arttı' : 'azaldı';
      payload = {
        title: 'Önemli Stok Hareketi',
        body: `${productName} stoğu ${formatQuantity(Math.abs(stockDelta), unit)} ${direction}. Güncel stok: ${formatQuantity(afterStock, unit)}.`,
        data: { type: 'stock-movement', productId },
      };
    }

    await sendNotificationToSingleUser(uid, payload);
  }
);

exports.onSaleCreated = onValueCreated(
  {
    ref: '/sales/{uid}/{receiptId}',
    instance: DATABASE_INSTANCE,
    region: REGION,
    maxInstances: 1,
    timeoutSeconds: 30,
  },
  async (event) => {
    const { uid, receiptId } = event.params;
    if (!UID_PATTERN.test(uid) || !UID_PATTERN.test(receiptId)) {
      return;
    }

    if (!event.data.exists()) {
      return;
    }

    const receipt = event.data.val();
    if (!isRecord(receipt)) {
      return;
    }

    const stateRef = database.ref(`notificationState/sales/${uid}/${receiptId}`);
    const txResult = await stateRef.transaction((current) => {
      if (current !== null) {
        return;
      }
      return {
        eventId: event.id,
        createdAt: Date.now(),
      };
    });

    if (!txResult.committed) {
      return;
    }

    const sellerSnapshot = await database.ref(`users/${uid}`).get();
    const sellerVal = sellerSnapshot.exists() && isRecord(sellerSnapshot.val())
      ? sellerSnapshot.val()
      : null;
    if (sellerVal?.banned === true) {
      return;
    }

    const sellerLabel =
      typeof sellerVal?.adSoyad === 'string' && sellerVal.adSoyad.trim()
        ? sellerVal.adSoyad.trim()
        : typeof sellerVal?.email === 'string' && sellerVal.email.trim()
          ? sellerVal.email.trim()
          : uid;

    const items = Array.isArray(receipt.urunler)
      ? receipt.urunler.filter(isRecord)
      : isRecord(receipt.urunler)
        ? Object.values(receipt.urunler).filter(isRecord)
        : [];
    const totalQuantity = items.reduce(
      (sum, item) => sum + Math.max(0, toFiniteNumber(item.miktar, 0)),
      0
    );
    const lineCount = items.length;
    const totalAmount = Math.max(0, toFiniteNumber(receipt.genelToplam, 0));
    const totalProfit = toFiniteNumber(receipt.toplamKar, 0);

    const isImportantSale =
      totalAmount >= IMPORTANT_SALE_TOTAL_TRY ||
      totalQuantity >= IMPORTANT_SALE_ITEM_COUNT ||
      lineCount >= IMPORTANT_SALE_LINE_COUNT;

    const formattedTotal = currencyFormatter.format(totalAmount);
    const formattedProfit = currencyFormatter.format(totalProfit);

    const payload = isImportantSale
      ? {
          title: 'Önemli Yeni Satış',
          body: `${sellerLabel} mağazasında ${formattedTotal} tutarında önemli satış gerçekleşti (${lineCount} kalem, kâr: ${formattedProfit}).`,
          data: { type: 'admin-important-sale', sellerUid: uid, receiptId },
        }
      : {
          title: 'Yeni Satış Gerçekleşti',
          body: `${sellerLabel} mağazasında ${formattedTotal} tutarında satış yapıldı (${lineCount} kalem).`,
          data: { type: 'admin-new-sale', sellerUid: uid, receiptId },
        };

    await sendNotificationToSingleUser(ADMIN_UID, payload);
  }
);
