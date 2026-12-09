import { get, push, ref, remove, runTransaction, set } from 'firebase/database';

import { auth, database } from '@/firebase/firebase';

export type SaleStockItem = {
  productId: string;
  miktar: number;
  satisFiyati: number;
};

export type SalesReceiptProduct = {
  productId: string;
  ad: string;
  miktar: number;
  birim: 'Adet' | 'Kg';
  satisFiyati: number;
  alisFiyati: number;
  kdvOrani: number;
  araToplam: number;
  kdvTutari: number;
  toplam: number;
  kar: number;
};

export type SalesReceipt = {
  id: string;
  urunler: SalesReceiptProduct[];
  araToplam: number;
  toplamKdv: number;
  genelToplam: number;
  toplamKar: number;
  createdAt: number;
};

type StoredProduct = {
  ad?: string;
  alisFiyati?: number;
  birim?: string;
  kdvOrani?: number;
  stok?: number;
};

export async function stoktanSatisYap(items: SaleStockItem[]): Promise<SalesReceipt> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Satış yapmak için önce giriş yap.');
  }
  if (items.length === 0) {
    throw new Error('Satış listesine en az bir ürün ekle.');
  }

  const amounts = new Map<string, number>();
  for (const item of items) {
    if (
      !item.productId.trim() ||
      !Number.isFinite(item.miktar) ||
      item.miktar <= 0 ||
      !Number.isFinite(item.satisFiyati) ||
      item.satisFiyati <= 0
    ) {
      throw new Error('Satış miktarı ve fiyatı geçerli, sıfırdan büyük değerler olmalı.');
    }

    const productId = item.productId.trim();
    const totalAmount = (amounts.get(productId) ?? 0) + item.miktar;
    if (!Number.isFinite(totalAmount)) {
      throw new Error('Satış miktarı geçerli sayı sınırını aşıyor.');
    }
    amounts.set(productId, totalAmount);
  }

  const productsReference = ref(database, `products/${uid}`);
  const receiptReference = push(ref(database, `sales/${uid}`));
  if (!receiptReference.key) {
    throw new Error('Fiş numarası oluşturulamadı. Lütfen tekrar dene.');
  }

  let failure: string | null = null;
  let stockCommitted = false;

  try {
    const transaction = await runTransaction(productsReference, (currentData) => {
      failure = null;
      if (!currentData || typeof currentData !== 'object') {
        failure = 'Satış için ürün bulunamadı.';
        return;
      }

      const products = currentData as Record<string, StoredProduct>;
      const updatedProducts = { ...products };

      for (const [productId, amount] of amounts) {
        const product = updatedProducts[productId];
        if (!product) {
          failure = 'Satış listesindeki bir ürün artık bulunamıyor.';
          return;
        }
        if (typeof product.stok !== 'number' || !Number.isFinite(product.stok)) {
          failure = `${product.ad ?? 'Ürün'} için stok bilgisi geçersiz.`;
          return;
        }
        if (product.birim !== 'Kg' && !Number.isInteger(amount)) {
          failure = `${product.ad ?? 'Adet birimli ürün'} için tam sayı miktar gir.`;
          return;
        }
        if (amount > product.stok) {
          failure = `${product.ad ?? 'Ürün'} için stok yetersiz. Mevcut stok: ${product.stok} ${product.birim === 'Kg' ? 'Kg' : 'Adet'}.`;
          return;
        }

        updatedProducts[productId] = {
          ...product,
          stok: product.stok - amount,
        };
      }

      return updatedProducts;
    });

    stockCommitted = transaction.committed;
    ensureCurrentUser(uid);
    if (!transaction.committed) {
      throw new Error(failure ?? 'Stok güncellenemedi. Satış tamamlanmadı.');
    }

    const updatedProducts = transaction.snapshot.val() as Record<string, StoredProduct> | null;
    if (!updatedProducts) {
      throw new Error('Satış sonrası ürün bilgileri okunamadı.');
    }

    const receiptProducts = items.map((item) => {
      const product = updatedProducts[item.productId.trim()];
      if (!product || !product.ad) {
        throw new Error('Fişe eklenecek ürün bilgisi bulunamadı.');
      }

      const alisFiyati =
        typeof product.alisFiyati === 'number' && Number.isFinite(product.alisFiyati)
          ? product.alisFiyati
          : 0;
      const kdvOrani =
        typeof product.kdvOrani === 'number' && Number.isFinite(product.kdvOrani)
          ? product.kdvOrani
          : 20;
      if (alisFiyati < 0 || kdvOrani < 0 || kdvOrani > 100) {
        throw new Error(`${product.ad} için alış fiyatı veya KDV oranı geçersiz.`);
      }

      const araToplam = roundCurrency(item.satisFiyati * item.miktar);
      const kdvTutari = roundCurrency((araToplam * kdvOrani) / 100);
      const kar = roundCurrency((item.satisFiyati - alisFiyati) * item.miktar);
      if (![araToplam, kdvTutari, kar].every(Number.isFinite)) {
        throw new Error(`${product.ad} için fiş tutarları hesaplanamadı.`);
      }

      const birim: SalesReceiptProduct['birim'] = product.birim === 'Kg' ? 'Kg' : 'Adet';
      return {
        productId: item.productId.trim(),
        ad: product.ad,
        miktar: item.miktar,
        birim,
        satisFiyati: item.satisFiyati,
        alisFiyati,
        kdvOrani,
        araToplam,
        kdvTutari,
        toplam: roundCurrency(araToplam + kdvTutari),
        kar,
      };
    });

    const araToplam = roundCurrency(
      receiptProducts.reduce((total, product) => total + product.araToplam, 0)
    );
    const toplamKdv = roundCurrency(
      receiptProducts.reduce((total, product) => total + product.kdvTutari, 0)
    );
    const toplamKar = roundCurrency(
      receiptProducts.reduce((total, product) => total + product.kar, 0)
    );
    const receipt: SalesReceipt = {
      id: receiptReference.key,
      urunler: receiptProducts,
      araToplam,
      toplamKdv,
      genelToplam: roundCurrency(araToplam + toplamKdv),
      toplamKar,
      createdAt: Date.now(),
    };

    ensureCurrentUser(uid);
    await set(receiptReference, receipt);
    return receipt;
  } catch (error) {
    if (!stockCommitted) {
      throw error;
    }

    const recoveryErrors: string[] = [];
    try {
      await remove(receiptReference);
    } catch (cleanupError) {
      recoveryErrors.push(`Fiş temizlenemedi: ${getErrorText(cleanupError)}`);
    }
    try {
      await restoreStock(uid, amounts);
    } catch (restoreError) {
      recoveryErrors.push(`Stok geri alınamadı: ${getErrorText(restoreError)}`);
    }

    if (recoveryErrors.length > 0) {
      throw new Error(
        `Fiş kaydı tamamlanamadı (${getErrorText(error)}). ${recoveryErrors.join(' ')}`
      );
    }
    throw new Error(`Fiş kaydedilemedi; stok değişikliği geri alındı. ${getErrorText(error)}`);
  }
}

export async function fisleriGetir(): Promise<SalesReceipt[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Fişleri görmek için önce giriş yap.');
  }

  const snapshot = await get(ref(database, `sales/${uid}`));
  ensureCurrentUser(uid);

  if (!snapshot.exists()) {
    return [];
  }

  const storedReceipts = snapshot.val() as Record<string, unknown>;
  return Object.entries(storedReceipts)
    .map(([id, value]) => normalizeReceipt(id, value))
    .sort((first, second) => second.createdAt - first.createdAt);
}

async function restoreStock(uid: string, amounts: Map<string, number>) {
  ensureCurrentUser(uid);
  const transaction = await runTransaction(ref(database, `products/${uid}`), (currentData) => {
    if (!currentData || typeof currentData !== 'object') {
      return;
    }

    const products = currentData as Record<string, StoredProduct>;
    const restoredProducts = { ...products };
    for (const [productId, amount] of amounts) {
      const product = restoredProducts[productId];
      if (!product || typeof product.stok !== 'number' || !Number.isFinite(product.stok)) {
        return;
      }
      restoredProducts[productId] = {
        ...product,
        stok: product.stok + amount,
      };
    }
    return restoredProducts;
  });

  ensureCurrentUser(uid);
  if (!transaction.committed) {
    throw new Error('Ürün stokları transaction ile geri yüklenemedi.');
  }
}

function normalizeReceipt(id: string, value: unknown): SalesReceipt {
  if (
    !isRecord(value) ||
    !Array.isArray(value.urunler) ||
    !isFiniteNumber(value.araToplam) ||
    !isFiniteNumber(value.toplamKdv) ||
    !isFiniteNumber(value.genelToplam) ||
    !isFiniteNumber(value.toplamKar) ||
    !isFiniteNumber(value.createdAt)
  ) {
    throw new Error('Fiş verilerinden biri geçersiz olduğu için liste yüklenemedi.');
  }

  const urunler = value.urunler.map((item): SalesReceiptProduct => {
    if (
      !isRecord(item) ||
      typeof item.productId !== 'string' ||
      typeof item.ad !== 'string' ||
      !isFiniteNumber(item.miktar) ||
      (item.birim !== 'Adet' && item.birim !== 'Kg') ||
      !isFiniteNumber(item.satisFiyati) ||
      !isFiniteNumber(item.alisFiyati) ||
      !isFiniteNumber(item.kdvOrani) ||
      !isFiniteNumber(item.araToplam) ||
      !isFiniteNumber(item.kdvTutari) ||
      !isFiniteNumber(item.toplam) ||
      !isFiniteNumber(item.kar)
    ) {
      throw new Error('Fiş ürün bilgilerinden biri geçersiz olduğu için liste yüklenemedi.');
    }
    return {
      productId: item.productId,
      ad: item.ad,
      miktar: item.miktar,
      birim: item.birim,
      satisFiyati: item.satisFiyati,
      alisFiyati: item.alisFiyati,
      kdvOrani: item.kdvOrani,
      araToplam: item.araToplam,
      kdvTutari: item.kdvTutari,
      toplam: item.toplam,
      kar: item.kar,
    };
  });

  return {
    id,
    urunler,
    araToplam: value.araToplam,
    toplamKdv: value.toplamKdv,
    genelToplam: value.genelToplam,
    toplamKar: value.toplamKar,
    createdAt: value.createdAt,
  };
}

function ensureCurrentUser(uid: string) {
  if (auth.currentUser?.uid !== uid) {
    throw new Error('Kullanıcı oturumu değişti. İşlem tamamlanamadı.');
  }
}

function roundCurrency(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function getErrorText(error: unknown) {
  return error instanceof Error ? error.message : 'Bilinmeyen hata';
}
