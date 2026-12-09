import { FirebaseError } from 'firebase/app';
import {
  get,
  push,
  ref,
  remove,
  runTransaction,
  set,
  update,
  type DataSnapshot,
} from 'firebase/database';

import { auth, database } from '@/firebase/firebase';

export const PRODUCT_CATEGORIES = [
  'Gıda',
  'İçecek',
  'Meyve & Sebze',
  'Süt Ürünleri',
  'Et & Şarküteri',
  'Atıştırmalık',
  'Temizlik',
  'Kişisel Bakım',
  'Unlu Mamuller',
  'Dondurulmuş Gıda',
  'Ev & Yaşam',
  'Diğer',
] as const;

export const PRODUCT_UNITS = ['Adet', 'Kg'] as const;

export const PRODUCT_VAT_OPTIONS = ['%15', '%20', '%38', 'Diğer'] as const;

export type ProductUnit = (typeof PRODUCT_UNITS)[number];
export type ProductVatOption = (typeof PRODUCT_VAT_OPTIONS)[number];

export type ProductInput = {
  ad: string;
  stok: number;
  fiyat: number;
  alisFiyati: number;
  kdvOrani: number;
  kategori: string;
  birim: ProductUnit;
  minimumStok: number;
  barkod?: string;
};

export type Product = ProductInput & {
  id: string;
  createdAt: number;
};

type StoredProduct = Omit<ProductInput, 'birim' | 'alisFiyati' | 'kdvOrani'> & {
  birim?: string;
  alisFiyati?: number;
  kdvOrani?: number;
  createdAt: number;
};

function getUserId() {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Ürün işlemleri için önce giriş yap.');
  }
  return uid;
}

function ensureCurrentUser(uid: string) {
  if (auth.currentUser?.uid !== uid) {
    throw new Error('Kullanıcı oturumu değişti. Ürün verilerini yeniden yükle.');
  }
}

function getProductReference(productId: string, uid = getUserId()) {
  if (!productId.trim()) {
    throw new Error('Geçerli bir ürün seçilmedi.');
  }
  return ref(database, `products/${uid}/${productId}`);
}

function toProduct(id: string, snapshot: DataSnapshot): Product {
  const data = snapshot.val() as StoredProduct;
  return normalizeProduct(id, data);
}

function normalizeProduct(id: string, data: StoredProduct): Product {
  return {
    id,
    ad: data.ad,
    stok: data.stok,
    fiyat: data.fiyat,
    alisFiyati:
      typeof data.alisFiyati === 'number' && Number.isFinite(data.alisFiyati)
        ? data.alisFiyati
        : 0,
    kdvOrani:
      typeof data.kdvOrani === 'number' && Number.isFinite(data.kdvOrani)
        ? data.kdvOrani
        : 20,
    kategori: data.kategori,
    birim: data.birim === 'Kg' ? 'Kg' : 'Adet',
    minimumStok: data.minimumStok,
    barkod: data.barkod,
    createdAt: data.createdAt,
  };
}

export async function urunEkle(product: ProductInput): Promise<string> {
  const uid = getUserId();
  const productReference = push(ref(database, `products/${uid}`));

  if (!productReference.key) {
    throw new Error('Ürün kimliği oluşturulamadı. Lütfen tekrar dene.');
  }

  ensureCurrentUser(uid);
  await set(productReference, {
    ...product,
    createdAt: Date.now(),
  });

  return productReference.key;
}

export async function urunBarkodaGoreGetir(barkod: string): Promise<Product | null> {
  const normalizedBarcode = barkod.trim();
  if (!normalizedBarcode) {
    throw new Error('Geçerli bir barkod okutulmadı.');
  }

  const uid = getUserId();
  const snapshot = await get(ref(database, `products/${uid}`));
  ensureCurrentUser(uid);

  if (!snapshot.exists()) {
    return null;
  }

  const products = snapshot.val() as Record<string, StoredProduct>;
  const match = Object.entries(products).find(
    ([, product]) => product.barkod === normalizedBarcode
  );
  return match ? normalizeProduct(match[0], match[1]) : null;
}

export async function urunBarkodlaEkle(
  product: ProductInput & { barkod: string }
): Promise<{ product: Product; created: boolean }> {
  const uid = getUserId();
  const barcode = product.barkod.trim();
  if (!barcode) {
    throw new Error('Geçerli bir barkod girilmedi.');
  }

  const productsReference = ref(database, `products/${uid}`);
  const productId = push(productsReference).key;
  if (!productId) {
    throw new Error('Ürün kimliği oluşturulamadı. Lütfen tekrar dene.');
  }

  const productData: StoredProduct = {
    ...product,
    barkod: barcode,
    createdAt: Date.now(),
  };
  const transaction = await runTransaction(productsReference, (currentData) => {
    const products =
      currentData && typeof currentData === 'object'
        ? (currentData as Record<string, StoredProduct>)
        : {};
    const duplicate = Object.values(products).some(
      (storedProduct) => storedProduct?.barkod === barcode
    );

    if (duplicate) {
      return;
    }

    return { ...products, [productId]: productData };
  });
  ensureCurrentUser(uid);

  const savedProducts = transaction.snapshot.val() as Record<string, StoredProduct> | null;
  const match = Object.entries(savedProducts ?? {}).find(
    ([, storedProduct]) => storedProduct?.barkod === barcode
  );
  if (!match) {
    throw new Error('Barkodlu ürün kaydedilemedi. Lütfen tekrar dene.');
  }

  return {
    product: normalizeProduct(match[0], match[1]),
    created: transaction.committed && match[0] === productId,
  };
}

export async function urunStoguEkle(productId: string, miktar: number): Promise<Product> {
  if (!Number.isFinite(miktar) || miktar <= 0) {
    throw new Error('Eklenecek stok miktarı sıfırdan büyük olmalı.');
  }

  const uid = getUserId();
  const productReference = getProductReference(productId, uid);
  let invalidUnit = false;
  const transaction = await runTransaction(productReference, (currentData) => {
    invalidUnit = false;
    if (!currentData || typeof currentData !== 'object') {
      return;
    }

    const product = currentData as StoredProduct;
    if (typeof product.stok !== 'number' || !Number.isFinite(product.stok)) {
      return;
    }
    if (product.birim !== 'Kg' && !Number.isInteger(miktar)) {
      invalidUnit = true;
      return;
    }

    return { ...product, stok: product.stok + miktar };
  });
  ensureCurrentUser(uid);

  if (!transaction.committed) {
    if (!transaction.snapshot.exists()) {
      throw new Error('Güncellenecek ürün bulunamadı.');
    }
    if (invalidUnit) {
      throw new Error('Adet birimli ürünler için tam sayı stok miktarı gir.');
    }
    throw new Error('Stok güncellenemedi. Lütfen tekrar dene.');
  }

  return toProduct(productId, transaction.snapshot);
}

export async function urunGuncelle(productId: string, product: ProductInput): Promise<void> {
  const uid = getUserId();
  const productReference = getProductReference(productId, uid);
  const snapshot = await get(productReference);
  ensureCurrentUser(uid);

  if (!snapshot.exists()) {
    throw new Error('Güncellenecek ürün bulunamadı.');
  }

  await update(productReference, product);
}

export async function urunSil(productId: string): Promise<void> {
  const uid = getUserId();
  const productReference = getProductReference(productId, uid);
  const snapshot = await get(productReference);
  ensureCurrentUser(uid);

  if (!snapshot.exists()) {
    throw new Error('Silinecek ürün bulunamadı.');
  }

  await remove(productReference);
}

export async function urunGetir(productId: string): Promise<Product | null> {
  const uid = getUserId();
  const productReference = getProductReference(productId, uid);
  const snapshot = await get(productReference);
  ensureCurrentUser(uid);

  return snapshot.exists() ? toProduct(productId, snapshot) : null;
}

export async function urunleriGetir(): Promise<Product[]> {
  const uid = getUserId();
  const snapshot = await get(ref(database, `products/${uid}`));
  ensureCurrentUser(uid);

  if (!snapshot.exists()) {
    return [];
  }

  const products = snapshot.val() as Record<string, StoredProduct>;
  return Object.entries(products)
    .map(([id, data]) => normalizeProduct(id, data))
    .sort((first, second) => second.createdAt - first.createdAt);
}

export function getKdvSecimi(kdvOrani: number): ProductVatOption {
  const option = `%${kdvOrani}` as ProductVatOption;
  return PRODUCT_VAT_OPTIONS.includes(option) && option !== 'Diğer' ? option : 'Diğer';
}

export function getProductErrorMessage(error: unknown) {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'database/permission-denied':
      case 'PERMISSION_DENIED':
        return 'Firebase ürün verilerine erişim izni vermedi. Veritabanı kurallarını kontrol et.';
      case 'database/network-error':
        return 'Bağlantı kurulamadı. İnternet bağlantını kontrol et.';
      default:
        return `Firebase işlemi tamamlanamadı (${error.code}).`;
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Beklenmeyen bir hata oluştu. Lütfen tekrar dene.';
}
