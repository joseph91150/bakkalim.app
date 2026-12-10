import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { storeColors } from '@/constants/store-theme';

const sections = [
  {
    title: '1. Veri sorumlusu',
    body: 'Torunlar olarak, kişisel verilerinizin bu metinde açıklanan amaçlarla işlenmesinden veri sorumlusu sıfatıyla sorumluyuz. Sorularınız ve başvurularınız için: yusuftorun.911@gmail.com.',
  },
  {
    title: '2. İşlenen kişisel veriler',
    body: '• Hesap bilgileri: ad ve soyad, e-posta adresi ve hesapla ilişkilendirilen kullanıcı numarası. Parolanız Firebase Authentication tarafından doğrulanır; uygulama parolanızı açık metin olarak kendi veritabanında tutmaz.\n\n• Hesap ve erişim durumu: hesabın aktif veya erişimi kısıtlanmış olup olmadığı.\n\n• Mağaza kayıtları: hesabınızla ilişkilendirilen ürün, stok, fiyat, barkod ve satış/fiş bilgileri ile bu kayıtların tarih ve tutar bilgileri.\n\n• Bildirim bilgileri: bildirim özelliğini kullanmanız halinde cihaz/platform türü, push bildirim tokenı ve tokenın güncellenme zamanı. Token, bildirimlerin doğru cihaza iletilmesi için kullanılır.',
  },
  {
    title: '3. İşleme amaçları ve hukuki sebepler',
    body: 'Veriler; hesabınızı oluşturmak ve doğrulamak, mağaza ve stok işlemlerini sunmak, satış kayıtlarını göstermek, hesap erişimini yönetmek, güvenliği sağlamak, talep ve şikâyetleri yanıtlamak ve hukuki yükümlülükleri yerine getirmek için işlenir. İlgili faaliyete göre işleme; sözleşmenin kurulması veya ifası, hukuki yükümlülük, bir hakkın tesisi/kullanılması/korunması ya da temel haklarınıza zarar vermemek kaydıyla meşru menfaat hukuki sebeplerine dayanabilir. Bildirimler cihazınızın izin ayarlarına bağlıdır; gerekli olduğu durumlarda ayrıca izin veya açık rıza alınır.',
  },
  {
    title: '4. Verilerin aktarılması',
    body: 'Hizmetin çalışması için gerekli veriler, kimlik doğrulama ve veritabanı hizmetlerini sağlayan Google/Firebase ile push bildirim hizmeti sağlayıcıları (Expo ve/veya Google Firebase Cloud Messaging) tarafından işlenebilir. Yetkili çalışanlar ve hizmet sağlayıcılar veriye yalnızca görevleri için gerekli ölçüde erişmelidir. Sağlayıcıların altyapısı nedeniyle veriler yurt dışında işlenebilir veya saklanabilir; yayımdan önce kullanılan hizmet, ülke ve aktarım şartları doğrulanarak yürürlükteki mevzuata uygun şekilde açıklanmalıdır.',
  },
  {
    title: '5. Saklama ve silme yaklaşımı',
    body: 'Hesap ve mağaza kayıtları, hizmeti sunmak için gerekli olduğu süre boyunca saklanır. Hesaptan çıkış yaptığınızda uygulama kayıtlı push tokenını kaldırmayı dener. Bildirim iznini cihaz ayarlarından kapatmanız sunucudaki tokenı kendiliğinden silmeyebilir; tokenın kaldırılmasını yusuftorun.911@gmail.com üzerinden ayrıca talep edebilirsiniz. Hesabınızın ve hesabınızla ilişkili kayıtların silinmesini de bu adres üzerinden talep edebilirsiniz. Talep kimliğiniz doğrulandıktan sonra değerlendirilir; silinmesi gereken veriler silinir veya anonimleştirilir. Kanuni saklama yükümlülüğü bulunan veriler, yükümlülük süresince ve yalnızca gerekli kapsamda tutulabilir. Yedekleme yapılıyorsa yedeklerdeki kopyalar belirlenen yedekleme döngüsü sonunda silinir; bu süre yayımdan önce kullanılan hizmetler doğrulanarak açıklanmalıdır. Saklama süreleri ve yasal yükümlülükler netleştirilerek bu taslak yayımdan önce kesinleştirilmelidir.',
  },
  {
    title: '6. KVKK Madde 11 kapsamındaki haklarınız',
    body: 'KVKK’nın 11. maddesi uyarınca bize başvurarak:\n\n• Kişisel verilerinizin işlenip işlenmediğini öğrenebilir ve işlenmişse bilgi talep edebilir,\n• İşleme amacını ve verilerin amaca uygun kullanılıp kullanılmadığını öğrenebilir,\n• Verilerin aktarıldığı yurt içindeki veya yurt dışındaki kişileri öğrenebilir,\n• Eksik veya yanlış işlenen verilerin düzeltilmesini isteyebilir,\n• Kanuni şartlar çerçevesinde verilerin silinmesini veya yok edilmesini isteyebilir ve bu işlemlerin aktarılan kişilere bildirilmesini talep edebilir,\n• Münhasıran otomatik sistemlerle analiz sonucu aleyhinize bir sonucun ortaya çıkmasına itiraz edebilir,\n• Kanuna aykırı işleme nedeniyle zarara uğramanız hâlinde zararın giderilmesini talep edebilirsiniz.\n\nBaşvurularınızı yusuftorun.911@gmail.com üzerinden, kimliğinizi doğrulamaya yetecek bilgilerle iletebilirsiniz. Başvurular, yürürlükteki mevzuattaki usul ve süreler içinde yanıtlanır.',
  },
];

export default function KvkkNoticeScreen() {
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: Math.max(insets.top, 20), paddingBottom: Math.max(insets.bottom, 24) },
      ]}
      showsVerticalScrollIndicator={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Hesap ekranına dön"
        onPress={() =>
          router.canGoBack() ? router.back() : router.replace('/(tabs)/hesap')
        }
        style={styles.backButton}>
        <Text style={styles.backButtonText}>‹  Hesaba Dön</Text>
      </Pressable>

      <View style={styles.header}>
        <Text style={styles.eyebrow}>GİZLİLİK VE VERİLERİNİZ</Text>
        <Text accessibilityRole="header" style={styles.title}>
          KVKK Aydınlatma Metni
        </Text>
        <Text style={styles.intro}>
          Bu metin taslaktır. Veri akışları, saklama süreleri ve aktarım bilgileri doğrulanıp
          yayımdan önce hukuki incelemeden geçirilmelidir.
        </Text>
      </View>

      {sections.map((section) => (
        <View key={section.title} style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            {section.title}
          </Text>
          <Text style={styles.body}>{section.body}</Text>
        </View>
      ))}

      <Text style={styles.contact}>
        Veri başvuruları: yusuftorun.911@gmail.com
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: storeColors.background,
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
  },
  backButton: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    minHeight: 44,
    paddingRight: 12,
  },
  backButtonText: {
    color: storeColors.tabActive,
    fontSize: 14,
    fontWeight: '700',
  },
  header: {
    marginBottom: 20,
    marginTop: 8,
  },
  eyebrow: {
    color: storeColors.orangeDark,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    color: '#17324F',
    fontSize: 25,
    fontWeight: '800',
    lineHeight: 32,
    marginTop: 8,
  },
  intro: {
    color: '#64758A',
    fontSize: 13,
    lineHeight: 20,
    marginTop: 10,
  },
  section: {
    backgroundColor: storeColors.surface,
    borderColor: storeColors.border,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
    padding: 16,
  },
  sectionTitle: {
    color: '#17324F',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 21,
    marginBottom: 8,
  },
  body: {
    color: '#42566D',
    fontSize: 13,
    lineHeight: 21,
  },
  contact: {
    color: '#17324F',
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 20,
    marginBottom: 12,
    marginTop: 4,
  },
});
