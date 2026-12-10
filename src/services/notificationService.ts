import AsyncStorage from '@react-native-async-storage/async-storage';
import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { getApp } from 'firebase/app';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { child, get, push, ref, remove, set } from 'firebase/database';

import { auth, database } from '@/firebase/firebase';
import { firebaseVapidKey } from '../../firebase.config';

const registrationStorageKeyPrefix = '@bakkalim/push-token-registration:';
const legacyRegistrationStorageKey = '@bakkalim/push-token-registration';
const expoRegistrationStorageKeyPrefix = '@bakkalim/expo-push-token-registration:';
const androidNotificationPermissionPromptedKey = '@bakkalim/android-notification-permission-prompted';
const webPushServiceWorkerPath = '/firebase-messaging-sw.js';
const serviceWorkerReadyTimeoutMs = 15000;

type StoredRegistration = {
  uid: string;
  tokenId: string;
  token?: string;
};

let notificationHandlerConfigured = false;
let pendingSetupPromise: Promise<void> = Promise.resolve();
let stopWebMessageListener: (() => void) | null = null;
let androidSetupGeneration = 0;
let activeAndroidUid: string | null = null;
let androidPushTokenListenerUid: string | null = null;
let androidPushTokenSubscription: ReturnType<typeof Notifications.addPushTokenListener> | null =
  null;

function getRegistrationStorageKey(uid: string): string {
  return `${registrationStorageKeyPrefix}${uid}`;
}

function getExpoRegistrationStorageKey(uid: string): string {
  return `${expoRegistrationStorageKeyPrefix}${uid}`;
}

function configureAndroidNotificationHandler(): void {
  if (notificationHandlerConfigured) {
    return;
  }

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  notificationHandlerConfigured = true;
}

async function ensureAndroidNotificationChannel(): Promise<void> {
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Bakkalım bildirimleri',
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#F58220',
  });
}

async function ensureAndroidNotificationPermissionOnce(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return false;
  }

  configureAndroidNotificationHandler();
  await ensureAndroidNotificationChannel();

  const currentPermission = await Notifications.getPermissionsAsync();
  if (currentPermission.status === 'granted') {
    return true;
  }

  if (currentPermission.canAskAgain === false) {
    return false;
  }

  const permissionPromptedBefore = await AsyncStorage.getItem(
    androidNotificationPermissionPromptedKey
  );
  if (permissionPromptedBefore === 'true') {
    return false;
  }

  const requestedPermission = await Notifications.requestPermissionsAsync();
  await AsyncStorage.setItem(androidNotificationPermissionPromptedKey, 'true');
  return requestedPermission.status === 'granted';
}

async function getCurrentAndroidFcmToken(uid: string): Promise<string | null> {
  if (Platform.OS !== 'android' || isRunningInExpoGo()) {
    return null;
  }

  if (auth.currentUser?.uid !== uid) {
    return null;
  }

  const permission = await Notifications.getPermissionsAsync();
  if (permission.status !== 'granted') {
    return null;
  }

  const deviceToken = await Notifications.getDevicePushTokenAsync();
  if (typeof deviceToken.data !== 'string' || !deviceToken.data) {
    return null;
  }

  return deviceToken.data;
}

function getExpoProjectId(): string {
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (typeof projectId !== 'string' || !projectId.trim()) {
    throw new Error('EAS project ID bulunamadı; Expo Push tokenı alınamıyor.');
  }
  return projectId;
}

async function getCurrentAndroidExpoPushToken(
  uid: string,
  generation: number
): Promise<string | null> {
  if (
    Platform.OS !== 'android' ||
    isRunningInExpoGo() ||
    !isCurrentAndroidSetup(uid, generation)
  ) {
    return null;
  }

  const permission = await Notifications.getPermissionsAsync();
  if (permission.status !== 'granted' || !isCurrentAndroidSetup(uid, generation)) {
    return null;
  }

  const expoToken = await Notifications.getExpoPushTokenAsync({
    projectId: getExpoProjectId(),
  });
  if (typeof expoToken.data !== 'string' || !expoToken.data) {
    return null;
  }

  return expoToken.data;
}

async function storePushToken(
  uid: string,
  token: string,
  platform: 'android' | 'web',
  generation?: number
): Promise<void> {
  const isCurrentRegistration = () =>
    auth.currentUser?.uid === uid &&
    (platform === 'web' ||
      (generation !== undefined && isCurrentAndroidSetup(uid, generation)));
  if (!isCurrentRegistration()) {
    return;
  }

  const { scoped, legacy } = await getUserStoredRegistrations(uid);
  if (!isCurrentRegistration()) {
    return;
  }
  if (scoped?.token === token) {
    if (legacy) {
      if (legacy.tokenId !== scoped.tokenId && auth.currentUser?.uid === uid) {
        await remove(ref(database, `pushTokens/${uid}/${legacy.tokenId}`)).catch(() => {});
      }
      await AsyncStorage.removeItem(legacyRegistrationStorageKey).catch(() => {});
    }
    return;
  }

  const previousTokenId = scoped?.tokenId ?? legacy?.tokenId ?? null;
  const tokensReference = ref(database, `pushTokens/${uid}`);
  const tokenReference = previousTokenId
    ? ref(database, `pushTokens/${uid}/${previousTokenId}`)
    : push(tokensReference);

  if (!tokenReference.key || !isCurrentRegistration()) {
    return;
  }

  await set(tokenReference, {
    token,
    platform,
    updatedAt: Date.now(),
  });

  if (!isCurrentRegistration()) {
    await remove(tokenReference).catch(() => {});
    return;
  }

  const scopedKey = getRegistrationStorageKey(uid);
  try {
    await AsyncStorage.setItem(
      scopedKey,
      JSON.stringify({ uid, tokenId: tokenReference.key, token })
    );
  } catch (error) {
    await remove(tokenReference).catch(() => {});
    throw error;
  }

  if (!isCurrentRegistration()) {
    await remove(tokenReference).catch(() => {});
    return;
  }

  if (legacy) {
    if (legacy.tokenId !== tokenReference.key && auth.currentUser?.uid === uid) {
      await remove(ref(database, `pushTokens/${uid}/${legacy.tokenId}`)).catch(() => {});
    }
    await AsyncStorage.removeItem(legacyRegistrationStorageKey).catch(() => {});
  }
}

async function storeExpoPushToken(
  uid: string,
  token: string,
  generation: number
): Promise<void> {
  if (!isCurrentAndroidSetup(uid, generation)) {
    return;
  }

  const registrationKey = getExpoRegistrationStorageKey(uid);
  const storedValue = await AsyncStorage.getItem(registrationKey);
  if (!isCurrentAndroidSetup(uid, generation)) {
    return;
  }

  const parsedRegistration = parseStoredRegistration(storedValue);
  const previousRegistration =
    parsedRegistration?.uid === uid ? parsedRegistration : null;
  if (storedValue !== null && !previousRegistration) {
    await AsyncStorage.removeItem(registrationKey);
  }

  const tokensReference = ref(database, `users/${uid}/pushTokens`);
  const tokensSnapshot = await get(tokensReference);
  if (!isCurrentAndroidSetup(uid, generation)) {
    return;
  }

  const { scoped, legacy } = await getUserStoredRegistrations(uid);
  if (!isCurrentAndroidSetup(uid, generation)) {
    return;
  }

  const tokenRecords: unknown = tokensSnapshot.val();
  const matchingTokenId =
    tokenRecords !== null && typeof tokenRecords === 'object' && !Array.isArray(tokenRecords)
      ? Object.entries(tokenRecords).find(([, record]) => {
          if (!record || typeof record !== 'object' || Array.isArray(record)) {
            return false;
          }
          return (
            'token' in record &&
            record.token === token &&
            'platform' in record &&
            record.platform === 'android'
          );
        })?.[0]
      : undefined;
  const fcmTokenId = scoped?.tokenId ?? legacy?.tokenId;
  const tokenId = fcmTokenId ?? matchingTokenId ?? previousRegistration?.tokenId;
  const tokenReference = tokenId ? child(tokensReference, tokenId) : push(tokensReference);
  if (!tokenReference.key || !isCurrentAndroidSetup(uid, generation)) {
    return;
  }

  await set(tokenReference, {
    token,
    platform: 'android',
    updatedAt: Date.now(),
  });

  if (!isCurrentAndroidSetup(uid, generation)) {
    await remove(tokenReference).catch(() => {});
    return;
  }

  try {
    await AsyncStorage.setItem(
      registrationKey,
      JSON.stringify({ uid, tokenId: tokenReference.key, token })
    );
  } catch (error) {
    await remove(tokenReference).catch(() => {});
    throw error;
  }
  if (!isCurrentAndroidSetup(uid, generation)) {
    await remove(tokenReference).catch(() => {});
    return;
  }

  const duplicateTokenIds = new Set(
    [matchingTokenId, previousRegistration?.tokenId].filter(
      (duplicateId): duplicateId is string =>
        Boolean(duplicateId) && duplicateId !== tokenReference.key
    )
  );
  for (const duplicateId of duplicateTokenIds) {
    if (!isCurrentAndroidSetup(uid, generation)) {
      return;
    }
    await remove(child(tokensReference, duplicateId));
  }
}

function stopAndroidPushTokenListener(uid?: string): void {
  if (uid && androidPushTokenListenerUid !== uid) {
    return;
  }

  androidPushTokenSubscription?.remove();
  androidPushTokenSubscription = null;
  androidPushTokenListenerUid = null;
}

function isCurrentAndroidSetup(uid: string, generation: number): boolean {
  return (
    generation === androidSetupGeneration &&
    activeAndroidUid === uid &&
    auth.currentUser?.uid === uid
  );
}

function startAndroidPushTokenListener(uid: string, generation: number): void {
  if (androidPushTokenListenerUid === uid && androidPushTokenSubscription) {
    return;
  }

  stopAndroidPushTokenListener();
  androidPushTokenListenerUid = uid;
  androidPushTokenSubscription = Notifications.addPushTokenListener((deviceToken) => {
    if (
      Platform.OS !== 'android' ||
      androidPushTokenListenerUid !== uid ||
      !isCurrentAndroidSetup(uid, generation) ||
      typeof deviceToken.data !== 'string' ||
      !deviceToken.data
    ) {
      return;
    }

    void storePushToken(uid, deviceToken.data, 'android', generation)
      .catch((error) => {
        console.warn('Android FCM token yenilemesi kaydedilemedi:', error);
      })
      .then(() => getCurrentAndroidExpoPushToken(uid, generation))
      .then((token) => {
        if (token) {
          return storeExpoPushToken(uid, token, generation);
        }
      })
      .catch((error) => {
        console.warn('Expo Push token yenilemesi kaydedilemedi:', error);
      });
  });
}

async function getWebMessaging() {
  if (
    Platform.OS !== 'web' ||
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !window.isSecureContext
  ) {
    throw new Error('Web push bildirimleri için desteklenen tarayıcı ve güvenli bağlantı gerekir.');
  }

  const { getMessaging, isSupported } = await import('firebase/messaging');
  if (!(await isSupported())) {
    throw new Error('Bu tarayıcı Firebase Web Push bildirimlerini desteklemiyor.');
  }

  let registration: ServiceWorkerRegistration;
  try {
    registration = await navigator.serviceWorker.register(webPushServiceWorkerPath, {
      scope: '/',
    });
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    throw new Error(`Firebase bildirim Service Worker kaydedilemedi: ${details}`);
  }

  let readyRegistration: ServiceWorkerRegistration;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    readyRegistration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<ServiceWorkerRegistration>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error('Service Worker zamanında hazır olmadı.')),
          serviceWorkerReadyTimeoutMs
        );
      }),
    ]);
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    throw new Error(`Firebase bildirim Service Worker etkinleşmedi: ${details}`);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }

  const activeWorker = readyRegistration.active;
  const expectedScriptUrl = new URL(webPushServiceWorkerPath, window.location.origin).href;
  if (
    readyRegistration.scope !== registration.scope ||
    !activeWorker ||
    activeWorker.state !== 'activated' ||
    activeWorker.scriptURL !== expectedScriptUrl
  ) {
    throw new Error(
      'Firebase bildirim Service Worker etkin değil veya beklenen dosyadan yüklenmedi.'
    );
  }

  return {
    messaging: getMessaging(getApp()),
    serviceWorkerRegistration: readyRegistration,
  };
}

export async function startWebNotificationListener(): Promise<void> {
  if (
    Platform.OS !== 'web' ||
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    Notification.permission !== 'granted' ||
    stopWebMessageListener
  ) {
    return;
  }

  const { messaging } = await getWebMessaging();
  const { onMessage } = await import('firebase/messaging');
  stopWebMessageListener = onMessage(messaging, (payload) => {
    const message = payload.notification;
    if (!message || Notification.permission !== 'granted') {
      return;
    }

    new Notification(message.title ?? 'Bakkalım', {
      body: message.body,
      icon: '/favicon.ico',
    });
  });
}

export function stopWebNotificationListener(): void {
  stopWebMessageListener?.();
  stopWebMessageListener = null;
}

export async function registerWebPushNotifications(uid: string): Promise<void> {
  if (Platform.OS !== 'web' || !uid || auth.currentUser?.uid !== uid) {
    throw new Error('Web bildirimlerini etkinleştirmek için webde oturum açmalısınız.');
  }

  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !window.isSecureContext
  ) {
    throw new Error('Web push bildirimleri için desteklenen tarayıcı ve güvenli bağlantı gerekir.');
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Tarayıcı bildirim izni vermedi. İzni tarayıcı ayarlarından açabilirsiniz.');
  }

  const { getToken } = await import('firebase/messaging');
  const { messaging, serviceWorkerRegistration } = await getWebMessaging();
  const token = await getToken(messaging, {
    vapidKey: firebaseVapidKey,
    serviceWorkerRegistration,
  });
  if (!token) {
    throw new Error('Firebase Web Push tokenı alınamadı.');
  }

  await storePushToken(uid, token, 'web');
  await startWebNotificationListener();
}

function parseStoredRegistration(storedValue: string | null): StoredRegistration | null {
  if (!storedValue) {
    return null;
  }

  let registration: unknown;
  try {
    registration = JSON.parse(storedValue);
  } catch {
    return null;
  }

  if (
    !registration ||
    typeof registration !== 'object' ||
    !('uid' in registration) ||
    typeof registration.uid !== 'string' ||
    !registration.uid ||
    !('tokenId' in registration) ||
    typeof registration.tokenId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(registration.tokenId)
  ) {
    return null;
  }

  const token =
    'token' in registration &&
    typeof registration.token === 'string' &&
    registration.token.length > 0
      ? registration.token
      : undefined;

  return { uid: registration.uid, tokenId: registration.tokenId, token };
}

type UserStoredRegistrations = {
  scoped: StoredRegistration | null;
  legacy: StoredRegistration | null;
};

async function getUserStoredRegistrations(uid: string): Promise<UserStoredRegistrations> {
  const scopedKey = getRegistrationStorageKey(uid);
  const [scopedValue, legacyValue] = await Promise.all([
    AsyncStorage.getItem(scopedKey),
    AsyncStorage.getItem(legacyRegistrationStorageKey),
  ]);

  let scoped: StoredRegistration | null = null;
  if (scopedValue !== null) {
    const parsedScoped = parseStoredRegistration(scopedValue);
    if (parsedScoped && parsedScoped.uid === uid) {
      scoped = parsedScoped;
    } else if (!parsedScoped) {
      // Yalnızca aktif kullanıcıya ait anahtar bozuksa temizle; başka UID varsa dokunma.
      await AsyncStorage.removeItem(scopedKey);
    }
  }

  const parsedLegacy = parseStoredRegistration(legacyValue);
  const legacy = parsedLegacy && parsedLegacy.uid === uid ? parsedLegacy : null;

  return { scoped, legacy };
}

async function runAndroidNotificationSetup(uid: string, generation: number): Promise<void> {
  if (Platform.OS !== 'android' || !isCurrentAndroidSetup(uid, generation)) {
    return;
  }

  const permissionGranted = await ensureAndroidNotificationPermissionOnce();
  if (!permissionGranted || !isCurrentAndroidSetup(uid, generation)) {
    return;
  }

  startAndroidPushTokenListener(uid, generation);

  try {
    const deviceToken = await getCurrentAndroidFcmToken(uid);
    if (deviceToken && isCurrentAndroidSetup(uid, generation)) {
      await storePushToken(uid, deviceToken, 'android', generation);
    }
  } catch (error) {
    console.warn('Android FCM tokenı kaydedilemedi:', error);
  }

  try {
    const expoToken = await getCurrentAndroidExpoPushToken(uid, generation);
    if (expoToken && isCurrentAndroidSetup(uid, generation)) {
      await storeExpoPushToken(uid, expoToken, generation);
    }
  } catch (error) {
    console.warn('Android Expo Push tokenı kaydedilemedi:', error);
  }
}

export function syncAndroidNotificationSetup(
  uid: string | null,
  forceSetup = false
): Promise<void> {
  if (Platform.OS !== 'android') {
    return Promise.resolve();
  }
  if (uid && activeAndroidUid === uid && !forceSetup) {
    return pendingSetupPromise;
  }
  if (uid && activeAndroidUid === uid) {
    stopAndroidPushTokenListener(uid);
  }

  const generation = ++androidSetupGeneration;
  activeAndroidUid = uid;
  if (!uid) {
    activeAndroidUid = null;
    stopAndroidPushTokenListener();
    return Promise.resolve();
  }

  if (androidPushTokenListenerUid && androidPushTokenListenerUid !== uid) {
    stopAndroidPushTokenListener(androidPushTokenListenerUid);
  }

  const nextRun = pendingSetupPromise
    .catch(() => {})
    .then(async () => {
      if (!isCurrentAndroidSetup(uid, generation)) {
        return;
      }

      try {
        await runAndroidNotificationSetup(uid, generation);
      } catch (error) {
        if (__DEV__) {
          console.warn('Android bildirim kurulumu tamamlanamadı:', error);
        }
      }
    });
  pendingSetupPromise = nextRun;
  return nextRun;
}

export async function getAndroidExpoPushToken(
  uid: string,
  forceSetup = false
): Promise<string | null> {
  if (Platform.OS !== 'android') {
    return null;
  }
  if (auth.currentUser?.uid !== uid) {
    throw new Error('Expo Push tokenı yalnızca giriş yapan kullanıcı için gösterilebilir.');
  }
  if (isRunningInExpoGo()) {
    throw new Error('Android uzak bildirimleri Expo Go’da kullanılamaz; development build kurun.');
  }

  await syncAndroidNotificationSetup(uid, forceSetup);
  if (auth.currentUser?.uid !== uid) {
    throw new Error('Oturum değişti. Token gösterilmedi.');
  }

  const storedValue = await AsyncStorage.getItem(getExpoRegistrationStorageKey(uid));
  if (auth.currentUser?.uid !== uid) {
    throw new Error('Oturum değişti. Token gösterilmedi.');
  }

  const registration = parseStoredRegistration(storedValue);
  return registration?.uid === uid && typeof registration.token === 'string'
    ? registration.token
    : null;
}

export function stopAndroidNotificationSetup(uid: string): void {
  if (Platform.OS !== 'android' || activeAndroidUid !== uid) {
    return;
  }

  androidSetupGeneration += 1;
  activeAndroidUid = null;
  stopAndroidPushTokenListener(uid);
}

export async function unregisterPushToken(uid: string): Promise<void> {
  if (!uid || auth.currentUser?.uid !== uid) {
    throw new Error('Oturum değişti. Çıkış yapmadan önce tekrar dene.');
  }

  const { scoped, legacy } = await getUserStoredRegistrations(uid);
  const scopedKey = getRegistrationStorageKey(uid);
  let removedTokenId: string | null = null;

  if (scoped) {
    if (auth.currentUser?.uid !== uid) {
      throw new Error('Oturum değişti. Çıkış yapmadan önce tekrar dene.');
    }
    await remove(ref(database, `pushTokens/${uid}/${scoped.tokenId}`));
    removedTokenId = scoped.tokenId;
    await AsyncStorage.removeItem(scopedKey);
  }

  if (legacy) {
    if (legacy.tokenId !== removedTokenId) {
      if (auth.currentUser?.uid !== uid) {
        throw new Error('Oturum değişti. Çıkış yapmadan önce tekrar dene.');
      }
      await remove(ref(database, `pushTokens/${uid}/${legacy.tokenId}`));
    }
    await AsyncStorage.removeItem(legacyRegistrationStorageKey);
  }

  const expoRegistrationKey = getExpoRegistrationStorageKey(uid);
  const expoRegistrationValue = await AsyncStorage.getItem(expoRegistrationKey);
  const expoRegistration = parseStoredRegistration(expoRegistrationValue);
  if (expoRegistration?.uid === uid) {
    if (auth.currentUser?.uid !== uid) {
      throw new Error('Oturum değişti. Çıkış yapmadan önce tekrar dene.');
    }
    await remove(
      ref(database, `users/${uid}/pushTokens/${expoRegistration.tokenId}`)
    );
  }
  if (auth.currentUser?.uid !== uid) {
    throw new Error('Oturum değişti. Çıkış yapmadan önce tekrar dene.');
  }
  await AsyncStorage.removeItem(expoRegistrationKey);
}
