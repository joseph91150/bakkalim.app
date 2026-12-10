import { useEffect, useRef, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { onValue, ref } from 'firebase/database';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { storeColors } from '@/constants/store-theme';
import { auth, database } from '@/firebase/firebase';
import {
  startWebNotificationListener,
  stopWebNotificationListener,
  syncAndroidNotificationSetup,
  stopAndroidNotificationSetup,
  unregisterPushToken,
} from '@/services/notificationService';

type AccessState = 'checking' | 'allowed' | 'banned' | 'error';

export default function RootLayout() {
  const [accessState, setAccessState] = useState<AccessState>('checking');
  const [authUid, setAuthUid] = useState<string | null | undefined>(undefined);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const isSigningOutRef = useRef(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [checkAttempt, setCheckAttempt] = useState(0);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    let active = true;
    let activeUid: string | null = null;
    let stopBanListener: (() => void) | undefined;

    const stopAuthListener = onAuthStateChanged(
      auth,
      (user) => {
        stopBanListener?.();
        stopBanListener = undefined;
        activeUid = user?.uid ?? null;
        setAuthUid(activeUid);

        if (!user) {
          setAccessState('allowed');
          return;
        }

        setAccessState('checking');
        stopBanListener = onValue(
          ref(database, `users/${user.uid}/banned`),
          (snapshot) => {
            if (active && activeUid === user.uid) {
              setAccessState(snapshot.val() === true ? 'banned' : 'allowed');
            }
          },
          (error) => {
            if (active && activeUid === user.uid) {
              setAccessState(isPermissionDenied(error) ? 'banned' : 'error');
            }
          }
        );
      },
      () => {
        if (active) {
          setAuthUid(undefined);
          setAccessState('error');
        }
      }
    );

    return () => {
      active = false;
      stopAuthListener();
      stopBanListener?.();
    };
  }, [checkAttempt]);

  useEffect(() => {
    if (Platform.OS !== 'android' || accessState !== 'allowed' || !authUid) {
      return;
    }

    const targetUid = authUid;
    void syncAndroidNotificationSetup(targetUid);

    return () => {
      stopAndroidNotificationSetup(targetUid);
    };
  }, [accessState, authUid]);

  useEffect(() => {
    if (Platform.OS !== 'web' || accessState !== 'allowed' || !authUid) {
      return;
    }

    let active = true;
    void startWebNotificationListener()
      .then(() => {
        if (!active) {
          stopWebNotificationListener();
        }
      })
      .catch((error) => {
        if (active && __DEV__) {
          console.warn('Web bildirim dinleyicisi başlatılamadı:', error);
        }
      });

    return () => {
      active = false;
      stopWebNotificationListener();
    };
  }, [accessState, authUid]);

  const handleSignOut = async () => {
    if (isSigningOutRef.current) {
      return;
    }

    const targetUid = auth.currentUser?.uid ?? null;
    if (!targetUid) {
      setSignOutError('Aktif oturum bulunamadı.');
      return;
    }

    isSigningOutRef.current = true;
    setIsSigningOut(true);
    setSignOutError(null);
    try {
      if (Platform.OS === 'android') {
        stopAndroidNotificationSetup(targetUid);
      }

      try {
        await unregisterPushToken(targetUid);
      } catch (error) {
        if (Platform.OS === 'android' && auth.currentUser?.uid === targetUid) {
          void syncAndroidNotificationSetup(targetUid);
        }
        throw error;
      }

      if (auth.currentUser?.uid === targetUid) {
        await signOut(auth);
      } else if (auth.currentUser) {
        setSignOutError('Oturum değiştiği için çıkış işlemi durduruldu. Tekrar deneyin.');
      }
    } catch (error) {
      setSignOutError(
        error instanceof Error ? error.message : 'Güvenli çıkış tamamlanamadı. Tekrar deneyin.'
      );
    } finally {
      isSigningOutRef.current = false;
      setIsSigningOut(false);
    }
  };

  return (
    <>
      <StatusBar style="dark" />
      {accessState === 'allowed' ? (
        <Stack screenOptions={{ headerShown: false }} />
      ) : (
        <View
          style={[
            styles.accessScreen,
            {
              paddingTop: Math.max(insets.top, 24),
              paddingBottom: Math.max(insets.bottom, 24),
            },
          ]}>
          <View style={styles.accessCard}>
            {accessState === 'checking' ? (
              <>
                <ActivityIndicator color={storeColors.tabActive} size="large" />
                <Text style={styles.checkingText}>Hesap durumu kontrol ediliyor...</Text>
              </>
            ) : (
              <>
                <View style={styles.warningIcon}>
                  <Text style={styles.warningIconText}>!</Text>
                </View>
                <Text style={styles.accessTitle}>
                  {accessState === 'banned' ? 'Hesap askıya alındı' : 'Erişim doğrulanamadı'}
                </Text>
                <Text style={styles.accessMessage}>
                  {accessState === 'banned'
                    ? 'Hesabınız yönetici tarafından askıya alınmıştır.\nDetaylı bilgi ve itiraz için:\nyusuftorun.911@gmail.com'
                    : 'Hesap durumunuz şu anda doğrulanamıyor. Lütfen internet bağlantınızı kontrol edip tekrar deneyin.'}
                </Text>
                {accessState === 'error' ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setAccessState('checking');
                      setCheckAttempt((attempt) => attempt + 1);
                    }}
                    style={styles.retryButton}>
                    <Text style={styles.retryButtonText}>Tekrar Dene</Text>
                  </Pressable>
                ) : null}
                {signOutError ? (
                  <Text style={styles.signOutError}>{signOutError}</Text>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isSigningOut }}
                  disabled={isSigningOut}
                  onPress={handleSignOut}
                  style={[styles.signOutButton, isSigningOut && styles.disabledButton]}>
                  {isSigningOut ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : null}
                  <Text style={styles.signOutButtonText}>
                    {isSigningOut ? 'Çıkış yapılıyor...' : 'Çıkış Yap'}
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      )}
    </>
  );
}

function isPermissionDenied(error: Error & { code?: string }) {
  const errorDetails = `${error.code ?? ''} ${error.message}`.toLowerCase();
  return errorDetails.includes('permission_denied') || errorDetails.includes('permission denied');
}

const styles = StyleSheet.create({
  accessScreen: {
    alignItems: 'center',
    backgroundColor: '#F3F7FC',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  accessCard: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#DCE6F0',
    borderRadius: 24,
    borderWidth: 1,
    elevation: 3,
    maxWidth: 440,
    paddingHorizontal: 26,
    paddingVertical: 32,
    shadowColor: '#17324F',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    width: '100%',
  },
  checkingText: {
    color: '#77879A',
    fontSize: 14,
    marginTop: 16,
    textAlign: 'center',
  },
  warningIcon: {
    alignItems: 'center',
    backgroundColor: '#FFF2E5',
    borderRadius: 24,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  warningIconText: {
    color: '#C76A1D',
    fontSize: 27,
    fontWeight: '800',
  },
  accessTitle: {
    color: '#17324F',
    fontSize: 21,
    fontWeight: '700',
    marginTop: 20,
    textAlign: 'center',
  },
  accessMessage: {
    color: '#64758A',
    fontSize: 14,
    lineHeight: 23,
    marginTop: 12,
    textAlign: 'center',
  },
  signOutButton: {
    alignItems: 'center',
    backgroundColor: storeColors.tabActive,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 9,
    justifyContent: 'center',
    marginTop: 25,
    minHeight: 50,
    paddingHorizontal: 22,
    width: '100%',
  },
  signOutButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  signOutError: {
    color: '#C34848',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 14,
    textAlign: 'center',
  },
  disabledButton: {
    opacity: 0.7,
  },
  retryButton: {
    alignItems: 'center',
    borderColor: '#DCE6F0',
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: 20,
    minHeight: 44,
    paddingHorizontal: 18,
    width: '100%',
  },
  retryButtonText: {
    color: '#17324F',
    fontSize: 14,
    fontWeight: '600',
  },
});
