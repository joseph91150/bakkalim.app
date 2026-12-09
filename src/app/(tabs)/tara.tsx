import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { router, useIsFocused } from 'expo-router';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
} from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ColorValue,
  type TextInputProps,
  type ViewInstance,
} from 'react-native';

import { storeColors } from '@/constants/store-theme';
import {
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  PRODUCT_VAT_OPTIONS,
  getProductErrorMessage,
  urunBarkodaGoreGetir,
  urunBarkodlaEkle,
  urunStoguEkle,
  type Product,
  type ProductInput,
  type ProductVatOption,
  type ProductUnit,
} from '@/services/productService';
import { stoktanSatisYap, type SaleStockItem } from '@/services/salesService';

const colors = {
  background: '#F3F7FC',
  surface: '#FFFFFF',
  navy: '#17324F',
  blue: storeColors.tabActive,
  bluePale: '#EAF5FE',
  text: '#223247',
  muted: '#77879A',
  border: '#DCE6F0',
  camera: '#132238',
  error: '#B84C4C',
  success: '#218454',
};

type IconName = ComponentProps<typeof Ionicons>['name'];
type ScannedCode = Pick<BarcodeScanningResult, 'data' | 'type'>;
type PendingAction = 'create' | 'stock' | 'sale' | null;
type SaleItem = {
  product: Product;
  miktar: string;
  fiyat: string;
};
type CategoryDropdownPlacement = {
  bottom?: number;
  left: number;
  maxHeight: number;
  top?: number;
  width: number;
};

export default function ScanTab() {
  const [permission, requestPermission] = useCameraPermissions();
  const [scannedCode, setScannedCode] = useState<ScannedCode | null>(null);
  const [matchedProduct, setMatchedProduct] = useState<Product | null>(null);
  const [isScanning, setIsScanning] = useState(true);
  const [isLookupLoading, setIsLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [stock, setStock] = useState('');
  const [unit, setUnit] = useState<ProductUnit>('Adet');
  const [price, setPrice] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [vatOption, setVatOption] = useState<ProductVatOption>('%20');
  const [customVatRate, setCustomVatRate] = useState('');
  const [category, setCategory] = useState('');
  const [isCategoryOpen, setIsCategoryOpen] = useState(false);
  const [categoryDropdownPlacement, setCategoryDropdownPlacement] =
    useState<CategoryDropdownPlacement | null>(null);
  const [isVatOpen, setIsVatOpen] = useState(false);
  const [vatDropdownPlacement, setVatDropdownPlacement] =
    useState<CategoryDropdownPlacement | null>(null);
  const [stockToAdd, setStockToAdd] = useState('');
  const [isSaleMode, setIsSaleMode] = useState(false);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const isFocused = useIsFocused();
  const isHydrated = useSyncExternalStore(
    subscribeToHydration,
    getClientSnapshot,
    getServerSnapshot
  );
  const scanLock = useRef(false);
  const [scanLineY] = useState(() => new Animated.Value(-60));
  const lookupRequestId = useRef(0);
  const categoryTriggerRef = useRef<ViewInstance | null>(null);
  const vatTriggerRef = useRef<ViewInstance | null>(null);
  const modalRootRef = useRef<ViewInstance | null>(null);
  const modalViewportSize = useRef({ width: 0, height: 0 });
  const [modalViewportHeight, setModalViewportHeight] = useState(0);
  const canShowCamera = Boolean(isFocused && isHydrated && permission?.granted && !cameraError);

  useEffect(() => {
    if (!canShowCamera || !isScanning) {
      return;
    }

    scanLineY.setValue(-60);
    const scanAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(scanLineY, {
          toValue: 60,
          duration: 1100,
          useNativeDriver: true,
        }),
        Animated.timing(scanLineY, {
          toValue: -60,
          duration: 1100,
          useNativeDriver: true,
        }),
      ])
    );
    scanAnimation.start();

    return () => scanAnimation.stop();
  }, [canShowCamera, isScanning, scanLineY]);

  useEffect(
    () => () => {
      lookupRequestId.current += 1;
    },
    []
  );

  const lookupBarcode = useCallback(async (barcode: string) => {
    const requestId = ++lookupRequestId.current;
    setIsLookupLoading(true);
    setLookupError(null);

    try {
      const product = await urunBarkodaGoreGetir(barcode);
      if (requestId === lookupRequestId.current) {
        setMatchedProduct(product);
      }
    } catch (error) {
      if (requestId === lookupRequestId.current) {
        setLookupError(getProductErrorMessage(error));
      }
    } finally {
      if (requestId === lookupRequestId.current) {
        setIsLookupLoading(false);
      }
    }
  }, []);

  const lookupSaleBarcode = useCallback(async (barcode: string) => {
    const requestId = ++lookupRequestId.current;
    setIsLookupLoading(true);
    setFeedback(null);

    try {
      const product = await urunBarkodaGoreGetir(barcode);
      if (requestId !== lookupRequestId.current) {
        return;
      }
      if (!product) {
        setFeedback({
          type: 'error',
          message: 'Bu barkoda ait ürün kendi ürün listende bulunamadı.',
        });
        return;
      }

      setSaleItems((currentItems) => {
        const existing = currentItems.find((item) => item.product.id === product.id);
        if (existing) {
          return currentItems.map((item) =>
            item.product.id === product.id
              ? {
                  ...item,
                  miktar: String((parseNumericInput(item.miktar) || 0) + 1),
                }
              : item
          );
        }
        return [
          ...currentItems,
          { product, miktar: '1', fiyat: String(product.fiyat).replace('.', ',') },
        ];
      });
      setFeedback({ type: 'success', message: `${product.ad} satış listesine eklendi.` });
    } catch (error) {
      if (requestId === lookupRequestId.current) {
        setFeedback({ type: 'error', message: getProductErrorMessage(error) });
      }
    } finally {
      if (requestId === lookupRequestId.current) {
        setIsLookupLoading(false);
      }
    }
  }, []);

  const openCategoryDropdown = () => {
    const modalRoot = modalRootRef.current;
    if (!modalRoot) {
      return;
    }

    categoryTriggerRef.current?.measureLayout(modalRoot, (x, y, width, height) => {
      const { width: viewportWidth, height: viewportHeight } = modalViewportSize.current;
      const margin = 12;
      const desiredHeight = Math.min(240, PRODUCT_CATEGORIES.length * 40);
      const spaceBelow = viewportHeight - y - height - margin;
      const spaceAbove = y - margin;
      const opensUp = spaceBelow < desiredHeight && spaceAbove > spaceBelow;
      const availableSpace = opensUp ? spaceAbove : spaceBelow;

      setCategoryDropdownPlacement({
        bottom: opensUp ? viewportHeight - y : undefined,
        left: Math.max(margin, Math.min(x, viewportWidth - width - margin)),
        maxHeight: Math.max(80, Math.min(desiredHeight, availableSpace)),
        top: opensUp ? undefined : y + height,
        width,
      });
      setIsCategoryOpen(true);
      setIsVatOpen(false);
    });
  };

  const openVatDropdown = () => {
    const modalRoot = modalRootRef.current;
    if (!modalRoot) {
      return;
    }

    vatTriggerRef.current?.measureLayout(modalRoot, (x, y, width, height) => {
      const { width: viewportWidth, height: viewportHeight } = modalViewportSize.current;
      const margin = 12;
      const desiredHeight = PRODUCT_VAT_OPTIONS.length * 40;
      const spaceBelow = viewportHeight - y - height - margin;
      const spaceAbove = y - margin;
      const opensUp = spaceBelow < desiredHeight && spaceAbove > spaceBelow;
      const availableSpace = opensUp ? spaceAbove : spaceBelow;

      setVatDropdownPlacement({
        bottom: opensUp ? viewportHeight - y : undefined,
        left: Math.max(margin, Math.min(x, viewportWidth - width - margin)),
        maxHeight: Math.max(80, Math.min(desiredHeight, availableSpace)),
        top: opensUp ? undefined : y + height,
        width,
      });
      setIsCategoryOpen(false);
      setIsVatOpen(true);
    });
  };

  const closeCategoryDropdown = () => {
    setIsCategoryOpen(false);
    setCategoryDropdownPlacement(null);
    setIsVatOpen(false);
    setVatDropdownPlacement(null);
  };

  const handleBarcodeScanned = useCallback(
    (result: BarcodeScanningResult) => {
      if (scanLock.current) {
        return;
      }

      const barcode = result.data.trim();
      scanLock.current = true;
      setIsScanning(false);
      if (isSaleMode) {
        void lookupSaleBarcode(barcode);
        return;
      }

      setScannedCode({ type: result.type, data: barcode });
      setMatchedProduct(null);
      setLookupError(null);
      setName('');
      setStock('');
      setUnit('Adet');
      setPrice('');
      setPurchasePrice('');
      setVatOption('%20');
      setCustomVatRate('');
      setCategory('');
      setIsCategoryOpen(false);
      setIsVatOpen(false);
      setStockToAdd('');
      setFeedback(null);
      void lookupBarcode(barcode);
    },
    [isSaleMode, lookupBarcode, lookupSaleBarcode]
  );

  const handleScanAgain = () => {
    lookupRequestId.current += 1;
    scanLock.current = false;
    setScannedCode(null);
    setMatchedProduct(null);
    setIsLookupLoading(false);
    setLookupError(null);
    setIsSaleMode(false);
    setIsScanning(true);
    setCameraError(null);
    closeCategoryDropdown();
    setFeedback(null);

    if (!permission?.granted) {
      requestPermission();
    }
  };

  const handleStartSale = () => {
    setScannedCode(null);
    setMatchedProduct(null);
    setSaleItems([]);
    setIsSaleMode(true);
    setIsScanning(true);
    setIsLookupLoading(false);
    setFeedback(null);
    scanLock.current = false;
    if (!permission?.granted) {
      requestPermission();
    }
  };

  const handleNewSaleScan = () => {
    lookupRequestId.current += 1;
    scanLock.current = false;
    setIsScanning(true);
    setIsLookupLoading(false);
    setFeedback(null);
    setCameraError(null);
    if (!permission?.granted) {
      requestPermission();
    }
  };

  const handleCancelSale = () => {
    lookupRequestId.current += 1;
    scanLock.current = false;
    setSaleItems([]);
    setIsSaleMode(false);
    setIsScanning(true);
    setIsLookupLoading(false);
    setFeedback(null);
  };

  const handleCompleteSale = async () => {
    if (saleItems.length === 0) {
      setFeedback({ type: 'error', message: 'Satış listesine en az bir ürün ekle.' });
      return;
    }

    scanLock.current = true;
    setIsScanning(false);
    let items: SaleStockItem[];
    try {
      items = saleItems.map((item) => {
        const amount = parseNumericInput(item.miktar);
        const priceValue = parseNumericInput(item.fiyat);
        if (
          !Number.isFinite(amount) ||
          amount <= 0 ||
          (item.product.birim === 'Adet' && !Number.isInteger(amount))
        ) {
          throw new Error(
            item.product.birim === 'Adet'
              ? `${item.product.ad} için tam sayı miktar gir.`
              : `${item.product.ad} için geçerli miktar gir.`
          );
        }
        if (amount > item.product.stok) {
          throw new Error(`${item.product.ad} için stok yetersiz.`);
        }
        if (!Number.isFinite(priceValue) || priceValue <= 0) {
          throw new Error(`${item.product.ad} için geçerli satış fiyatı gir.`);
        }
        return {
          productId: item.product.id,
          miktar: amount,
          satisFiyati: priceValue,
        };
      });
    } catch (error) {
      setFeedback({ type: 'error', message: getProductErrorMessage(error) });
      return;
    }

    setPendingAction('sale');
    setFeedback(null);
    try {
      await stoktanSatisYap(items);
      setSaleItems([]);
      setIsSaleMode(false);
      setIsScanning(true);
      scanLock.current = false;
      setFeedback({
        type: 'success',
        message: 'Satış tamamlandı, fiş kaydedildi ve stoklar güncellendi.',
      });
    } catch (error) {
      setFeedback({ type: 'error', message: getProductErrorMessage(error) });
    } finally {
      setPendingAction(null);
    }
  };

  const handleAddProduct = async () => {
    if (!scannedCode) {
      return;
    }

    const trimmedName = name.trim();
    const trimmedCategory = category.trim();
    const stockValue = parseNumericInput(stock);
    const priceValue = parseNumericInput(price);
    const purchasePriceValue = parseNumericInput(purchasePrice);
    const kdvOrani =
      vatOption === 'Diğer'
        ? parseNumericInput(customVatRate)
        : Number(vatOption.slice(1));

    if (
      !trimmedName ||
      !stock.trim() ||
      !price.trim() ||
      !purchasePrice.trim() ||
      !trimmedCategory ||
      (vatOption === 'Diğer' && !customVatRate.trim())
    ) {
      setFeedback({ type: 'error', message: 'Lütfen tüm ürün alanlarını doldur.' });
      return;
    }
    if (!PRODUCT_CATEGORIES.some((option) => option === trimmedCategory)) {
      setFeedback({ type: 'error', message: 'Lütfen listeden geçerli bir kategori seç.' });
      return;
    }
    if (
      !Number.isFinite(stockValue) ||
      stockValue < 0 ||
      (unit === 'Adet' && !Number.isInteger(stockValue))
    ) {
      setFeedback({
        type: 'error',
        message:
          unit === 'Adet'
            ? 'Adet birimli stok sıfır veya daha büyük bir tam sayı olmalı.'
            : 'Stok miktarı sıfır veya daha büyük geçerli bir sayı olmalı.',
      });
      return;
    }
    if (!Number.isFinite(priceValue) || priceValue <= 0) {
      setFeedback({ type: 'error', message: 'Fiyat sıfırdan büyük geçerli bir sayı olmalı.' });
      return;
    }
    if (!Number.isFinite(purchasePriceValue) || purchasePriceValue < 0) {
      setFeedback({
        type: 'error',
        message: 'Alış fiyatı sıfır veya daha büyük geçerli bir sayı olmalı.',
      });
      return;
    }
    if (!Number.isFinite(kdvOrani) || kdvOrani < 0 || kdvOrani > 100) {
      setFeedback({ type: 'error', message: 'KDV oranı 0 ile 100 arasında geçerli bir sayı olmalı.' });
      return;
    }

    const product: ProductInput & { barkod: string } = {
      ad: trimmedName,
      stok: stockValue,
      birim: unit,
      fiyat: priceValue,
      alisFiyati: purchasePriceValue,
      kdvOrani,
      kategori: trimmedCategory,
      minimumStok: 0,
      barkod: scannedCode.data,
    };

    setPendingAction('create');
    setFeedback(null);
    try {
      const result = await urunBarkodlaEkle(product);
      setMatchedProduct(result.product);
      setFeedback({
        type: 'success',
        message: result.created
          ? 'Ürün barkoduyla envantere eklendi.'
          : 'Bu barkod zaten kayıtlı. Mevcut ürün gösteriliyor.',
      });
    } catch (error) {
      setFeedback({ type: 'error', message: getProductErrorMessage(error) });
    } finally {
      setPendingAction(null);
    }
  };

  const handleAddStock = async () => {
    if (!matchedProduct) {
      return;
    }

    const amount = parseNumericInput(stockToAdd);
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      (matchedProduct.birim !== 'Kg' && !Number.isInteger(amount))
    ) {
      setFeedback({
        type: 'error',
        message:
          matchedProduct.birim === 'Kg'
            ? 'Eklenecek stok miktarı sıfırdan büyük geçerli bir sayı olmalı.'
            : 'Adet birimli ürünler için sıfırdan büyük tam sayı gir.',
      });
      return;
    }

    setPendingAction('stock');
    setFeedback(null);
    try {
      const updatedProduct = await urunStoguEkle(matchedProduct.id, amount);
      setMatchedProduct(updatedProduct);
      setStockToAdd('');
      setFeedback({ type: 'success', message: 'Stok başarıyla eklendi.' });
    } catch (error) {
      setFeedback({ type: 'error', message: getProductErrorMessage(error) });
    } finally {
      setPendingAction(null);
    }
  };

  const handleEditProduct = () => {
    if (!matchedProduct) {
      return;
    }

    lookupRequestId.current += 1;
    setScannedCode(null);
    router.push({
      pathname: '/(tabs)/urun-ekle',
      params: { productId: matchedProduct.id },
    });
  };

  return (
    <>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.screenKeyboardAvoiding}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>ÜRÜN TANIMLAMA</Text>
          <Text style={styles.title}>Barkod / QR Tara</Text>
          <Text style={styles.subtitle}>Ürünün barkodunu veya QR kodunu kameraya hizala.</Text>
        </View>

        <View style={styles.cameraCard}>
          {canShowCamera ? (
            <CameraView
              barcodeScannerSettings={{ barcodeTypes: ['qr', 'ean13', 'ean8', 'upc_a'] }}
              facing="back"
              onBarcodeScanned={isScanning ? handleBarcodeScanned : undefined}
              onMountError={(event) => setCameraError(event.message)}
              style={StyleSheet.absoluteFill}
            />
          ) : (
            <View style={styles.cameraPlaceholder}>
              <View style={styles.placeholderIcon}>
                <AppIcon name="camera-outline" color={colors.blue} size={28} />
              </View>
              <Text style={styles.placeholderTitle}>
                {cameraError
                  ? 'Kamera başlatılamadı'
                  : !permission
                    ? 'Kamera hazırlanıyor'
                    : 'Kamera izni gerekli'}
              </Text>
              <Text style={styles.placeholderText}>
                {cameraError
                  ? cameraError
                  : permission?.canAskAgain === false
                    ? 'Tarama yapmak için cihaz ayarlarından kamera izni ver.'
                    : 'Barkod ve QR kodlarını okutmak için kamera erişimine izin ver.'}
              </Text>
              {permission && !permission.granted && permission.canAskAgain ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={requestPermission}
                  style={styles.permissionButton}>
                  <AppIcon name="camera-outline" color={colors.surface} size={17} />
                  <Text style={styles.permissionButtonText}>Kamerayı Etkinleştir</Text>
                </Pressable>
              ) : null}
            </View>
          )}

          {canShowCamera ? (
            <View pointerEvents="none" style={styles.cameraOverlay}>
              <View style={styles.cameraTopRow}>
                <View style={styles.liveBadge}>
                  <View style={[styles.liveDot, !isScanning && styles.pausedDot]} />
                  <Text style={styles.liveText}>
                    {isScanning ? 'CANLI TARAMA' : 'TARAMA DURAKLATILDI'}
                  </Text>
                </View>
                <Text style={styles.cameraMode}>QR · EAN-13 · EAN-8 · UPC-A</Text>
              </View>
              <View style={styles.scanFrame}>
                {isScanning ? (
                  <Animated.View
                    style={[
                      styles.scanLine,
                      { transform: [{ translateY: scanLineY }] },
                    ]}
                  />
                ) : null}
              </View>
              <View style={styles.cameraHint}>
                <Text style={styles.cameraHintText}>
                  {isScanning ? 'Kodu çerçevenin içine hizala' : 'Barkod okundu'}
                </Text>
              </View>
            </View>
          ) : null}
        </View>

        <View style={styles.controlsRow}>
          <View style={styles.scanStatus}>
            <View style={[styles.statusDot, isScanning && permission?.granted && styles.activeDot]} />
            <Text style={styles.scanStatusText}>
              {isSaleMode
                ? isLookupLoading
                  ? 'Ürün aranıyor...'
                  : isScanning
                    ? 'Satış için barkod bekleniyor'
                    : `${saleItems.length} ürün satış listesinde`
                : scannedCode
                  ? 'Barkod okundu'
                  : permission?.granted
                    ? 'Taramaya hazır'
                    : 'Kamera izni bekleniyor'}
            </Text>
          </View>
          {!isSaleMode ? (
            <Pressable
              accessibilityRole="button"
              onPress={handleScanAgain}
              style={styles.rescanButton}>
              <AppIcon name="refresh-outline" color={colors.surface} size={17} />
              <Text style={styles.rescanText}>Tekrar Tara</Text>
            </Pressable>
          ) : null}
        </View>

        {!isSaleMode && !scannedCode && feedback ? (
          <FeedbackMessage feedback={feedback} />
        ) : null}

        {!isSaleMode ? (
          <Pressable
            accessibilityRole="button"
            onPress={handleStartSale}
            style={styles.startSaleButton}>
            <AppIcon name="cart-outline" color={colors.surface} size={18} />
            <Text style={styles.startSaleText}>Satış Yap</Text>
          </Pressable>
        ) : (
          <View style={styles.salePanel}>
            <View style={styles.saleHeader}>
              <View>
                <Text style={styles.saleTitle}>Yeni Satış</Text>
                <Text style={styles.saleSubtitle}>Barkodları okutarak ürünleri ekle.</Text>
              </View>
              <AppIcon name="cart-outline" color={colors.blue} size={22} />
            </View>

            {feedback ? <FeedbackMessage feedback={feedback} /> : null}

            {isLookupLoading ? (
              <View style={styles.saleLoading}>
                <ActivityIndicator color={colors.blue} />
                <Text style={styles.saleSubtitle}>Ürün aranıyor...</Text>
              </View>
            ) : null}

            {saleItems.length > 0 ? (
              <View style={styles.saleItems}>
                {saleItems.map((item) => (
                  <View key={item.product.id} style={styles.saleItem}>
                    <View style={styles.saleItemHeading}>
                      <Text numberOfLines={1} style={styles.saleItemName}>
                        {item.product.ad}
                      </Text>
                      <Text style={styles.saleItemStock}>
                        Stok: {item.product.stok} {item.product.birim}
                      </Text>
                    </View>
                    <View style={styles.saleItemInputs}>
                      <View style={styles.saleInputGroup}>
                        <Text style={styles.saleInputLabel}>Miktar ({item.product.birim})</Text>
                        <TextInput
                          accessibilityLabel={`${item.product.ad} miktarı`}
                          keyboardType="decimal-pad"
                          onChangeText={(value) =>
                            setSaleItems((current) =>
                              current.map((currentItem) =>
                                currentItem.product.id === item.product.id
                                  ? { ...currentItem, miktar: value }
                                  : currentItem
                              )
                            )
                          }
                          style={styles.saleInput}
                          value={item.miktar}
                        />
                      </View>
                      <View style={styles.saleInputGroup}>
                        <Text style={styles.saleInputLabel}>Satış Fiyatı (₺)</Text>
                        <TextInput
                          accessibilityLabel={`${item.product.ad} satış fiyatı`}
                          keyboardType="decimal-pad"
                          onChangeText={(value) =>
                            setSaleItems((current) =>
                              current.map((currentItem) =>
                                currentItem.product.id === item.product.id
                                  ? { ...currentItem, fiyat: value }
                                  : currentItem
                              )
                            )
                          }
                          style={styles.saleInput}
                          value={item.fiyat}
                        />
                      </View>
                    </View>
                  </View>
                ))}
                <View style={styles.saleTotalRow}>
                  <Text style={styles.saleTotalLabel}>Toplam</Text>
                  <Text style={styles.saleTotalValue}>
                    {formatPrice(calculateSaleTotal(saleItems))}
                  </Text>
                </View>
              </View>
            ) : (
              <Text style={styles.saleEmptyText}>Satış listesine henüz ürün eklenmedi.</Text>
            )}

            <Pressable
              accessibilityRole="button"
              disabled={pendingAction !== null}
              onPress={handleNewSaleScan}
              style={[styles.newSaleScanButton, pendingAction !== null && styles.disabledButton]}>
              <AppIcon name="barcode-outline" color={colors.blue} size={18} />
              <Text style={styles.newSaleScanText}>Yeni Ürün Tara</Text>
            </Pressable>
            <View style={styles.saleActions}>
              <Pressable
                accessibilityRole="button"
                disabled={pendingAction !== null}
                onPress={handleCancelSale}
                style={[styles.cancelSaleButton, pendingAction !== null && styles.disabledButton]}>
                <Text style={styles.cancelSaleText}>Satışı İptal Et</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={pendingAction !== null || saleItems.length === 0}
                onPress={() => void handleCompleteSale()}
                style={[
                  styles.completeSaleButton,
                  (pendingAction !== null || saleItems.length === 0) && styles.disabledButton,
                ]}>
                {pendingAction === 'sale' ? (
                  <ActivityIndicator color={colors.surface} size="small" />
                ) : (
                  <AppIcon name="checkmark" color={colors.surface} size={18} />
                )}
                <Text style={styles.completeSaleText}>
                  {pendingAction === 'sale' ? 'Tamamlanıyor...' : 'Satışı Tamamla'}
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        <View style={styles.instructionCard}>
          <AppIcon name="barcode-outline" color={colors.blue} size={20} />
          <Text style={styles.instructionText}>
            Okunan barkod kendi ürünlerinle eşleştirilir. Yeni ürünü buradan ekleyebilir veya
            kayıtlı ürüne stok ekleyebilirsin.
          </Text>
        </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        animationType="fade"
        onRequestClose={handleScanAgain}
        transparent
        visible={scannedCode !== null}>
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.modalAvoiding}>
            <View
              ref={modalRootRef}
              onLayout={(event) => {
                modalViewportSize.current = {
                  width: event.nativeEvent.layout.width,
                  height: event.nativeEvent.layout.height,
                };
                setModalViewportHeight(event.nativeEvent.layout.height);
              }}
              style={styles.modalOverlayRoot}>
              <View style={styles.modalViewport}>
                <View
                  style={[
                    styles.modalCard,
                    {
                      maxHeight: modalViewportHeight
                        ? Math.max(120, modalViewportHeight - 40)
                        : '90%',
                    },
                  ]}>
                <ScrollView
                  contentContainerStyle={styles.modalContent}
                  keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                  style={styles.modalScroll}>
                  <View style={styles.modalHeader}>
                    <View style={styles.modalHeaderIcon}>
                      <AppIcon name="barcode-outline" color={colors.blue} size={21} />
                    </View>
                    <View style={styles.modalHeaderText}>
                      <Text style={styles.modalTitle}>
                        {matchedProduct ? 'Ürün Bulundu' : 'Barkod Okundu'}
                      </Text>
                      <Text style={styles.modalSubtitle}>
                        {matchedProduct
                          ? 'Kayıtlı ürün bilgileri'
                          : 'Ürün bilgilerini envanterine ekle'}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityLabel="Pencereyi kapat"
                      accessibilityRole="button"
                      onPress={handleScanAgain}
                      style={styles.closeButton}>
                      <AppIcon name="close" color={colors.muted} size={21} />
                    </Pressable>
                  </View>

                  <View style={styles.modalFormContent}>
                {scannedCode ? <ReadOnlyField label="Barkod" value={scannedCode.data} /> : null}

                {isLookupLoading ? (
                  <View style={styles.lookupState}>
                    <ActivityIndicator color={colors.blue} />
                    <Text style={styles.lookupText}>Ürün barkod numarasına göre aranıyor...</Text>
                  </View>
                ) : lookupError ? (
                  <View style={styles.lookupErrorCard}>
                    <Text accessibilityRole="alert" style={styles.lookupErrorText}>
                      {lookupError}
                    </Text>
                    <ModalButton
                      label="Tekrar Dene"
                      icon="refresh-outline"
                      variant="secondary"
                      disabled={pendingAction !== null}
                      onPress={() => {
                        if (scannedCode) {
                          void lookupBarcode(scannedCode.data);
                        }
                      }}
                    />
                  </View>
                ) : matchedProduct ? (
                  <>
                    <View style={styles.foundProduct}>
                      <Text style={styles.foundProductName}>{matchedProduct.ad}</Text>
                      <View style={styles.detailTiles}>
                        <InfoTile
                          label="Stok"
                          value={`${matchedProduct.stok} ${matchedProduct.birim}`}
                        />
                        <InfoTile label="Fiyat" value={formatPrice(matchedProduct.fiyat)} />
                      </View>
                      <InfoRow label="Kategori" value={matchedProduct.kategori} />
                      <InfoRow label="KDV" value={`%${matchedProduct.kdvOrani}`} />
                    </View>

                    <ModalInput
                      label={`Eklenecek Stok (${matchedProduct.birim})`}
                      placeholder={matchedProduct.birim === 'Kg' ? 'Örn. 1,5' : 'Miktar girin'}
                      value={stockToAdd}
                      onChangeText={setStockToAdd}
                      keyboardType="decimal-pad"
                      editable={pendingAction === null}
                    />
                    {feedback ? <FeedbackMessage feedback={feedback} /> : null}
                    <View style={styles.modalActions}>
                      <ModalButton
                        label="Stok Ekle"
                        icon="add-outline"
                        variant="primary"
                        loading={pendingAction === 'stock'}
                        disabled={pendingAction !== null}
                        onPress={handleAddStock}
                      />
                      <ModalButton
                        label="Düzenle"
                        icon="create-outline"
                        variant="secondary"
                        disabled={pendingAction !== null}
                        onPress={handleEditProduct}
                      />
                    </View>
                    <ModalButton
                      label="Tekrar Tara"
                      icon="refresh-outline"
                      variant="quiet"
                      disabled={pendingAction !== null}
                      onPress={handleScanAgain}
                    />
                  </>
                ) : (
                  <>
                    <ModalInput
                      label="Ürün Adı"
                      placeholder="Örn. Tam Yağlı Süt"
                      value={name}
                      onChangeText={setName}
                      autoCapitalize="words"
                      editable={pendingAction === null}
                    />
                    <ModalInput
                      label="Stok Miktarı"
                      placeholder={unit === 'Kg' ? 'Örn. 1,5' : 'Miktar girin'}
                      value={stock}
                      onChangeText={setStock}
                      keyboardType="decimal-pad"
                      editable={pendingAction === null}
                    />
                    <View style={styles.modalField}>
                      <Text style={styles.modalFieldLabel}>Birim</Text>
                      <View style={styles.unitOptions}>
                        {PRODUCT_UNITS.map((option) => (
                          <Pressable
                            key={option}
                            accessibilityRole="button"
                            accessibilityState={{ selected: unit === option }}
                            disabled={pendingAction !== null}
                            onPress={() => setUnit(option)}
                            style={[
                              styles.unitOption,
                              unit === option && styles.unitOptionSelected,
                            ]}>
                            <Text
                              style={[
                                styles.unitOptionText,
                                unit === option && styles.unitOptionTextSelected,
                              ]}>
                              {option}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                    <ModalInput
                      label="Alış Fiyatı"
                      placeholder="0,00"
                      value={purchasePrice}
                      onChangeText={setPurchasePrice}
                      keyboardType="decimal-pad"
                      editable={pendingAction === null}
                    />
                    <ModalInput
                      label="Fiyat"
                      placeholder="0,00"
                      value={price}
                      onChangeText={setPrice}
                      keyboardType="decimal-pad"
                      editable={pendingAction === null}
                    />
                    <View style={styles.modalField}>
                      <Text style={styles.modalFieldLabel}>Kategori</Text>
                      <Pressable
                        ref={categoryTriggerRef}
                        accessibilityLabel={`Kategori: ${category || 'Kategori seçin'}`}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: pendingAction !== null }}
                        disabled={pendingAction !== null}
                        onPress={() => {
                          if (isCategoryOpen) {
                            closeCategoryDropdown();
                          } else {
                            openCategoryDropdown();
                          }
                        }}
                        style={styles.categorySelect}>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.categorySelectText,
                            !category && styles.categoryPlaceholder,
                          ]}>
                          {category || 'Kategori seçin'}
                        </Text>
                        <AppIcon
                          name={isCategoryOpen ? 'chevron-up' : 'chevron-down'}
                          color={colors.muted}
                          size={18}
                        />
                      </Pressable>
                    </View>

                    <View style={styles.modalField}>
                      <Text style={styles.modalFieldLabel}>KDV Oranı</Text>
                      <Pressable
                        ref={vatTriggerRef}
                        accessibilityLabel={`KDV Oranı: ${vatOption}`}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: pendingAction !== null }}
                        disabled={pendingAction !== null}
                        onPress={() => {
                          if (isVatOpen) {
                            closeCategoryDropdown();
                          } else {
                            openVatDropdown();
                          }
                        }}
                        style={styles.categorySelect}>
                        <Text style={styles.categorySelectText}>{vatOption}</Text>
                        <AppIcon
                          name={isVatOpen ? 'chevron-up' : 'chevron-down'}
                          color={colors.muted}
                          size={18}
                        />
                      </Pressable>
                    </View>
                    {vatOption === 'Diğer' ? (
                      <ModalInput
                        label="KDV Oranı (%)"
                        placeholder="Örn. 8,5"
                        value={customVatRate}
                        onChangeText={setCustomVatRate}
                        keyboardType="decimal-pad"
                        editable={pendingAction === null}
                      />
                    ) : null}

                    {feedback ? <FeedbackMessage feedback={feedback} /> : null}
                    <View style={styles.modalActions}>
                      <ModalButton
                        label="Ürünü Ekle"
                        icon="add-outline"
                        variant="primary"
                        loading={pendingAction === 'create'}
                        disabled={pendingAction !== null}
                        onPress={handleAddProduct}
                      />
                    </View>
                    <ModalButton
                      label="Tekrar Tara"
                      icon="refresh-outline"
                      variant="quiet"
                      disabled={pendingAction !== null}
                      onPress={handleScanAgain}
                    />
                  </>
                )}
                </View>
                </ScrollView>
                </View>
              </View>
              {(isCategoryOpen && categoryDropdownPlacement) ||
              (isVatOpen && vatDropdownPlacement) ? (
                <View pointerEvents="box-none" style={styles.categoryDropdownLayer}>
                  <Pressable
                    accessibilityLabel="Seçenek listesini kapat"
                    accessibilityRole="button"
                    onPress={closeCategoryDropdown}
                    style={StyleSheet.absoluteFill}
                  />
                  <ScrollView
                    keyboardShouldPersistTaps="handled"
                    nestedScrollEnabled
                    showsVerticalScrollIndicator
                    style={[
                      styles.categoryDropdownPanel,
                      isCategoryOpen ? categoryDropdownPlacement : vatDropdownPlacement,
                    ]}>
                    {(isCategoryOpen ? PRODUCT_CATEGORIES : PRODUCT_VAT_OPTIONS).map((option) => {
                      const isSelected =
                        isCategoryOpen ? category === option : vatOption === option;
                      return (
                      <Pressable
                        key={option}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        onPress={() => {
                          if (isCategoryOpen) {
                            setCategory(option);
                          } else {
                            const selectedOption = PRODUCT_VAT_OPTIONS.find(
                              (candidate) => candidate === option
                            );
                            if (selectedOption) {
                              setVatOption(selectedOption);
                              if (selectedOption === 'Diğer') {
                                setCustomVatRate('');
                              }
                            }
                          }
                          closeCategoryDropdown();
                        }}
                        style={[
                          styles.categoryOption,
                          isSelected && styles.categoryOptionSelected,
                        ]}>
                        <Text
                          style={[
                            styles.categoryOptionText,
                            isSelected && styles.categoryOptionTextSelected,
                          ]}>
                          {option}
                        </Text>
                        {isSelected ? (
                          <AppIcon name="checkmark" color={colors.blue} size={17} />
                        ) : null}
                      </Pressable>
                    );
                    })}
                  </ScrollView>
                </View>
              ) : null}
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </>
  );
}

function parseNumericInput(value: string) {
  return Number(value.trim().replace(',', '.'));
}

function calculateSaleTotal(items: SaleItem[]) {
  return items.reduce((total, item) => {
    const subtotal =
      (parseNumericInput(item.miktar) || 0) * (parseNumericInput(item.fiyat) || 0);
    return total + subtotal + (subtotal * item.product.kdvOrani) / 100;
  }, 0);
}

function formatPrice(price: number) {
  return `${price.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ₺`;
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.modalField}>
      <Text style={styles.modalFieldLabel}>{label}</Text>
      <View style={[styles.modalInputShell, styles.readOnlyField]}>
        <Text selectable style={styles.readOnlyText}>
          {value}
        </Text>
        <AppIcon name="lock-closed-outline" color={colors.muted} size={16} />
      </View>
    </View>
  );
}

function ModalInput({
  label,
  placeholder,
  value,
  onChangeText,
  keyboardType,
  autoCapitalize,
  editable,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (value: string) => void;
  keyboardType?: TextInputProps['keyboardType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
  editable: boolean;
}) {
  return (
    <View style={styles.modalField}>
      <Text style={styles.modalFieldLabel}>{label}</Text>
      <View style={[styles.modalInputShell, !editable && styles.disabledInput]}>
        <TextInput
          accessibilityLabel={label}
          autoCapitalize={autoCapitalize ?? 'none'}
          autoCorrect={false}
          editable={editable}
          keyboardType={keyboardType}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          style={styles.modalTextInput}
          value={value}
        />
      </View>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text numberOfLines={2} style={styles.infoValue}>
        {value}
      </Text>
    </View>
  );
}

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoTile}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function FeedbackMessage({
  feedback,
}: {
  feedback: { type: 'success' | 'error'; message: string };
}) {
  return (
    <Text
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={[
        styles.feedback,
        feedback.type === 'success' ? styles.feedbackSuccess : styles.feedbackError,
      ]}>
      {feedback.message}
    </Text>
  );
}

function ModalButton({
  label,
  icon,
  variant,
  onPress,
  disabled,
  loading = false,
}: {
  label: string;
  icon: IconName;
  variant: 'primary' | 'secondary' | 'quiet';
  onPress: () => void;
  disabled: boolean;
  loading?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.modalButton,
        styles[variant],
        disabled && styles.disabledButton,
      ]}>
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? colors.surface : colors.navy} size="small" />
      ) : (
        <AppIcon
          name={icon}
          color={variant === 'primary' ? colors.surface : colors.navy}
          size={17}
        />
      )}
      <Text style={[styles.modalButtonText, variant === 'primary' && styles.primaryButtonText]}>
        {loading ? 'İşleniyor...' : label}
      </Text>
    </Pressable>
  );
}

const subscribeToHydration = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function AppIcon({
  name,
  color,
  size,
}: {
  name: IconName;
  color: ColorValue;
  size: number;
}) {
  const isHydrated = useSyncExternalStore(
    subscribeToHydration,
    getClientSnapshot,
    getServerSnapshot
  );

  if (Platform.OS === 'web' && !isHydrated) {
    return <View style={{ width: size, height: size }} />;
  }

  return <Ionicons name={name} color={color} size={size} />;
}

const styles = StyleSheet.create({
  screenKeyboardAvoiding: {
    flex: 1,
  },
  scrollView: {
    backgroundColor: colors.background,
    flex: 1,
  },
  content: {
    paddingBottom: 138,
    paddingHorizontal: 20,
    paddingTop: 26,
  },
  header: {
    marginBottom: 18,
  },
  eyebrow: {
    color: colors.blue,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 7,
  },
  title: {
    color: colors.navy,
    fontSize: 27,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 5,
  },
  cameraCard: {
    backgroundColor: colors.camera,
    borderRadius: 22,
    height: 300,
    overflow: 'hidden',
  },
  cameraPlaceholder: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  placeholderIcon: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 20,
    height: 58,
    justifyContent: 'center',
    marginBottom: 14,
    width: 58,
  },
  placeholderTitle: {
    color: colors.surface,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  placeholderText: {
    color: '#D5DDE7',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 7,
    textAlign: 'center',
  },
  permissionButton: {
    alignItems: 'center',
    backgroundColor: colors.blue,
    borderRadius: 13,
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    marginTop: 16,
    minHeight: 42,
    paddingHorizontal: 16,
  },
  permissionButtonText: {
    color: colors.surface,
    fontSize: 12,
    fontWeight: '700',
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'space-between',
    padding: 15,
  },
  cameraTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  liveBadge: {
    alignItems: 'center',
    backgroundColor: 'rgba(15,20,27,0.58)',
    borderRadius: 15,
    flexDirection: 'row',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  liveDot: {
    backgroundColor: colors.blue,
    borderRadius: 4,
    height: 7,
    marginRight: 6,
    width: 7,
  },
  pausedDot: {
    backgroundColor: '#A8B5C4',
  },
  liveText: {
    color: colors.surface,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  cameraMode: {
    color: colors.surface,
    fontSize: 9,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  scanFrame: {
    alignSelf: 'center',
    borderColor: 'rgba(255,255,255,0.88)',
    borderRadius: 18,
    borderWidth: 2,
    height: 150,
    overflow: 'hidden',
    width: 232,
  },
  scanLine: {
    backgroundColor: '#61C5FF',
    borderRadius: 2,
    height: 2,
    left: 12,
    position: 'absolute',
    right: 12,
    top: 72,
    shadowColor: '#61C5FF',
    shadowOpacity: 0.9,
    shadowRadius: 5,
  },
  cameraHint: {
    alignSelf: 'center',
    backgroundColor: 'rgba(15,20,27,0.62)',
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  cameraHintText: {
    color: colors.surface,
    fontSize: 12,
    fontWeight: '500',
  },
  controlsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
    marginTop: 13,
  },
  startSaleButton: {
    alignItems: 'center',
    backgroundColor: colors.blue,
    borderRadius: 15,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginBottom: 18,
    minHeight: 50,
  },
  startSaleText: {
    color: colors.surface,
    fontSize: 14,
    fontWeight: '700',
  },
  salePanel: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 18,
    padding: 15,
  },
  saleHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  saleTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '700',
  },
  saleSubtitle: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 4,
  },
  saleLoading: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 9,
    paddingVertical: 10,
  },
  saleEmptyText: {
    backgroundColor: '#F7FAFD',
    borderRadius: 12,
    color: colors.muted,
    fontSize: 12,
    paddingHorizontal: 12,
    paddingVertical: 14,
    textAlign: 'center',
  },
  saleItems: {
    gap: 10,
  },
  saleItem: {
    backgroundColor: '#F7FAFD',
    borderColor: colors.border,
    borderRadius: 13,
    borderWidth: 1,
    padding: 11,
  },
  saleItemHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 9,
  },
  saleItemName: {
    color: colors.navy,
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    marginRight: 8,
  },
  saleItemStock: {
    color: colors.muted,
    fontSize: 10,
  },
  saleItemInputs: {
    flexDirection: 'row',
    gap: 9,
  },
  saleInputGroup: {
    flex: 1,
  },
  saleInputLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '600',
    marginBottom: 5,
  },
  saleInput: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 10,
    borderWidth: 1,
    color: colors.text,
    fontSize: 13,
    minHeight: 40,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  saleTotalRow: {
    alignItems: 'center',
    borderTopColor: colors.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 3,
    paddingTop: 12,
  },
  saleTotalLabel: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  saleTotalValue: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '700',
  },
  newSaleScanButton: {
    alignItems: 'center',
    backgroundColor: colors.bluePale,
    borderColor: '#CDE5F8',
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    marginTop: 13,
    minHeight: 45,
  },
  newSaleScanText: {
    color: colors.blue,
    fontSize: 12,
    fontWeight: '700',
  },
  saleActions: {
    flexDirection: 'row',
    gap: 9,
    marginTop: 9,
  },
  cancelSaleButton: {
    alignItems: 'center',
    backgroundColor: '#F3F6F9',
    borderColor: colors.border,
    borderRadius: 13,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 9,
  },
  cancelSaleText: {
    color: colors.navy,
    fontSize: 11,
    fontWeight: '700',
  },
  completeSaleButton: {
    alignItems: 'center',
    backgroundColor: colors.blue,
    borderRadius: 13,
    flex: 1.25,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 8,
  },
  completeSaleText: {
    color: colors.surface,
    fontSize: 11,
    fontWeight: '700',
  },
  scanStatus: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    marginRight: 10,
  },
  statusDot: {
    backgroundColor: '#A8B5C4',
    borderRadius: 4,
    height: 8,
    marginRight: 7,
    width: 8,
  },
  activeDot: {
    backgroundColor: colors.blue,
  },
  scanStatusText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  rescanButton: {
    alignItems: 'center',
    backgroundColor: colors.navy,
    borderRadius: 13,
    flexDirection: 'row',
    gap: 6,
    minHeight: 42,
    paddingHorizontal: 14,
  },
  rescanText: {
    color: colors.surface,
    fontSize: 12,
    fontWeight: '700',
  },
  instructionCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 11,
    padding: 15,
  },
  instructionText: {
    color: colors.muted,
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
  },
  modalBackdrop: {
    backgroundColor: 'rgba(12, 27, 44, 0.58)',
    flex: 1,
  },
  modalAvoiding: {
    flex: 1,
    width: '100%',
  },
  modalOverlayRoot: {
    flex: 1,
    position: 'relative',
    width: '100%',
  },
  modalViewport: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 20,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 22,
    borderWidth: 1,
    maxWidth: 480,
    overflow: 'hidden',
    width: '100%',
  },
  modalHeader: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    paddingHorizontal: 17,
    paddingVertical: 14,
  },
  modalHeaderIcon: {
    alignItems: 'center',
    backgroundColor: colors.bluePale,
    borderRadius: 12,
    height: 40,
    justifyContent: 'center',
    marginRight: 11,
    width: 40,
  },
  modalHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  modalTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '700',
  },
  modalSubtitle: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 3,
  },
  closeButton: {
    alignItems: 'center',
    backgroundColor: '#F3F6F9',
    borderRadius: 11,
    height: 36,
    justifyContent: 'center',
    marginLeft: 8,
    width: 36,
  },
  modalScroll: {
    flexGrow: 0,
    flexShrink: 1,
    width: '100%',
  },
  modalContent: {
    paddingBottom: 17,
  },
  modalFormContent: {
    paddingHorizontal: 17,
    paddingTop: 17,
  },
  modalField: {
    marginBottom: 13,
  },
  modalFieldLabel: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  modalInputShell: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 46,
    paddingHorizontal: 12,
  },
  modalTextInput: {
    color: colors.text,
    flex: 1,
    fontSize: 13,
    minHeight: 44,
    paddingVertical: 8,
  },
  readOnlyField: {
    backgroundColor: '#F7FAFD',
    justifyContent: 'space-between',
  },
  readOnlyText: {
    color: colors.navy,
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    marginRight: 9,
  },
  disabledInput: {
    opacity: 0.65,
  },
  unitOptions: {
    flexDirection: 'row',
    gap: 9,
  },
  unitOption: {
    alignItems: 'center',
    backgroundColor: '#F7FAFD',
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 43,
  },
  unitOptionSelected: {
    backgroundColor: colors.bluePale,
    borderColor: '#A8D8F7',
  },
  unitOptionText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  unitOptionTextSelected: {
    color: colors.blue,
  },
  categorySelect: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 46,
    paddingHorizontal: 12,
  },
  categorySelectText: {
    color: colors.text,
    flex: 1,
    fontSize: 13,
    marginRight: 8,
  },
  categoryPlaceholder: {
    color: colors.muted,
  },
  categoryDropdownLayer: {
    ...StyleSheet.absoluteFill,
    elevation: 1000,
    zIndex: 1000,
  },
  categoryDropdownPanel: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    elevation: 24,
    position: 'absolute',
    zIndex: 1001,
  },
  categoryOption: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 39,
    paddingHorizontal: 12,
  },
  categoryOptionSelected: {
    backgroundColor: colors.bluePale,
  },
  categoryOptionText: {
    color: colors.text,
    fontSize: 12,
  },
  categoryOptionTextSelected: {
    color: colors.blue,
    fontWeight: '700',
  },
  lookupState: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  lookupText: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 10,
    textAlign: 'center',
  },
  lookupErrorCard: {
    backgroundColor: '#FFF4F4',
    borderRadius: 13,
    gap: 10,
    padding: 12,
  },
  lookupErrorText: {
    color: colors.error,
    fontSize: 12,
    lineHeight: 18,
  },
  foundProduct: {
    gap: 10,
    marginBottom: 14,
  },
  foundProductName: {
    color: colors.navy,
    fontSize: 18,
    fontWeight: '700',
  },
  detailTiles: {
    flexDirection: 'row',
    gap: 9,
  },
  infoRow: {
    backgroundColor: '#F7FAFD',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  infoLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '600',
    marginBottom: 3,
  },
  infoValue: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  infoTile: {
    backgroundColor: '#F7FAFD',
    borderRadius: 12,
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  feedback: {
    borderRadius: 11,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  feedbackSuccess: {
    backgroundColor: '#EAF8F0',
    color: colors.success,
  },
  feedbackError: {
    backgroundColor: '#FFF0F0',
    color: colors.error,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 9,
    marginBottom: 8,
    marginTop: 3,
  },
  modalButton: {
    alignItems: 'center',
    borderRadius: 13,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 10,
  },
  primary: {
    backgroundColor: colors.blue,
  },
  secondary: {
    backgroundColor: colors.bluePale,
    borderColor: '#CDE5F8',
    borderWidth: 1,
  },
  quiet: {
    backgroundColor: 'transparent',
  },
  disabledButton: {
    opacity: 0.55,
  },
  modalButtonText: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '700',
  },
  primaryButtonText: {
    color: colors.surface,
  },
});
