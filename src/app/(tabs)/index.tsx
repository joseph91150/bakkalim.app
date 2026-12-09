import { Ionicons } from '@react-native-vector-icons/ionicons';
import { router, useFocusEffect } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { useCallback, useEffect, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ColorValue,
} from 'react-native';

import { storeColors } from '@/constants/store-theme';
import { auth } from '@/firebase/firebase';
import { getProductErrorMessage, urunleriGetir, type Product } from '@/services/productService';
import { fisleriGetir, type SalesReceipt } from '@/services/salesService';

const colors = {
  background: storeColors.background,
  surface: storeColors.surface,
  orange: storeColors.orange,
  orangeDark: storeColors.orangeDark,
  orangePale: storeColors.orangePale,
  yellow: '#D99A00',
  yellowPale: '#FFF5D9',
  text: '#302923',
  muted: storeColors.muted,
  border: storeColors.border,
  error: '#B84C4C',
};

type IconName = ComponentProps<typeof Ionicons>['name'];
type MetricTone = 'orange' | 'yellow';

export default function HomeTab() {
  const [uid, setUid] = useState<string | null>();
  const [userProducts, setUserProducts] = useState<{ uid: string; products: Product[] } | null>(
    null
  );
  const [loadError, setLoadError] = useState<{ uid: string; message: string } | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [userReceipts, setUserReceipts] = useState<{
    uid: string;
    receipts: SalesReceipt[];
  } | null>(null);
  const [receiptLoadError, setReceiptLoadError] = useState<{
    uid: string;
    message: string;
  } | null>(null);
  const [isReceiptsModalVisible, setIsReceiptsModalVisible] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<SalesReceipt | null>(null);

  useEffect(
    () =>
      onAuthStateChanged(
        auth,
        (user) => {
          setUid(user?.uid ?? null);
          setAuthError(null);
          setIsReceiptsModalVisible(false);
          setSelectedReceipt(null);
        },
        (error) => {
          setUid(null);
          setAuthError(getProductErrorMessage(error));
          setIsReceiptsModalVisible(false);
          setSelectedReceipt(null);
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
        .then((products) => {
          if (isCurrent && auth.currentUser?.uid === uid) {
            setUserProducts({ uid, products });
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

  useFocusEffect(
    useCallback(() => {
      if (!uid) {
        return;
      }

      let isCurrent = true;

      fisleriGetir()
        .then((loadedReceipts) => {
          if (isCurrent && auth.currentUser?.uid === uid) {
            setUserReceipts({ uid, receipts: loadedReceipts });
            setReceiptLoadError(null);
          }
        })
        .catch((error: unknown) => {
          if (isCurrent && auth.currentUser?.uid === uid) {
            setReceiptLoadError({ uid, message: getProductErrorMessage(error) });
          }
        });

      return () => {
        isCurrent = false;
      };
    }, [uid])
  );

  const products = uid && userProducts?.uid === uid ? userProducts.products : [];
  const receipts = uid && userReceipts?.uid === uid ? userReceipts.receipts : [];
  const lowStockProducts = products.filter((product) => product.stok <= product.minimumStok);
  const isLoading =
    uid === undefined ||
    (Boolean(uid) && userProducts?.uid !== uid && loadError?.uid !== uid);
  const currentError = authError ?? (uid ? (loadError?.uid === uid ? loadError.message : null) : null);
  const isReceiptsLoading =
    uid === undefined ||
    (Boolean(uid) && userReceipts?.uid !== uid && receiptLoadError?.uid !== uid);
  const currentReceiptError =
    authError ?? (uid ? (receiptLoadError?.uid === uid ? receiptLoadError.message : null) : null);
  const metrics = [
    {
      label: 'Toplam Ürün',
      value: isLoading ? '…' : String(products.length),
      detail: 'ürün',
      icon: 'cube-outline' as const,
      tone: 'orange' as const,
    },
    {
      label: 'Toplam Stok',
      value: isLoading
        ? '…'
        : String(products.reduce((total, product) => total + product.stok, 0)),
      detail: 'adet',
      icon: 'layers-outline' as const,
      tone: 'yellow' as const,
    },
    {
      label: 'Düşük Stoklu Ürünler',
      value: isLoading ? '…' : String(lowStockProducts.length),
      detail: 'ürün',
      icon: 'warning-outline' as const,
      tone: 'yellow' as const,
    },
    {
      label: 'Toplam Stok Değeri',
      value: isLoading
        ? '…'
        : formatPrice(
            products.reduce((total, product) => total + product.stok * product.fiyat, 0)
          ),
      detail: 'tahmini değer',
      icon: 'wallet-outline' as const,
      tone: 'orange' as const,
    },
  ];
  const recentProducts = products.slice(0, 3);

  return (
    <>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>GÜNLÜK ÖZET</Text>
          <Text style={styles.title}>Mağaza Özeti</Text>
          <Text style={styles.subtitle}>Bakkalının güncel durumuna göz at.</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hesap ekranını aç"
          onPress={() => router.navigate('/hesap')}
          style={styles.headerLogoButton}>
          <Image
            accessibilityLabel="Bakkalım logosu"
            resizeMode="contain"
            source={require('../../../assets/logo/logo-transparent.png')}
            style={styles.headerLogo}
          />
        </Pressable>
      </View>

      {currentError ? (
        <Text accessibilityRole="alert" style={styles.loadError}>
          {currentError}
        </Text>
      ) : null}

      <View style={styles.metricsGrid}>
        <View style={styles.metricRow}>
          {metrics.slice(0, 2).map((metric) => (
            <MetricCard key={metric.label} {...metric} />
          ))}
        </View>
        <View style={styles.metricRow}>
          {metrics.slice(2).map((metric) => (
            <MetricCard key={metric.label} {...metric} />
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Satışlar</Text>
          <AppIcon name="receipt-outline" color={colors.orangeDark} size={19} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fişleri görüntüle"
          onPress={() => {
            setSelectedReceipt(null);
            setIsReceiptsModalVisible(true);
          }}
          style={styles.receiptsCard}>
          <View style={styles.receiptCardIcon}>
            <AppIcon name="receipt-outline" color={colors.orangeDark} size={22} />
          </View>
          <View style={styles.receiptCardInfo}>
            <Text style={styles.receiptCardTitle}>Fişler</Text>
            <Text style={styles.receiptCardSubtitle}>
              {uid === null
                ? 'Fişlerini görmek için giriş yap.'
                : isReceiptsLoading
                  ? 'Fişler yükleniyor...'
                  : 'Satış geçmişini ve fiş detaylarını görüntüle.'}
            </Text>
          </View>
          <Text style={styles.receiptCount}>
            {isReceiptsLoading ? '…' : String(receipts.length)}
          </Text>
          <AppIcon name="chevron-forward" color={colors.muted} size={18} />
        </Pressable>
      </View>

      <DashboardSection title="Son Eklenen Ürünler" icon="time-outline">
        {isLoading ? (
          <DashboardMessage message="Ürünler yükleniyor..." loading />
        ) : uid === null ? (
          <DashboardMessage message="Kendi ürünlerini görmek için giriş yap." />
        ) : recentProducts.length === 0 ? (
          <DashboardMessage message="Henüz ürün eklenmedi." />
        ) : (
          recentProducts.map((product, index) => (
            <RecentProduct
              key={product.id}
              product={product}
              isLast={index === recentProducts.length - 1}
            />
          ))
        )}
      </DashboardSection>

      <DashboardSection title="Stoku Azalan Ürünler" icon="warning-outline">
        {isLoading ? (
          <DashboardMessage message="Ürünler yükleniyor..." loading />
        ) : uid === null ? (
          <DashboardMessage message="Stok durumunu görmek için giriş yap." />
        ) : lowStockProducts.length === 0 ? (
          <DashboardMessage message="Azalan stok bulunmuyor." />
        ) : (
          lowStockProducts.slice(0, 3).map((product, index) => (
            <LowStockProduct
              key={product.id}
              product={product}
              isLast={index === Math.min(lowStockProducts.length, 3) - 1}
            />
          ))
        )}
      </DashboardSection>
      </ScrollView>

      <Modal
        animationType="slide"
        onRequestClose={() => {
          setIsReceiptsModalVisible(false);
          setSelectedReceipt(null);
        }}
        transparent
        visible={isReceiptsModalVisible}>
        <View style={styles.receiptModalBackdrop}>
          <View style={styles.receiptModalCard}>
            <View style={styles.receiptModalHeader}>
              {selectedReceipt ? (
                <Pressable
                  accessibilityLabel="Fiş listesine dön"
                  accessibilityRole="button"
                  onPress={() => setSelectedReceipt(null)}
                  style={styles.receiptModalBack}>
                  <AppIcon name="arrow-back" color={colors.orangeDark} size={20} />
                </Pressable>
              ) : (
                <View style={styles.receiptModalHeaderIcon}>
                  <AppIcon name="receipt-outline" color={colors.orangeDark} size={20} />
                </View>
              )}
              <View style={styles.receiptModalHeading}>
                <Text style={styles.receiptModalTitle}>
                  {selectedReceipt ? 'Fiş Detayı' : 'Fişler'}
                </Text>
                <Text style={styles.receiptModalSubtitle}>
                  {selectedReceipt
                    ? formatReceiptDate(selectedReceipt.createdAt)
                    : 'Satış geçmişin'}
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Fiş penceresini kapat"
                accessibilityRole="button"
                onPress={() => {
                  setIsReceiptsModalVisible(false);
                  setSelectedReceipt(null);
                }}
                style={styles.receiptModalClose}>
                <AppIcon name="close" color={colors.muted} size={20} />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={styles.receiptModalContent}
              showsVerticalScrollIndicator={false}>
              {selectedReceipt ? (
                <ReceiptDetails receipt={selectedReceipt} />
              ) : uid === null ? (
                <DashboardMessage message="Fişlerini görüntülemek için giriş yap." />
              ) : isReceiptsLoading ? (
                <DashboardMessage message="Fişler yükleniyor..." loading />
              ) : currentReceiptError ? (
                <Text accessibilityRole="alert" style={styles.receiptError}>
                  {currentReceiptError}
                </Text>
              ) : receipts.length === 0 ? (
                <DashboardMessage message="Henüz satış fişi bulunmuyor." />
              ) : (
                receipts.map((receipt) => (
                  <ReceiptListRow
                    key={receipt.id}
                    receipt={receipt}
                    onPress={() => setSelectedReceipt(receipt)}
                  />
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

function MetricCard({
  label,
  value,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  icon: IconName;
  tone: MetricTone;
}) {
  const isOrange = tone === 'orange';

  return (
    <View style={styles.metricCard}>
      <View
        style={[
          styles.metricIcon,
          { backgroundColor: isOrange ? colors.orangePale : colors.yellowPale },
        ]}>
        <AppIcon
          name={icon}
          color={isOrange ? colors.orangeDark : colors.yellow}
          size={21}
        />
      </View>
      <Text style={styles.metricLabel}>{label}</Text>
      <View style={styles.metricValueRow}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={styles.metricValue}>
          {value}
        </Text>
        <Text numberOfLines={1} style={styles.metricDetail}>
          {detail}
        </Text>
      </View>
    </View>
  );
}

function DashboardSection({
  title,
  icon,
  children,
}: {
  title: string;
  icon: IconName;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <AppIcon name={icon} color={colors.orangeDark} size={19} />
      </View>
      <View style={styles.sectionCard}>{children}</View>
    </View>
  );
}

function DashboardMessage({ message, loading = false }: { message: string; loading?: boolean }) {
  return (
    <View style={styles.stateRow}>
      {loading ? <ActivityIndicator color={colors.orangeDark} size="small" /> : null}
      <Text style={styles.stateText}>{message}</Text>
    </View>
  );
}

function RecentProduct({
  product,
  isLast,
}: {
  product: Product;
  isLast: boolean;
}) {
  return (
    <View style={[styles.productRow, !isLast && styles.rowDivider]}>
      <View style={styles.productIcon}>
        <AppIcon name="cube-outline" color={colors.orangeDark} size={19} />
      </View>
      <View style={styles.productInfo}>
        <Text numberOfLines={1} style={styles.productName}>
          {product.ad}
        </Text>
        <Text numberOfLines={1} style={styles.productMeta}>
          {product.kategori} · {formatAddedAt(product.createdAt)}
        </Text>
      </View>
      <Text style={styles.productPrice}>{formatPrice(product.fiyat)}</Text>
    </View>
  );
}

function LowStockProduct({
  product,
  isLast,
}: {
  product: Product;
  isLast: boolean;
}) {
  return (
    <View style={[styles.productRow, !isLast && styles.rowDivider]}>
      <View style={[styles.productIcon, styles.lowStockIcon]}>
        <AppIcon name="alert-circle-outline" color={colors.orangeDark} size={19} />
      </View>
      <View style={styles.productInfo}>
        <Text numberOfLines={1} style={styles.productName}>
          {product.ad}
        </Text>
        <Text numberOfLines={1} style={styles.productMeta}>
          {product.kategori}
        </Text>
      </View>
      <View style={styles.remainingBadge}>
        <Text style={styles.remainingText}>
          {product.stok} {product.birim} kaldı
        </Text>
      </View>
    </View>
  );
}

function ReceiptListRow({
  receipt,
  onPress,
}: {
  receipt: SalesReceipt;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${formatReceiptDate(receipt.createdAt)} fiş detayı`}
      onPress={onPress}
      style={styles.receiptRow}>
      <View style={styles.receiptRowHeading}>
        <Text style={styles.receiptRowDate}>{formatReceiptDate(receipt.createdAt)}</Text>
        <AppIcon name="chevron-forward" color={colors.muted} size={17} />
      </View>
      <View style={styles.receiptRowMetrics}>
        <ReceiptListMetric label="Satış" value={formatPrice(receipt.genelToplam)} />
        <ReceiptListMetric label="KDV" value={formatPrice(receipt.toplamKdv)} />
        <ReceiptListMetric label="Kâr" value={formatPrice(receipt.toplamKar)} />
      </View>
    </Pressable>
  );
}

function ReceiptListMetric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.receiptListMetric}>
      <Text style={styles.receiptListMetricLabel}>{label}</Text>
      <Text numberOfLines={1} style={styles.receiptListMetricValue}>
        {value}
      </Text>
    </View>
  );
}

function ReceiptDetails({ receipt }: { receipt: SalesReceipt }) {
  return (
    <View>
      <View style={styles.receiptSummary}>
        <ReceiptAmountRow label="Ara toplam" value={formatPrice(receipt.araToplam)} />
        <ReceiptAmountRow label="Toplam KDV" value={formatPrice(receipt.toplamKdv)} />
        <ReceiptAmountRow label="Genel toplam" value={formatPrice(receipt.genelToplam)} strong />
        <ReceiptAmountRow label="Toplam kâr" value={formatPrice(receipt.toplamKar)} />
      </View>
      <Text style={styles.receiptProductsHeading}>Ürünler</Text>
      <View style={styles.receiptProductList}>
        {receipt.urunler.map((product, index) => (
          <View
            key={`${receipt.id}-${product.productId}-${index}`}
            style={styles.receiptProduct}>
            <Text style={styles.receiptProductName}>{product.ad}</Text>
            <Text style={styles.receiptProductMeta}>
              {product.miktar} {product.birim} × {formatPrice(product.satisFiyati)}
            </Text>
            <View style={styles.receiptProductAmounts}>
              <Text style={styles.receiptProductMeta}>
                KDV %{product.kdvOrani}: {formatPrice(product.kdvTutari)}
              </Text>
              <Text style={styles.receiptProductMeta}>
                Kâr: {formatPrice(product.kar)}
              </Text>
            </View>
            <View style={styles.receiptProductAmounts}>
              <Text style={styles.receiptProductMeta}>
                Ara toplam: {formatPrice(product.araToplam)}
              </Text>
              <Text style={styles.receiptProductTotal}>{formatPrice(product.toplam)}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function ReceiptAmountRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <View style={styles.receiptAmountRow}>
      <Text style={[styles.receiptAmountLabel, strong && styles.receiptAmountStrong]}>{label}</Text>
      <Text style={[styles.receiptAmountValue, strong && styles.receiptAmountStrong]}>{value}</Text>
    </View>
  );
}

function formatPrice(value: number) {
  return `₺${value.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatReceiptDate(timestamp: number) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) {
    return 'Tarih bilinmiyor';
  }
  return `${date.toLocaleDateString('tr-TR')} · ${date.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

function formatAddedAt(timestamp: number) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) {
    return 'Tarih bilinmiyor';
  }

  const now = new Date();
  const dateLabel =
    date.toDateString() === now.toDateString()
      ? 'Bugün'
      : date.toDateString() === new Date(now.getTime() - 86400000).toDateString()
        ? 'Dün'
        : date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
  const timeLabel = date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

  return `${dateLabel}, ${timeLabel}`;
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
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  headerLogoButton: {
    alignItems: 'center',
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  headerLogo: {
    height: 36,
    width: 36,
  },
  eyebrow: {
    color: colors.orangeDark,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 7,
  },
  title: {
    color: colors.text,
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
  loadError: {
    backgroundColor: '#FFF0F0',
    borderRadius: 12,
    color: colors.error,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 14,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  metricsGrid: {
    gap: 12,
  },
  metricRow: {
    flexDirection: 'row',
    gap: 12,
  },
  metricCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    flex: 1,
    minHeight: 142,
    padding: 14,
    shadowColor: '#4C3824',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 9,
    elevation: 1,
  },
  metricIcon: {
    alignItems: 'center',
    borderRadius: 12,
    height: 38,
    justifyContent: 'center',
    marginBottom: 10,
    width: 38,
  },
  metricLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
    minHeight: 30,
  },
  metricValueRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: 5,
    marginTop: 4,
  },
  metricValue: {
    color: colors.text,
    flexShrink: 1,
    fontSize: 21,
    fontWeight: '700',
  },
  metricDetail: {
    color: colors.muted,
    flexShrink: 1,
    fontSize: 11,
  },
  section: {
    marginTop: 24,
  },
  sectionHeading: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 11,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
  },
  sectionCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 19,
    borderWidth: 1,
    overflow: 'hidden',
    paddingHorizontal: 14,
    shadowColor: '#4C3824',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 9,
    elevation: 1,
  },
  receiptsCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 76,
    paddingHorizontal: 14,
    paddingVertical: 12,
    shadowColor: '#4C3824',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 9,
    elevation: 1,
  },
  receiptCardIcon: {
    alignItems: 'center',
    backgroundColor: colors.orangePale,
    borderRadius: 12,
    height: 42,
    justifyContent: 'center',
    marginRight: 11,
    width: 42,
  },
  receiptCardInfo: {
    flex: 1,
    minWidth: 0,
  },
  receiptCardTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  receiptCardSubtitle: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  receiptCount: {
    color: colors.orangeDark,
    fontSize: 15,
    fontWeight: '700',
    marginHorizontal: 10,
  },
  receiptModalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(27, 24, 21, 0.48)',
    flex: 1,
    justifyContent: 'center',
    padding: 18,
  },
  receiptModalCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 22,
    borderWidth: 1,
    maxHeight: '90%',
    maxWidth: 520,
    overflow: 'hidden',
    width: '100%',
  },
  receiptModalHeader: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  receiptModalHeaderIcon: {
    alignItems: 'center',
    backgroundColor: colors.orangePale,
    borderRadius: 11,
    height: 38,
    justifyContent: 'center',
    marginRight: 10,
    width: 38,
  },
  receiptModalBack: {
    alignItems: 'center',
    backgroundColor: colors.orangePale,
    borderRadius: 11,
    height: 38,
    justifyContent: 'center',
    marginRight: 10,
    width: 38,
  },
  receiptModalHeading: {
    flex: 1,
    minWidth: 0,
  },
  receiptModalTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  receiptModalSubtitle: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 3,
  },
  receiptModalClose: {
    alignItems: 'center',
    backgroundColor: '#F6F4F1',
    borderRadius: 11,
    height: 36,
    justifyContent: 'center',
    marginLeft: 8,
    width: 36,
  },
  receiptModalContent: {
    gap: 10,
    padding: 15,
    paddingBottom: 20,
  },
  receiptRow: {
    backgroundColor: '#FFFCF8',
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  receiptRowHeading: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 11,
  },
  receiptRowDate: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  receiptRowMetrics: {
    flexDirection: 'row',
    gap: 8,
  },
  receiptListMetric: {
    flex: 1,
    minWidth: 0,
  },
  receiptListMetricLabel: {
    color: colors.muted,
    fontSize: 10,
    marginBottom: 4,
  },
  receiptListMetricValue: {
    color: colors.orangeDark,
    fontSize: 11,
    fontWeight: '700',
  },
  receiptSummary: {
    backgroundColor: '#FFFCF8',
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
    padding: 13,
  },
  receiptAmountRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  receiptAmountLabel: {
    color: colors.muted,
    fontSize: 12,
  },
  receiptAmountValue: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
  },
  receiptAmountStrong: {
    color: colors.orangeDark,
    fontSize: 14,
    fontWeight: '700',
  },
  receiptProductsHeading: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 7,
  },
  receiptProductList: {
    gap: 9,
  },
  receiptProduct: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 13,
    borderWidth: 1,
    gap: 7,
    padding: 12,
  },
  receiptProductName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  receiptProductMeta: {
    color: colors.muted,
    fontSize: 11,
  },
  receiptProductAmounts: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  receiptProductTotal: {
    color: colors.orangeDark,
    fontSize: 12,
    fontWeight: '700',
  },
  receiptError: {
    backgroundColor: '#FFF0F0',
    borderRadius: 12,
    color: colors.error,
    fontSize: 12,
    lineHeight: 18,
    padding: 12,
  },
  stateRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 68,
    paddingVertical: 12,
  },
  stateText: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  productRow: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: 68,
    paddingVertical: 10,
  },
  rowDivider: {
    borderBottomColor: colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  productIcon: {
    alignItems: 'center',
    backgroundColor: colors.orangePale,
    borderRadius: 12,
    height: 38,
    justifyContent: 'center',
    marginRight: 11,
    width: 38,
  },
  lowStockIcon: {
    backgroundColor: colors.yellowPale,
  },
  productInfo: {
    flex: 1,
    minWidth: 0,
  },
  productName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  productMeta: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 4,
  },
  productPrice: {
    color: colors.orangeDark,
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 8,
  },
  remainingBadge: {
    backgroundColor: colors.yellowPale,
    borderRadius: 12,
    marginLeft: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  remainingText: {
    color: colors.orangeDark,
    fontSize: 10,
    fontWeight: '700',
  },
});
