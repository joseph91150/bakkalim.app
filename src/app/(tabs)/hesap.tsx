import { Ionicons } from '@react-native-vector-icons/ionicons';
import { router } from 'expo-router';
import { FirebaseError } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { ref, set } from 'firebase/database';
import { useEffect, useState, useSyncExternalStore, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Image,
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
import { auth, database } from '@/firebase/firebase';

const colors = {
  background: '#F3F7FC',
  surface: '#FFFFFF',
  navy: '#17324F',
  blue: storeColors.tabActive,
  bluePale: '#EAF5FE',
  text: '#223247',
  muted: '#77879A',
  border: '#DCE6F0',
  input: '#F7FAFD',
  success: '#218454',
  error: '#C34848',
};

type IconName = ComponentProps<typeof Ionicons>['name'];
type AccountMode = 'login' | 'register';
type Feedback = { type: 'success' | 'error'; message: string };

export default function AccountTab() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [mode, setMode] = useState<AccountMode>('login');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const isRegistering = mode === 'register';

  useEffect(
    () =>
      onAuthStateChanged(
        auth,
        (user) => {
          setCurrentUser(user);
          if (!user) {
            setPassword('');
            setConfirmPassword('');
          }
          setFeedback(null);
          setIsAuthReady(true);
        },
        (error) => {
          setFeedback({ type: 'error', message: getFirebaseErrorMessage(error) });
          setIsAuthReady(true);
        }
      ),
    []
  );

  const changeMode = (nextMode: AccountMode) => {
    setMode(nextMode);
    setPasswordVisible(false);
    setFeedback(null);
  };

  const handleSubmit = async () => {
    const trimmedEmail = email.trim();
    const trimmedFullName = fullName.trim();

    setFeedback(null);

    if (
      !trimmedEmail ||
      !password ||
      (isRegistering && (!trimmedFullName || !confirmPassword))
    ) {
      setFeedback({ type: 'error', message: 'Lütfen gerekli tüm alanları doldur.' });
      return;
    }

    if (isRegistering && password !== confirmPassword) {
      setFeedback({ type: 'error', message: 'Şifreler birbiriyle eşleşmiyor.' });
      return;
    }

    setIsLoading(true);
    let accountCreated = false;

    try {
      if (isRegistering) {
        const credential = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        accountCreated = true;

        await updateProfile(credential.user, { displayName: trimmedFullName });
        setCurrentUser(credential.user);
        await set(ref(database, `users/${credential.user.uid}`), {
          uid: credential.user.uid,
          adSoyad: trimmedFullName,
          email: credential.user.email ?? trimmedEmail,
        });

        setFeedback({ type: 'success', message: 'Hesabın başarıyla oluşturuldu.' });
      } else {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
        setFeedback({ type: 'success', message: 'Giriş başarılı.' });
        router.replace('/');
      }

      setPassword('');
      setConfirmPassword('');
    } catch (error) {
      const errorMessage = getFirebaseErrorMessage(error);
      setFeedback({
        type: 'error',
        message: accountCreated
          ? `Hesabın oluşturuldu ancak profil bilgileri kaydedilemedi. ${errorMessage}`
          : errorMessage,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = async () => {
    setFeedback(null);
    setIsSigningOut(true);

    try {
      await signOut(auth);
      setFeedback({ type: 'success', message: 'Oturum başarıyla kapatıldı.' });
    } catch (error) {
      setFeedback({ type: 'error', message: getFirebaseErrorMessage(error) });
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <ScrollView
      style={styles.scrollView}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <Image
          accessibilityLabel="Bakkalım bakkal ve dükkan logosu"
          resizeMode="contain"
          source={require('../../../assets/logo/logo-transparent.png')}
          style={styles.brandLogo}
        />
        <Text style={styles.brand}>BakkalımApp</Text>
        {!isAuthReady ? (
          <Text style={styles.description}>Oturum bilgisi kontrol ediliyor...</Text>
        ) : currentUser ? (
          <>
            <Text style={styles.welcomeTitle}>
              Hoş geldin, {currentUser.displayName?.trim() || 'Kullanıcı'}
            </Text>
            <Text style={styles.description}>
              {currentUser.email ?? 'E-posta bilgisi bulunamadı.'}
            </Text>
          </>
        ) : (
          <Text style={styles.description}>
            Mağazanı kolayca yönetmek için giriş yap veya yeni bir hesap oluştur.
          </Text>
        )}
      </View>

      {!isAuthReady ? (
        <View style={[styles.card, styles.authLoadingCard]}>
          <ActivityIndicator color={colors.blue} />
          <Text style={styles.formSubtitle}>Oturum kontrol ediliyor...</Text>
        </View>
      ) : currentUser ? (
        <View style={styles.card}>
          <View style={styles.formHeading}>
            <Text style={styles.formTitle}>Hesap bilgileri</Text>
            <Text style={styles.formSubtitle}>Mağaza hesabın açık.</Text>
          </View>
          <FeedbackMessage feedback={feedback} />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: isSigningOut }}
            disabled={isSigningOut}
            onPress={handleSignOut}
            style={[styles.signOutButton, isSigningOut && styles.submitButtonDisabled]}>
            {isSigningOut ? (
              <ActivityIndicator color={colors.surface} size="small" />
            ) : (
              <AppIcon name="log-out-outline" color={colors.surface} size={19} />
            )}
            <Text style={styles.submitText}>
              {isSigningOut ? 'Çıkış yapılıyor...' : 'Çıkış Yap'}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.card}>
          <View style={styles.modeTabs}>
            <ModeTab
              label="Giriş Yap"
              selected={mode === 'login'}
              disabled={isLoading}
              onPress={() => changeMode('login')}
            />
            <ModeTab
              label="Kayıt Ol"
              selected={isRegistering}
              disabled={isLoading}
              onPress={() => changeMode('register')}
            />
          </View>

          <View style={styles.formHeading}>
            <Text style={styles.formTitle}>
              {isRegistering ? 'Hesap oluştur' : 'Tekrar hoş geldin'}
            </Text>
            <Text style={styles.formSubtitle}>
              {isRegistering
                ? 'Başlamak için bilgilerini aşağıya gir.'
                : 'Devam etmek için hesap bilgilerini gir.'}
            </Text>
          </View>

          <FeedbackMessage feedback={feedback} />

          {isRegistering ? (
            <InputField
              label="Ad Soyad"
              placeholder="Adınızı ve soyadınızı girin"
              icon="person-outline"
              value={fullName}
              onChangeText={setFullName}
              editable={!isLoading}
              autoComplete="name"
              autoCapitalize="words"
            />
          ) : null}
          <InputField
            label="E-posta"
            placeholder="ornek@mail.com"
            icon="mail-outline"
            value={email}
            onChangeText={setEmail}
            editable={!isLoading}
            autoComplete="email"
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <InputField
            label="Şifre"
            placeholder="Şifrenizi girin"
            icon="lock-closed-outline"
            value={password}
            onChangeText={setPassword}
            editable={!isLoading}
            autoComplete={isRegistering ? 'new-password' : 'current-password'}
            autoCapitalize="none"
            secureTextEntry={!passwordVisible}
            onTogglePassword={() => setPasswordVisible((visible) => !visible)}
            passwordVisible={passwordVisible}
          />
          {isRegistering ? (
            <InputField
              label="Şifre Tekrar"
              placeholder="Şifrenizi tekrar girin"
              icon="lock-closed-outline"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              editable={!isLoading}
              autoComplete="new-password"
              autoCapitalize="none"
              secureTextEntry={!passwordVisible}
              onTogglePassword={() => setPasswordVisible((visible) => !visible)}
              passwordVisible={passwordVisible}
            />
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: isLoading }}
            disabled={isLoading}
            onPress={handleSubmit}
            style={[styles.submitButton, isLoading && styles.submitButtonDisabled]}>
            {isLoading ? <ActivityIndicator color={colors.surface} size="small" /> : null}
            <Text style={styles.submitText}>
              {isLoading ? 'İşleniyor...' : isRegistering ? 'Hesap Oluştur' : 'Giriş Yap'}
            </Text>
            {!isLoading ? <AppIcon name="arrow-forward" color={colors.surface} size={18} /> : null}
          </Pressable>

          <View style={styles.footer}>
            <AppIcon name="shield-checkmark-outline" color={colors.blue} size={15} />
            <Text style={styles.footerText}>Giriş bilgilerin Firebase ile doğrulanır.</Text>
          </View>
        </View>
      )}
    </ScrollView>
  );
}

function FeedbackMessage({ feedback }: { feedback: Feedback | null }) {
  if (!feedback) {
    return null;
  }

  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={[
        styles.feedback,
        feedback.type === 'success' ? styles.feedbackSuccess : styles.feedbackError,
      ]}>
      <AppIcon
        name={feedback.type === 'success' ? 'checkmark-circle-outline' : 'alert-circle-outline'}
        color={feedback.type === 'success' ? colors.success : colors.error}
        size={18}
      />
      <Text
        style={[
          styles.feedbackText,
          feedback.type === 'success' ? styles.feedbackSuccessText : styles.feedbackErrorText,
        ]}>
        {feedback.message}
      </Text>
    </View>
  );
}

function getFirebaseErrorMessage(error: unknown) {
  if (!(error instanceof FirebaseError)) {
    return 'Beklenmeyen bir hata oluştu. Lütfen tekrar dene.';
  }

  switch (error.code) {
    case 'auth/email-already-in-use':
      return 'Bu e-posta adresiyle daha önce hesap oluşturulmuş.';
    case 'auth/invalid-email':
      return 'Geçerli bir e-posta adresi gir.';
    case 'auth/weak-password':
      return 'Şifren en az 6 karakter olmalı.';
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'E-posta veya şifre hatalı.';
    case 'auth/user-disabled':
      return 'Bu hesap devre dışı bırakılmış.';
    case 'auth/operation-not-allowed':
      return 'Firebase Console üzerinden e-posta/şifre girişini etkinleştir.';
    case 'auth/too-many-requests':
      return 'Çok fazla deneme yapıldı. Bir süre sonra tekrar dene.';
    case 'auth/network-request-failed':
    case 'database/network-error':
      return 'Bağlantı kurulamadı. İnternet bağlantını kontrol et.';
    case 'database/permission-denied':
    case 'PERMISSION_DENIED':
      return 'Hesap durumu doğrulanamadı. Uygulama erişimi kısıtlandı.';
    default:
      return 'İşlem tamamlanamadı. Lütfen tekrar dene.';
  }
}

function ModeTab({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.modeTab, selected && styles.modeTabSelected, disabled && styles.disabled]}>
      <Text style={[styles.modeTabText, selected && styles.modeTabTextSelected]}>{label}</Text>
    </Pressable>
  );
}

type InputFieldProps = Pick<
  TextInputProps,
  'autoCapitalize' | 'autoComplete' | 'keyboardType' | 'secureTextEntry'
> & {
  label: string;
  placeholder: string;
  icon: IconName;
  value: string;
  onChangeText: (value: string) => void;
  editable: boolean;
  onTogglePassword?: () => void;
  passwordVisible?: boolean;
};

function InputField({
  label,
  placeholder,
  icon,
  value,
  onChangeText,
  editable,
  onTogglePassword,
  passwordVisible = false,
  ...inputProps
}: InputFieldProps) {
  const isPassword = Boolean(onTogglePassword);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputWrap}>
        <AppIcon name={icon} color={colors.muted} size={18} />
        <TextInput
          {...inputProps}
          accessibilityLabel={label}
          autoCorrect={false}
          editable={editable}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          selectionColor={colors.blue}
          style={styles.input}
          value={value}
          underlineColorAndroid="transparent"
        />
        {isPassword ? (
          <Pressable
            accessibilityLabel={passwordVisible ? 'Şifreyi gizle' : 'Şifreyi göster'}
            accessibilityRole="button"
            onPress={onTogglePassword}
            hitSlop={8}
            style={styles.visibilityButton}>
            <AppIcon
              name={passwordVisible ? 'eye-off-outline' : 'eye-outline'}
              color={colors.muted}
              size={19}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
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
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: 132,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  brandLogo: {
    width: 120,
    height: 120,
    marginBottom: 7,
  },
  brand: {
    color: colors.navy,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  welcomeTitle: {
    color: colors.navy,
    fontSize: 20,
    fontWeight: '700',
    marginTop: 10,
    textAlign: 'center',
  },
  description: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 7,
    maxWidth: 300,
    textAlign: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 24,
    borderWidth: 1,
    elevation: 3,
    padding: 20,
    shadowColor: colors.navy,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
  },
  authLoadingCard: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 28,
  },
  signOutButton: {
    alignItems: 'center',
    backgroundColor: colors.blue,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 9,
    justifyContent: 'center',
    marginTop: 6,
    minHeight: 52,
  },
  modeTabs: {
    backgroundColor: colors.input,
    borderRadius: 14,
    flexDirection: 'row',
    padding: 4,
  },
  modeTab: {
    alignItems: 'center',
    borderRadius: 11,
    flex: 1,
    justifyContent: 'center',
    minHeight: 42,
  },
  modeTabSelected: {
    backgroundColor: colors.surface,
    elevation: 1,
    shadowColor: colors.navy,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  disabled: {
    opacity: 0.6,
  },
  modeTabText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  modeTabTextSelected: {
    color: colors.blue,
    fontWeight: '700',
  },
  formHeading: {
    marginBottom: 19,
    marginTop: 23,
  },
  formTitle: {
    color: colors.navy,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  formSubtitle: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
  feedback: {
    alignItems: 'flex-start',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 8,
    marginBottom: 15,
    padding: 12,
  },
  feedbackSuccess: {
    backgroundColor: '#EAF8F0',
  },
  feedbackError: {
    backgroundColor: '#FFF0F0',
  },
  feedbackText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
  },
  feedbackSuccessText: {
    color: colors.success,
  },
  feedbackErrorText: {
    color: colors.error,
  },
  field: {
    marginBottom: 15,
  },
  label: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 7,
  },
  inputWrap: {
    alignItems: 'center',
    backgroundColor: colors.input,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 52,
    paddingHorizontal: 13,
  },
  input: {
    color: colors.text,
    flex: 1,
    fontSize: 13,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 12,
  },
  visibilityButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 32,
    minWidth: 32,
  },
  submitButton: {
    alignItems: 'center',
    backgroundColor: colors.blue,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 9,
    justifyContent: 'center',
    marginTop: 6,
    minHeight: 52,
  },
  submitButtonDisabled: {
    opacity: 0.72,
  },
  submitText: {
    color: colors.surface,
    fontSize: 14,
    fontWeight: '700',
  },
  footer: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 17,
  },
  footerText: {
    color: colors.muted,
    fontSize: 11,
    marginLeft: 6,
  },
});
