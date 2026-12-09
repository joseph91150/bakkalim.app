import { Ionicons } from '@react-native-vector-icons/ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, useSyncExternalStore, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import {
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  PRODUCT_VAT_OPTIONS,
  getProductErrorMessage,
  getKdvSecimi,
  urunEkle,
  urunGetir,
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
  success: '#218454',
  error: '#C34848',
};

type IconName = ComponentProps<typeof Ionicons>['name'];
type ProductOperation = 'add' | 'update' | 'delete';

export default function AddProductTab() {
  const { productId: rawProductId } = useLocalSearchParams<{ productId?: string | string[] }>();
  const productId = Array.isArray(rawProductId) ? rawProductId[0] : rawProductId;
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [name, setName] = useState('');
  const [stock, setStock] = useState('');
  const [price, setPrice] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [vatOption, setVatOption] = useState<ProductVatOption>('%20');
  const [customVatRate, setCustomVatRate] = useState('');
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState<ProductUnit>('Adet');
  const [minimumStock, setMinimumStock] = useState('');
  const [isCategoryOpen, setIsCategoryOpen] = useState(false);
  const [isUnitOpen, setIsUnitOpen] = useState(false);
  const [isVatOpen, setIsVatOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [pendingAction, setPendingAction] = useState<ProductOperation | null>(null);
  const activeProduct = selectedProduct?.id === productId ? selectedProduct : null;
  const isLoadingProduct = Boolean(productId && !activeProduct);

  useEffect(() => {
    if (!productId) {
      return;
    }

    let isCurrent = true;

    urunGetir(productId)
      .then((product) => {
        if (!isCurrent) {
          return;
        }

        if (!product) {
          setFeedback({ type: 'error', message: 'Düzenlenecek ürün bulunamadı.' });
          return;
        }

        setSelectedProduct(product);
        setName(product.ad);
        setStock(String(product.stok));
        setPrice(String(product.fiyat).replace('.', ','));
        setPurchasePrice(String(product.alisFiyati).replace('.', ','));
        setVatOption(getKdvSecimi(product.kdvOrani));
        setCustomVatRate(String(product.kdvOrani).replace('.', ','));
        setCategory(
          PRODUCT_CATEGORIES.some((option) => option === product.kategori) ? product.kategori : ''
        );
        setUnit(product.birim);
        setMinimumStock(String(product.minimumStok));
        setFeedback(null);
      })
      .catch((error: unknown) => {
        if (isCurrent) {
          setFeedback({ type: 'error', message: getProductErrorMessage(error) });
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [productId]);

  const clearForm = () => {
    setSelectedProduct(null);
    setName('');
    setStock('');
    setPrice('');
    setPurchasePrice('');
    setVatOption('%20');
    setCustomVatRate('');
    setCategory('');
    setUnit('Adet');
    setMinimumStock('');
    setIsCategoryOpen(false);
    setIsUnitOpen(false);
    setIsVatOpen(false);
    router.setParams({ productId: undefined });
  };

  const handleAction = async (operation: ProductOperation) => {
    setFeedback(null);

    if (operation !== 'add' && !activeProduct) {
      setFeedback({ type: 'error', message: 'Önce ürünler listesinden bir ürün seç.' });
      return;
    }

    const validation =
      operation === 'delete'
        ? null
        : validateProductInput({
            name,
            stock,
            price,
            purchasePrice,
            vatOption,
            customVatRate,
            category,
            unit,
            minimumStock,
          });

    if (validation && !validation.product) {
      setFeedback({ type: 'error', message: validation.error });
      return;
    }

    setPendingAction(operation);

    try {
      if (operation === 'add' && validation?.product) {
        await urunEkle(validation.product);
      } else if (operation === 'update' && activeProduct && validation?.product) {
        await urunGuncelle(activeProduct.id, validation.product);
      } else if (operation === 'delete' && activeProduct) {
        await urunSil(activeProduct.id);
      } else {
        throw new Error('Ürün işlemi tamamlanamadı.');
      }

      clearForm();
      setFeedback({
        type: 'success',
        message:
          operation === 'add'
            ? 'Ürün başarıyla eklendi.'
            : operation === 'update'
              ? 'Ürün başarıyla güncellendi.'
              : 'Ürün başarıyla silindi.',
      });
    } catch (error) {
      setFeedback({ type: 'error', message: getProductErrorMessage(error) });
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.keyboardAvoiding}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>ENVANTER YÖNETİMİ</Text>
        <Text style={styles.title}>Ürün Ekle</Text>
        <Text style={styles.subtitle}>Ürün bilgilerini girerek stok takibini kolaylaştır.</Text>
      </View>

      <View style={styles.formCard}>
        <Text style={styles.cardTitle}>Ürün Bilgileri</Text>
        {activeProduct ? (
          <Text style={styles.selectedProduct}>Seçili ürün: {activeProduct.ad}</Text>
        ) : isLoadingProduct && feedback?.type !== 'error' ? (
          <Text style={styles.selectedProduct}>Ürün bilgileri yükleniyor...</Text>
        ) : null}

        <FormField
          label="Ürün Adı"
          placeholder="Örn. Süt"
          icon="pricetag-outline"
          value={name}
          onChangeText={setName}
          editable={pendingAction === null && !isLoadingProduct}
          autoCapitalize="words"
        />
        <FormField
          label="Stok Miktarı"
          placeholder="Miktar girin"
          icon="cube-outline"
          value={stock}
          onChangeText={setStock}
          editable={pendingAction === null && !isLoadingProduct}
          keyboardType="decimal-pad"
        />
        <SelectField
          label="Birim"
          placeholder="Birim seçin"
          icon="scale-outline"
          value={unit}
          options={PRODUCT_UNITS}
          open={isUnitOpen}
          disabled={pendingAction !== null || isLoadingProduct}
          onToggle={() => {
            setIsUnitOpen((open) => !open);
            setIsCategoryOpen(false);
            setIsVatOpen(false);
          }}
          onSelect={(value) => {
            setUnit(value === 'Kg' ? 'Kg' : 'Adet');
            setIsUnitOpen(false);
          }}
        />
        <FormField
          label="Alış Fiyatı"
          placeholder="0,00"
          icon="cart-outline"
          value={purchasePrice}
          onChangeText={setPurchasePrice}
          editable={pendingAction === null && !isLoadingProduct}
          keyboardType="decimal-pad"
        />
        <FormField
          label="Fiyat"
          placeholder="0,00"
          icon="cash-outline"
          value={price}
          onChangeText={setPrice}
          editable={pendingAction === null && !isLoadingProduct}
          keyboardType="decimal-pad"
        />
        <SelectField
          label="Kategori"
          placeholder="Kategori seçin"
          icon="grid-outline"
          value={category}
          options={PRODUCT_CATEGORIES}
          open={isCategoryOpen}
          disabled={pendingAction !== null || isLoadingProduct}
          onToggle={() => {
            setIsCategoryOpen((open) => !open);
            setIsUnitOpen(false);
            setIsVatOpen(false);
          }}
          onSelect={(value) => {
            setCategory(value);
            setIsCategoryOpen(false);
          }}
        />
        <SelectField
          label="KDV Oranı"
          placeholder="KDV oranı seçin"
          icon="pricetag-outline"
          value={vatOption}
          options={PRODUCT_VAT_OPTIONS}
          open={isVatOpen}
          disabled={pendingAction !== null || isLoadingProduct}
          onToggle={() => {
            setIsVatOpen((open) => !open);
            setIsCategoryOpen(false);
            setIsUnitOpen(false);
          }}
          onSelect={(value) => {
            const option = PRODUCT_VAT_OPTIONS.find((candidate) => candidate === value);
            if (option) {
              setVatOption(option);
              if (option === 'Diğer') {
                setCustomVatRate('');
              }
            }
            setIsVatOpen(false);
          }}
        />
        {vatOption === 'Diğer' ? (
          <FormField
            label="KDV Oranı (%)"
            placeholder="Örn. 8,5"
            icon="calculator-outline"
            value={customVatRate}
            onChangeText={setCustomVatRate}
            editable={pendingAction === null && !isLoadingProduct}
            keyboardType="decimal-pad"
          />
        ) : null}
        <FormField
          label="Minimum Stok Seviyesi"
          placeholder="Minimum miktar"
          icon="alert-circle-outline"
          value={minimumStock}
          onChangeText={setMinimumStock}
          editable={pendingAction === null && !isLoadingProduct}
          keyboardType="decimal-pad"
        />
      </View>

      <View style={styles.actions}>
        <ActionButton
          label="Ekle"
          icon="add-outline"
          variant="primary"
          loading={pendingAction === 'add'}
          disabled={pendingAction !== null || isLoadingProduct}
          onPress={() => handleAction('add')}
        />
        <ActionButton
          label="Düzenle"
          icon="create-outline"
          variant="secondary"
          loading={pendingAction === 'update'}
          disabled={pendingAction !== null || isLoadingProduct || !activeProduct}
          onPress={() => handleAction('update')}
        />
        <ActionButton
          label="Sil"
          icon="trash-outline"
          variant="tertiary"
          loading={pendingAction === 'delete'}
          disabled={pendingAction !== null || isLoadingProduct || !activeProduct}
          onPress={() => handleAction('delete')}
        />
      </View>

      {feedback ? (
        <View
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
          style={[
            styles.feedback,
            feedback.type === 'success' ? styles.feedbackSuccess : styles.feedbackError,
          ]}>
          <Text
            style={[
              styles.feedbackText,
              feedback.type === 'success' ? styles.feedbackSuccessText : styles.feedbackErrorText,
            ]}>
            {feedback.message}
          </Text>
        </View>
      ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function validateProductInput(values: {
  name: string;
  stock: string;
  price: string;
  purchasePrice: string;
  vatOption: ProductVatOption;
  customVatRate: string;
  category: string;
  unit: ProductUnit;
  minimumStock: string;
}): { product: ProductInput; error: null } | { product: null; error: string } {
  const name = values.name.trim();
  const category = values.category.trim();

  if (
    !name ||
    !values.stock.trim() ||
    !values.price.trim() ||
    !values.purchasePrice.trim() ||
    !category ||
    !values.minimumStock.trim() ||
    (values.vatOption === 'Diğer' && !values.customVatRate.trim())
  ) {
    return { product: null, error: 'Lütfen tüm ürün alanlarını doldur.' };
  }

  if (!PRODUCT_CATEGORIES.some((option) => option === category)) {
    return { product: null, error: 'Lütfen listeden geçerli bir kategori seç.' };
  }

  if (!PRODUCT_UNITS.includes(values.unit)) {
    return { product: null, error: 'Lütfen geçerli bir stok birimi seç.' };
  }

  const stock = parseNumericInput(values.stock);
  const price = parseNumericInput(values.price);
  const purchasePrice = parseNumericInput(values.purchasePrice);
  const minimumStock = parseNumericInput(values.minimumStock);
  const kdvOrani =
    values.vatOption === 'Diğer'
      ? parseNumericInput(values.customVatRate)
      : Number(values.vatOption.slice(1));

  if (!Number.isFinite(stock) || stock < 0 || (values.unit === 'Adet' && !Number.isInteger(stock))) {
    return {
      product: null,
      error:
        values.unit === 'Adet'
          ? 'Adet birimli stok sıfır veya daha büyük bir tam sayı olmalı.'
          : 'Stok miktarı sıfır veya daha büyük geçerli bir sayı olmalı.',
    };
  }

  if (!Number.isFinite(price) || price <= 0) {
    return { product: null, error: 'Fiyat sıfırdan büyük geçerli bir sayı olmalı.' };
  }

  if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
    return { product: null, error: 'Alış fiyatı sıfır veya daha büyük geçerli bir sayı olmalı.' };
  }

  if (
    !Number.isFinite(minimumStock) ||
    minimumStock < 0 ||
    (values.unit === 'Adet' && !Number.isInteger(minimumStock))
  ) {
    return {
      product: null,
      error:
        values.unit === 'Adet'
          ? 'Minimum stok sıfır veya daha büyük bir tam sayı olmalı.'
          : 'Minimum stok sıfır veya daha büyük geçerli bir sayı olmalı.',
    };
  }

  if (!Number.isFinite(kdvOrani) || kdvOrani < 0 || kdvOrani > 100) {
    return { product: null, error: 'KDV oranı 0 ile 100 arasında geçerli bir sayı olmalı.' };
  }

  return {
    product: {
      ad: name,
      stok: stock,
      fiyat: price,
      alisFiyati: purchasePrice,
      kdvOrani,
      kategori: category,
      birim: values.unit,
      minimumStok: minimumStock,
    },
    error: null,
  };
}

function parseNumericInput(value: string) {
  return Number(value.trim().replace(',', '.'));
}

function FormField({
  label,
  placeholder,
  icon,
  value,
  onChangeText,
  editable,
  keyboardType,
  autoCapitalize,
}: {
  label: string;
  placeholder: string;
  icon: IconName;
  value: string;
  onChangeText: (value: string) => void;
  editable: boolean;
  keyboardType?: TextInputProps['keyboardType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
}) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.inputShell}>
        <AppIcon name={icon} color={colors.blue} size={20} />
        <TextInput
          accessibilityLabel={label}
          autoCorrect={false}
          autoCapitalize={autoCapitalize}
          editable={editable}
          keyboardType={keyboardType}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          style={styles.input}
          value={value}
        />
      </View>
    </View>
  );
}

function SelectField({
  label,
  placeholder,
  icon,
  value,
  options,
  open,
  disabled,
  onToggle,
  onSelect,
}: {
  label: string;
  placeholder: string;
  icon: IconName;
  value: string;
  options: readonly string[];
  open: boolean;
  disabled: boolean;
  onToggle: () => void;
  onSelect: (value: string) => void;
}) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable
        accessibilityLabel={`${label}: ${value || placeholder}`}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onToggle}
        style={[styles.inputShell, disabled && styles.disabled]}>
        <AppIcon name={icon} color={colors.blue} size={20} />
        <Text style={[styles.selectValue, !value && styles.selectPlaceholder]} numberOfLines={1}>
          {value || placeholder}
        </Text>
        <AppIcon
          name={open ? 'chevron-up' : 'chevron-down'}
          color={colors.muted}
          size={18}
        />
      </Pressable>
      {open ? (
        <View style={styles.dropdownOptions}>
          {options.map((option, index) => (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityState={{ selected: value === option }}
              onPress={() => onSelect(option)}
              style={[
                styles.dropdownOption,
                index < options.length - 1 && styles.dropdownOptionDivider,
                value === option && styles.selectedOption,
              ]}>
              <Text
                style={[
                  styles.dropdownOptionText,
                  value === option && styles.selectedOptionText,
                ]}>
                {option}
              </Text>
              {value === option ? <AppIcon name="checkmark" color={colors.blue} size={18} /> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function ActionButton({
  label,
  icon,
  variant,
  loading,
  disabled,
  onPress,
}: {
  label: string;
  icon: IconName;
  variant: 'primary' | 'secondary' | 'tertiary';
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.actionButton, styles[variant], disabled && styles.disabled]}>
      {loading ? (
        <ActivityIndicator
          color={variant === 'primary' ? colors.surface : colors.navy}
          size="small"
        />
      ) : (
        <AppIcon
          name={icon}
          color={variant === 'primary' ? colors.surface : colors.navy}
          size={18}
        />
      )}
      <Text style={[styles.actionLabel, variant === 'primary' && styles.primaryActionLabel]}>
        {loading ? 'İşleniyor' : label}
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
  keyboardAvoiding: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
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
  formCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 22,
    borderWidth: 1,
    elevation: 2,
    padding: 18,
    shadowColor: colors.navy,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
  },
  cardTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 18,
  },
  selectedProduct: {
    color: colors.blue,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 14,
    marginTop: -8,
  },
  fieldGroup: {
    marginBottom: 15,
  },
  fieldLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 7,
  },
  inputShell: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    height: 54,
    paddingHorizontal: 14,
  },
  input: {
    color: colors.text,
    flex: 1,
    fontSize: 14,
    height: '100%',
    marginLeft: 10,
    minWidth: 0,
    paddingVertical: 0,
  },
  selectValue: {
    color: colors.text,
    flex: 1,
    fontSize: 14,
    marginLeft: 10,
    minWidth: 0,
  },
  selectPlaceholder: {
    color: colors.placeholder,
  },
  dropdownOptions: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 7,
    overflow: 'hidden',
  },
  dropdownOption: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: 14,
  },
  dropdownOptionDivider: {
    borderBottomColor: colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  selectedOption: {
    backgroundColor: colors.bluePale,
  },
  dropdownOptionText: {
    color: colors.text,
    fontSize: 13,
  },
  selectedOptionText: {
    color: colors.blue,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 18,
  },
  feedback: {
    borderRadius: 12,
    marginTop: 13,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  feedbackSuccess: {
    backgroundColor: '#EAF8F0',
  },
  feedbackError: {
    backgroundColor: '#FFF0F0',
  },
  feedbackText: {
    fontSize: 12,
    lineHeight: 18,
  },
  feedbackSuccessText: {
    color: colors.success,
  },
  feedbackErrorText: {
    color: colors.error,
  },
  actionButton: {
    alignItems: 'center',
    borderRadius: 15,
    flex: 1,
    flexDirection: 'row',
    height: 52,
    justifyContent: 'center',
    paddingHorizontal: 7,
  },
  primary: {
    backgroundColor: colors.blue,
  },
  secondary: {
    backgroundColor: colors.bluePale,
    borderColor: '#CDE5F8',
    borderWidth: 1,
  },
  tertiary: {
    backgroundColor: '#F1F5F9',
    borderColor: colors.border,
    borderWidth: 1,
  },
  disabled: {
    opacity: 0.55,
  },
  actionLabel: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 5,
  },
  primaryActionLabel: {
    color: colors.surface,
  },
});
