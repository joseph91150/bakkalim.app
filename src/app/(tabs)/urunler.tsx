import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useFocusEffect } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ComponentProps,
} from 'react';
import {
  ActivityIndicator,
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
} from 'react-native';

import { storeColors } from '@/constants/store-theme';
import { auth } from '@/firebase/firebase';
import {
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  PRODUCT_VAT_OPTIONS,
  getProductErrorMessage,
  getKdvSecimi,
  urunleriGetir,
  urunGuncelle,
  urunSil,
  type Product,
  type ProductInput,
  type ProductVatOption,
  type ProductUnit,
} from '@/services/productService';

const colors = {
  background: '#F3F7FC',
  surface: '#FFFFFF',
  navy: '#17324F',
  blue: storeColors.tabActive,
  bluePale: '#EAF5FE',
  text: '#223247',
  muted: '#77879A',
  border: '#DCE6F0',
  placeholder: '#9AA8B8',
  error: '#B84C4C',
};

type IconName = ComponentProps<typeof Ionicons>['name'];
type StockTone = 'available' | 'low' | 'empty';

const stockTones: Record<StockTone, { background: string; foreground: string; dot: string }> = {
  available: { background: '#EAF7EF', foreground: '#287A4C', dot: '#35A66A' },
  low: { background: '#FFF5E5', foreground: '#A96A08', dot: '#E7A52E' },
  empty: { background: '#FDEEEE', foreground: '#B84C4C', dot: '#D96868' },
};

export default function ProductsTab() {
  const [uid, setUid] = useState<string | null>();
  const [userProducts, setUserProducts] = useState<{ uid: string; products: Product[] } | null>(
    null
  );
  const [loadError, setLoadError] = useState<{ uid: string; message: string } | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{
    uid: string;
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(
    () =>
      onAuthStateChanged(
        auth,
        (user) => {
          setUid(user?.uid ?? null);
          setAuthError(null);
          setEditingProduct(null);
          setProductToDelete(null);
          setDeleteError(null);
        },
        (error) => {
          setUid(null);
          setAuthError(getProductErrorMessage(error));
          setEditingProduct(null);
          setProductToDelete(null);
          setDeleteError(null);
        }
      ),
    []
  );

  useFocusEffect(
    useCallback(() => {
      if (!uid) {
        return;
      }

      let isCurrent = true;

      urunleriGetir()
        .then((loadedProducts) => {
          if (isCurrent && auth.currentUser?.uid === uid) {
            setUserProducts({ uid, products: loadedProducts });
            setLoadError(null);
          }
        })
        .catch((error: unknown) => {
          if (isCurrent && auth.currentUser?.uid === uid) {
            setLoadError({ uid, message: getProductErrorMessage(error) });
          }
        });

      return () => {
        isCurrent = false;
      };
    }, [uid])
  );

  const products = uid && userProducts?.uid === uid ? userProducts.products : [];
  const isLoading =
    uid === undefined ||
    (Boolean(uid) && userProducts?.uid !== uid && loadError?.uid !== uid);
  const currentError = authError ?? (uid && loadError?.uid === uid ? loadError.message : null);

  const handleDelete = async (product: Product, ownerUid: string) => {
    setActionMessage(null);
    setDeleteError(null);
    setDeletingId(product.id);

    try {
      if (auth.currentUser?.uid !== ownerUid) {
        throw new Error('Kullanıcı oturumu değişti. Ürün listesini yeniden yükle.');
      }

      await urunSil(product.id);
      if (auth.currentUser?.uid === ownerUid) {
        setUserProducts((current) =>
          current?.uid === ownerUid
            ? {
                uid: ownerUid,
                products: current.products.filter(
                  (currentProduct) => currentProduct.id !== product.id
                ),
              }
            : current
        );
        setProductToDelete(null);
        setActionMessage({ uid: ownerUid, type: 'success', message: 'Ürün başarıyla silindi.' });
      }
    } catch (error) {
      if (auth.currentUser?.uid === ownerUid) {
        setDeleteError(getProductErrorMessage(error));
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleUpdate = async (product: Product, input: ProductInput) => {
    const ownerUid = uid;
    if (!ownerUid || auth.currentUser?.uid !== ownerUid) {
      throw new Error('Kullanıcı oturumu değişti. Ürün listesini yeniden yükle.');
    }

    await urunGuncelle(product.id, input);
    if (auth.currentUser?.uid !== ownerUid) {
      throw new Error('Kullanıcı oturumu değişti. Ürün listesi yeniden yüklendi.');
    }

    const updatedProduct = { ...product, ...input };
    setUserProducts((current) =>
      current?.uid === ownerUid
        ? {
            uid: ownerUid,
            products: current.products.map((currentProduct) =>
              currentProduct.id === product.id ? updatedProduct : currentProduct
            ),
          }
        : current
    );
    setActionMessage({ uid: ownerUid, type: 'success', message: 'Ürün başarıyla güncellendi.' });
  };

  return (
    <>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>STOK TAKİBİ</Text>
          <Text style={styles.title}>Ürünler</Text>
          <Text style={styles.subtitle}>Envanterindeki ürünleri görüntüle.</Text>
        </View>

        <View style={styles.searchField}>
          <AppIcon name="search-outline" color={colors.muted} size={20} />
          <TextInput
            accessibilityLabel="Ürün ara"
            placeholder="Ürünlerde ara"
            placeholderTextColor={colors.placeholder}
            returnKeyType="search"
            style={styles.searchInput}
          />
        </View>

        <View style={styles.listHeading}>
          <Text style={styles.listTitle}>Tüm Ürünler</Text>
          <Text style={styles.countLabel}>{isLoading ? '… ürün' : `${products.length} ürün`}</Text>
        </View>

        {actionMessage && actionMessage.uid === uid ? (
          <Text
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
            style={[
              styles.actionMessage,
              actionMessage.type === 'success' ? styles.successMessage : styles.errorMessage,
            ]}>
            {actionMessage.message}
          </Text>
        ) : null}
        {isLoading ? (
          <View style={styles.emptyState}>
            <ActivityIndicator color={colors.blue} />
            <Text style={styles.emptyText}>
              {uid === undefined ? 'Hesap bilgileri yükleniyor...' : 'Ürünler yükleniyor...'}
            </Text>
          </View>
        ) : currentError ? (
          <Text accessibilityRole="alert" style={[styles.actionMessage, styles.errorMessage]}>
            {currentError}
          </Text>
        ) : !uid ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>Giriş yapılmadı</Text>
            <Text style={styles.emptyText}>
              Kendi ürünlerini görmek için Hesap sekmesinden giriş yap.
            </Text>
          </View>
        ) : products.length > 0 ? (
          <View style={styles.productList}>
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                deleting={deletingId === product.id}
                actionsDisabled={deletingId !== null}
                onEdit={() => setEditingProduct(product)}
                onDelete={() => {
                  setDeleteError(null);
                  setProductToDelete(product);
                }}
              />
            ))}
          </View>
        ) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>Henüz ürün eklenmedi</Text>
            <Text style={styles.emptyText}>Ürün Ekle sekmesinden envanterini oluşturabilirsin.</Text>
          </View>
        )}
      </ScrollView>

      {editingProduct ? (
        <ProductEditModal
          key={editingProduct.id}
          product={editingProduct}
          onClose={() => setEditingProduct(null)}
          onSave={handleUpdate}
        />
      ) : null}
      <DeleteProductModal
        product={productToDelete}
        deleting={productToDelete ? deletingId === productToDelete.id : false}
        error={deleteError}
        onCancel={() => {
          if (deletingId === null) {
            setProductToDelete(null);
          }
        }}
        onConfirm={() => {
          if (productToDelete && uid) {
            void handleDelete(productToDelete, uid);
          }
        }}
      />
    </>
  );
}

function ProductEditModal({
  product,
  onClose,
  onSave,
}: {
  product: Product;
  onClose: () => void;
  onSave: (product: Product, input: ProductInput) => Promise<void>;
}) {
  const [name, setName] = useState(product.ad);
  const [stock, setStock] = useState(String(product.stok));
  const [unit, setUnit] = useState<ProductUnit>(product.birim);
  const [price, setPrice] = useState(String(product.fiyat).replace('.', ','));
  const [purchasePrice, setPurchasePrice] = useState(String(product.alisFiyati).replace('.', ','));
  const [category, setCategory] = useState(product.kategori);
  const [vatOption, setVatOption] = useState<ProductVatOption>(getKdvSecimi(product.kdvOrani));
  const [customVatRate, setCustomVatRate] = useState(
    String(product.kdvOrani).replace('.', ',')
  );
  const [isCategoryOpen, setIsCategoryOpen] = useState(false);
  const [isVatOpen, setIsVatOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSave = async () => {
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
      setFeedback('Lütfen tüm ürün alanlarını doldur.');
      return;
    }
    if (!PRODUCT_CATEGORIES.some((option) => option === trimmedCategory)) {
      setFeedback('Lütfen listeden geçerli bir kategori seç.');
      return;
    }
    if (
      !Number.isFinite(stockValue) ||
      stockValue < 0 ||
      (unit === 'Adet' && !Number.isInteger(stockValue))
    ) {
      setFeedback(
        unit === 'Adet'
          ? 'Adet birimli stok sıfır veya daha büyük bir tam sayı olmalı.'
          : 'Stok miktarı sıfır veya daha büyük geçerli bir sayı olmalı.'
      );
      return;
    }
    if (!Number.isFinite(priceValue) || priceValue <= 0) {
      setFeedback('Fiyat sıfırdan büyük geçerli bir sayı olmalı.');
      return;
    }
    if (!Number.isFinite(purchasePriceValue) || purchasePriceValue < 0) {
      setFeedback('Alış fiyatı sıfır veya daha büyük geçerli bir sayı olmalı.');
      return;
    }
    if (!Number.isFinite(kdvOrani) || kdvOrani < 0 || kdvOrani > 100) {
      setFeedback('KDV oranı 0 ile 100 arasında geçerli bir sayı olmalı.');
      return;
    }

    const input: ProductInput = {
      ad: trimmedName,
      stok: stockValue,
      birim: unit,
      fiyat: priceValue,
      alisFiyati: purchasePriceValue,
      kdvOrani,
      kategori: trimmedCategory,
      minimumStok: product.minimumStok,
    };

    setFeedback(null);
    setIsSaving(true);
    try {
      await onSave(product, input);
      setIsSaving(false);
      onClose();
    } catch (error) {
      setFeedback(getProductErrorMessage(error));
      setIsSaving(false);
    }
  };

  return (
    <Modal
      animationType="fade"
      onRequestClose={onClose}
      transparent
      visible>
      <View style={styles.editModalBackdrop}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.editModalKeyboard}>
          <View
            onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
            style={styles.editModalViewport}>
            <View
              style={[
                styles.editModalCard,
                {
                  maxHeight: viewportHeight ? Math.max(120, viewportHeight - 40) : '90%',
                },
              ]}>
              <ScrollView
                contentContainerStyle={styles.editModalContent}
                keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}>
                <View style={styles.editModalHeader}>
                  <View style={styles.editModalIcon}>
                    <AppIcon name="create-outline" color={colors.blue} size={21} />
                  </View>
                  <View style={styles.editModalHeading}>
                    <Text style={styles.editModalTitle}>Ürünü Düzenle</Text>
                    <Text style={styles.editModalSubtitle}>Ürün bilgilerini güncelle</Text>
                  </View>
                  <Pressable
                    accessibilityLabel="Pencereyi kapat"
                    accessibilityRole="button"
                    disabled={isSaving}
                    onPress={onClose}
                    style={styles.editModalClose}>
                    <AppIcon name="close" color={colors.muted} size={21} />
                  </Pressable>
                </View>

                <View style={styles.editModalFields}>
                  <EditModalInput
                    label="Ürün Adı"
                    value={name}
                    onChangeText={setName}
                    editable={!isSaving}
                    autoCapitalize="words"
                    placeholder="Ürün adı"
                  />
                  <EditModalInput
                    label="Stok"
                    value={stock}
                    onChangeText={setStock}
                    editable={!isSaving}
                    keyboardType="decimal-pad"
                    placeholder="Stok miktarı"
                  />

                  <View style={styles.editModalField}>
                    <Text style={styles.editModalLabel}>Birim</Text>
                    <View style={styles.editUnitOptions}>
                      {PRODUCT_UNITS.map((option) => (
                        <Pressable
                          key={option}
                          accessibilityRole="button"
                          accessibilityState={{
                            selected: unit === option,
                            disabled: isSaving,
                          }}
                          disabled={isSaving}
                          onPress={() => setUnit(option)}
                          style={[
                            styles.editUnitOption,
                            unit === option && styles.editUnitOptionSelected,
                          ]}>
                          <Text
                            style={[
                              styles.editUnitText,
                              unit === option && styles.editUnitTextSelected,
                            ]}>
                            {option}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>

                  <EditModalInput
                    label="Alış Fiyatı"
                    value={purchasePrice}
                    onChangeText={setPurchasePrice}
                    editable={!isSaving}
                    keyboardType="decimal-pad"
                    placeholder="0,00"
                  />

                  <EditModalInput
                    label="Fiyat"
                    value={price}
                    onChangeText={setPrice}
                    editable={!isSaving}
                    keyboardType="decimal-pad"
                    placeholder="0,00"
                  />

                  <View style={styles.editModalField}>
                    <Text style={styles.editModalLabel}>KDV Oranı</Text>
                    <Pressable
                      accessibilityLabel={`KDV Oranı: ${vatOption}`}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: isSaving }}
                      disabled={isSaving}
                      onPress={() => setIsVatOpen((open) => !open)}
                      style={styles.editCategorySelect}>
                      <Text style={styles.editCategoryValue}>{vatOption}</Text>
                      <AppIcon
                        name={isVatOpen ? 'chevron-up' : 'chevron-down'}
                        color={colors.muted}
                        size={18}
                      />
                    </Pressable>
                    {isVatOpen ? (
                      <ScrollView
                        keyboardShouldPersistTaps="handled"
                        nestedScrollEnabled
                        style={styles.editCategoryOptions}>
                        {PRODUCT_VAT_OPTIONS.map((option) => (
                          <Pressable
                            key={option}
                            accessibilityRole="button"
                            accessibilityState={{ selected: vatOption === option }}
                            onPress={() => {
                              setVatOption(option);
                              if (option === 'Diğer') {
                                setCustomVatRate('');
                              }
                              setIsVatOpen(false);
                            }}
                            style={[
                              styles.editCategoryOption,
                              vatOption === option && styles.editCategoryOptionSelected,
                            ]}>
                            <Text
                              style={[
                                styles.editCategoryOptionText,
                                vatOption === option && styles.editCategoryOptionTextSelected,
                              ]}>
                              {option}
                            </Text>
                            {vatOption === option ? (
                              <AppIcon name="checkmark" color={colors.blue} size={17} />
                            ) : null}
                          </Pressable>
                        ))}
                      </ScrollView>
                    ) : null}
                  </View>
                  {vatOption === 'Diğer' ? (
                    <EditModalInput
                      label="KDV Oranı (%)"
                      value={customVatRate}
                      onChangeText={setCustomVatRate}
                      editable={!isSaving}
                      keyboardType="decimal-pad"
                      placeholder="Örn. 8,5"
                    />
                  ) : null}

                  <View style={styles.editModalField}>
                    <Text style={styles.editModalLabel}>Kategori</Text>
                    <Pressable
                      accessibilityLabel={`Kategori: ${category || 'Kategori seçin'}`}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: isSaving }}
                      disabled={isSaving}
                      onPress={() => setIsCategoryOpen((open) => !open)}
                      style={styles.editCategorySelect}>
                      <Text
                        numberOfLines={1}
                        style={styles.editCategoryValue}>
                        {category}
                      </Text>
                      <AppIcon
                        name={isCategoryOpen ? 'chevron-up' : 'chevron-down'}
                        color={colors.muted}
                        size={18}
                      />
                    </Pressable>
                    {isCategoryOpen ? (
                      <ScrollView
                        keyboardShouldPersistTaps="handled"
                        nestedScrollEnabled
                        style={styles.editCategoryOptions}>
                        {PRODUCT_CATEGORIES.map((option) => (
                          <Pressable
                            key={option}
                            accessibilityRole="button"
                            accessibilityState={{ selected: category === option }}
                            onPress={() => {
                              setCategory(option);
                              setIsCategoryOpen(false);
                            }}
                            style={[
                              styles.editCategoryOption,
                              category === option && styles.editCategoryOptionSelected,
                            ]}>
                            <Text
                              style={[
                                styles.editCategoryOptionText,
                                category === option && styles.editCategoryOptionTextSelected,
                              ]}>
                              {option}
                            </Text>
                            {category === option ? (
                              <AppIcon name="checkmark" color={colors.blue} size={17} />
                            ) : null}
                          </Pressable>
                        ))}
                      </ScrollView>
                    ) : null}
                  </View>

                  {feedback ? (
                    <Text accessibilityRole="alert" style={styles.editModalError}>
                      {feedback}
                    </Text>
                  ) : null}
                  <View style={styles.editModalActions}>
                    <EditModalButton
                      label="Kaydet"
                      icon="checkmark"
                      primary
                      disabled={isSaving}
                      loading={isSaving}
                      onPress={handleSave}
                    />
                    <EditModalButton
                      label="Vazgeç"
                      icon="close-outline"
                      disabled={isSaving}
                      onPress={onClose}
                    />
                  </View>
                </View>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function EditModalInput({
  label,
  value,
  onChangeText,
  editable,
  placeholder,
  keyboardType,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  editable: boolean;
  placeholder: string;
  keyboardType?: TextInputProps['keyboardType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
}) {
  return (
    <View style={styles.editModalField}>
      <Text style={styles.editModalLabel}>{label}</Text>
      <View style={[styles.editModalInput, !editable && styles.editModalDisabled]}>
        <TextInput
          accessibilityLabel={label}
          autoCapitalize={autoCapitalize ?? 'none'}
          autoCorrect={false}
          editable={editable}
          keyboardType={keyboardType}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          style={styles.editModalTextInput}
          value={value}
        />
      </View>
    </View>
  );
}

function EditModalButton({
  label,
  icon,
  primary = false,
  danger = false,
  disabled,
  loading = false,
  onPress,
}: {
  label: string;
  icon: IconName;
  primary?: boolean;
  danger?: boolean;
  disabled: boolean;
  loading?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.editModalButton,
        primary ? styles.editModalPrimary : danger ? styles.editModalDanger : styles.editModalSecondary,
        disabled && styles.iconActionDisabled,
      ]}>
      {loading ? (
        <ActivityIndicator color={primary || danger ? colors.surface : colors.navy} size="small" />
      ) : (
        <AppIcon
          name={icon}
          color={primary || danger ? colors.surface : colors.navy}
          size={17}
        />
      )}
      <Text style={[styles.editModalButtonText, (primary || danger) && styles.editModalPrimaryText]}>
        {loading ? 'Kaydediliyor...' : label}
      </Text>
    </Pressable>
  );
}

function DeleteProductModal({
  product,
  deleting,
  error,
  onCancel,
  onConfirm,
}: {
  product: Product | null;
  deleting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      animationType="fade"
      onRequestClose={onCancel}
      transparent
      visible={product !== null}>
      <View style={styles.editModalBackdrop}>
        <View style={styles.deleteModalCard}>
          <View style={styles.deleteModalIcon}>
            <AppIcon name="trash-outline" color={colors.error} size={22} />
          </View>
          <Text style={styles.deleteModalTitle}>Ürünü silmek istiyor musun?</Text>
          <Text style={styles.deleteModalMessage}>
            {product ? `${product.ad} ürünü Firebase’den kalıcı olarak silinecek.` : ''}
          </Text>
          {error ? (
            <Text accessibilityRole="alert" style={styles.editModalError}>
              {error}
            </Text>
          ) : null}
          <View style={styles.editModalActions}>
            <EditModalButton
              label="Vazgeç"
              icon="close-outline"
              disabled={deleting}
              onPress={onCancel}
            />
            <EditModalButton
              label="Sil"
              icon="trash-outline"
              danger
              disabled={deleting}
              loading={deleting}
              onPress={onConfirm}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function ProductCard({
  product,
  deleting,
  actionsDisabled,
  onEdit,
  onDelete,
}: {
  product: Product;
  deleting: boolean;
  actionsDisabled: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const toneName: StockTone =
    product.stok <= 0 ? 'empty' : product.stok <= product.minimumStok ? 'low' : 'available';
  const statusLabel =
    toneName === 'empty' ? 'Tükendi' : toneName === 'low' ? 'Az Stok' : 'Stokta';
  const tone = stockTones[toneName];

  return (
    <View style={styles.productCard}>
      <View style={styles.productTopRow}>
        <View style={styles.productIcon}>
          <AppIcon name="cube-outline" color={colors.blue} size={21} />
        </View>
        <Text numberOfLines={1} style={styles.productName}>
          {product.ad}
        </Text>
        <View style={[styles.statusBadge, { backgroundColor: tone.background }]}>
          <View style={[styles.statusDot, { backgroundColor: tone.dot }]} />
          <Text style={[styles.statusLabel, { color: tone.foreground }]}>{statusLabel}</Text>
        </View>
      </View>

      <View style={styles.detailsRow}>
        <View style={styles.detail}>
          <Text style={styles.detailLabel}>Stok</Text>
          <Text style={styles.detailValue}>
            {product.stok} {product.birim}
          </Text>
        </View>
        <View style={styles.detailDivider} />
        <View style={styles.detail}>
          <Text style={styles.detailLabel}>Fiyat</Text>
          <Text style={styles.detailValue}>{formatPrice(product.fiyat)}</Text>
        </View>
        <View style={styles.detailDivider} />
        <View style={styles.detail}>
          <Text style={styles.detailLabel}>KDV</Text>
          <Text style={styles.detailValue}>%{product.kdvOrani}</Text>
        </View>
      </View>

      <View style={styles.cardFooter}>
        <View style={styles.category}>
          <Text style={styles.categoryLabel}>Kategori</Text>
          <Text numberOfLines={1} style={styles.categoryValue}>
            {product.kategori}
          </Text>
        </View>
        <View style={styles.cardActions}>
          <IconAction
            label={`${product.ad} ürününü düzenle`}
            icon="create-outline"
            onPress={onEdit}
            disabled={actionsDisabled}
          />
          <IconAction
            label={`${product.ad} ürününü sil`}
            icon="trash-outline"
            onPress={onDelete}
            disabled={actionsDisabled}
            loading={deleting}
          />
        </View>
      </View>
    </View>
  );
}

function formatPrice(price: number) {
  return `${price.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ₺`;
}

function parseNumericInput(value: string) {
  return Number(value.trim().replace(',', '.'));
}

function IconAction({
  label,
  icon,
  onPress,
  disabled,
  loading = false,
}: {
  label: string;
  icon: IconName;
  onPress: () => void;
  disabled: boolean;
  loading?: boolean;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.iconAction, disabled && styles.iconActionDisabled]}>
      {loading ? (
        <ActivityIndicator color={colors.navy} size="small" />
      ) : (
        <AppIcon name={icon} color={colors.navy} size={18} />
      )}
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
  scrollView: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 138,
  },
  header: {
    marginBottom: 20,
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
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 5,
  },
  searchField: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    height: 54,
    paddingHorizontal: 15,
  },
  searchInput: {
    color: colors.text,
    flex: 1,
    fontSize: 14,
    height: '100%',
    marginLeft: 10,
    minWidth: 0,
    paddingVertical: 0,
  },
  listHeading: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
    marginTop: 24,
  },
  listTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '700',
  },
  countLabel: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  emptyState: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 26,
  },
  emptyTitle: {
    color: colors.navy,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptyText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
    textAlign: 'center',
  },
  errorMessage: {
    color: colors.error,
    backgroundColor: '#FFF0F0',
  },
  actionMessage: {
    borderRadius: 12,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  successMessage: {
    backgroundColor: '#EAF8F0',
    color: '#218454',
  },
  productList: {
    gap: 12,
  },
  productCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    elevation: 2,
    padding: 16,
    shadowColor: colors.navy,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
  },
  productTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  productIcon: {
    alignItems: 'center',
    backgroundColor: colors.bluePale,
    borderRadius: 13,
    height: 42,
    justifyContent: 'center',
    marginRight: 11,
    width: 42,
  },
  productName: {
    color: colors.navy,
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    marginRight: 8,
    minWidth: 0,
  },
  statusBadge: {
    alignItems: 'center',
    borderRadius: 20,
    flexDirection: 'row',
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  statusDot: {
    borderRadius: 4,
    height: 7,
    marginRight: 5,
    width: 7,
  },
  statusLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  detailsRow: {
    alignItems: 'center',
    backgroundColor: '#F7FAFD',
    borderRadius: 13,
    flexDirection: 'row',
    marginTop: 15,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  detail: {
    flex: 1,
  },
  detailLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 4,
  },
  detailValue: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  detailDivider: {
    backgroundColor: colors.border,
    height: 31,
    marginHorizontal: 12,
    width: 1,
  },
  cardFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 13,
  },
  category: {
    flex: 1,
  },
  categoryLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 3,
  },
  categoryValue: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  cardActions: {
    flexDirection: 'row',
    gap: 8,
    marginLeft: 12,
  },
  iconAction: {
    alignItems: 'center',
    backgroundColor: colors.bluePale,
    borderRadius: 11,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  iconActionDisabled: {
    opacity: 0.55,
  },
  editModalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(12, 27, 44, 0.58)',
    flex: 1,
    justifyContent: 'center',
  },
  editModalKeyboard: {
    flex: 1,
    width: '100%',
  },
  editModalViewport: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  editModalCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 22,
    borderWidth: 1,
    maxWidth: 480,
    overflow: 'hidden',
    width: '100%',
  },
  editModalContent: {
    paddingBottom: 17,
  },
  editModalHeader: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    paddingHorizontal: 17,
    paddingVertical: 14,
  },
  editModalIcon: {
    alignItems: 'center',
    backgroundColor: colors.bluePale,
    borderRadius: 12,
    height: 40,
    justifyContent: 'center',
    marginRight: 11,
    width: 40,
  },
  editModalHeading: {
    flex: 1,
    minWidth: 0,
  },
  editModalTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '700',
  },
  editModalSubtitle: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 3,
  },
  editModalClose: {
    alignItems: 'center',
    backgroundColor: '#F3F6F9',
    borderRadius: 11,
    height: 36,
    justifyContent: 'center',
    marginLeft: 8,
    width: 36,
  },
  editModalFields: {
    paddingHorizontal: 17,
    paddingTop: 17,
  },
  editModalField: {
    marginBottom: 13,
  },
  editModalLabel: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  editModalInput: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 13,
    borderWidth: 1,
    minHeight: 46,
    paddingHorizontal: 12,
  },
  editModalTextInput: {
    color: colors.text,
    fontSize: 13,
    minHeight: 44,
    paddingVertical: 8,
  },
  editModalDisabled: {
    opacity: 0.6,
  },
  editUnitOptions: {
    flexDirection: 'row',
    gap: 9,
  },
  editUnitOption: {
    alignItems: 'center',
    backgroundColor: '#F7FAFD',
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 43,
  },
  editUnitOptionSelected: {
    backgroundColor: colors.bluePale,
    borderColor: '#A8D8F7',
  },
  editUnitText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  editUnitTextSelected: {
    color: colors.blue,
  },
  editCategorySelect: {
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
  editCategoryValue: {
    color: colors.text,
    flex: 1,
    fontSize: 13,
    marginRight: 8,
  },
  editCategoryOptions: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 6,
    maxHeight: 180,
  },
  editCategoryOption: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 39,
    paddingHorizontal: 12,
  },
  editCategoryOptionSelected: {
    backgroundColor: colors.bluePale,
  },
  editCategoryOptionText: {
    color: colors.text,
    fontSize: 12,
  },
  editCategoryOptionTextSelected: {
    color: colors.blue,
    fontWeight: '700',
  },
  editModalError: {
    backgroundColor: '#FFF0F0',
    borderRadius: 11,
    color: colors.error,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  editModalActions: {
    flexDirection: 'row',
    gap: 9,
    marginBottom: 17,
    marginTop: 3,
  },
  editModalButton: {
    alignItems: 'center',
    borderRadius: 13,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 10,
  },
  editModalPrimary: {
    backgroundColor: colors.blue,
  },
  editModalDanger: {
    backgroundColor: colors.error,
  },
  editModalSecondary: {
    backgroundColor: colors.bluePale,
    borderColor: '#CDE5F8',
    borderWidth: 1,
  },
  editModalButtonText: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '700',
  },
  editModalPrimaryText: {
    color: colors.surface,
  },
  deleteModalCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 22,
    borderWidth: 1,
    maxWidth: 420,
    padding: 20,
    width: '100%',
  },
  deleteModalIcon: {
    alignItems: 'center',
    backgroundColor: '#FFF0F0',
    borderRadius: 15,
    height: 48,
    justifyContent: 'center',
    marginBottom: 13,
    width: 48,
  },
  deleteModalTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  deleteModalMessage: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
    textAlign: 'center',
  },
});
