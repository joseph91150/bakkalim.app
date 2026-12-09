import { Tabs } from 'expo-router';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useSyncExternalStore, type ComponentProps } from 'react';
import { Platform, StyleSheet, Text, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { storeColors } from '@/constants/store-theme';

export default function TabLayout() {
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: storeColors.tabActive,
        tabBarInactiveTintColor: storeColors.tabInactive,
        tabBarActiveBackgroundColor: storeColors.tabActiveBackground,
        tabBarInactiveBackgroundColor: 'transparent',
        tabBarStyle:
          Platform.OS === 'web'
            ? [styles.tabBar, { bottom: Math.max(insets.bottom, 12) }]
            : [
                styles.tabBar,
                styles.mobileTabBar,
                { bottom: Math.max(insets.bottom, 8) },
              ],
        tabBarItemStyle: Platform.OS === 'web' ? styles.tabItem : styles.mobileTabItem,
        tabBarIconStyle: Platform.OS === 'web' ? undefined : styles.mobileTabIcon,
        tabBarHideOnKeyboard: true,
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Ana Ekran',
          tabBarLabel: ({ color }) => (
            <TabBarLabel label="Ana Ekran" color={color ?? storeColors.tabInactive} />
          ),
          tabBarIcon: ({ color }) => <TabIcon name="home-outline" color={color} />,
        }}
      />
      <Tabs.Screen
        name="urun-ekle"
        options={{
          title: 'Ürün Ekle',
          tabBarLabel: ({ color }) => (
            <TabBarLabel label="Ürün Ekle" color={color ?? storeColors.tabInactive} />
          ),
          tabBarIcon: ({ color }) => <TabIcon name="add-circle-outline" color={color} />,
        }}
      />
      <Tabs.Screen
        name="tara"
        options={{
          title: 'QR / Barkod Okut',
          tabBarLabel: ({ color }) => (
            <TabBarLabel label="QR / Barkod" color={color ?? storeColors.tabInactive} />
          ),
          tabBarIcon: ({ color }) => <TabIcon name="scan-outline" color={color} />,
        }}
      />
      <Tabs.Screen
        name="urunler"
        options={{
          title: 'Ürünler',
          tabBarLabel: ({ color }) => (
            <TabBarLabel label="Ürünler" color={color ?? storeColors.tabInactive} />
          ),
          tabBarIcon: ({ color }) => <TabIcon name="cube-outline" color={color} />,
        }}
      />
      <Tabs.Screen
        name="hesap"
        options={{
          title: 'Giriş / Kayıt',
          tabBarLabel: ({ color }) => (
            <TabBarLabel label="Hesap" color={color ?? storeColors.tabInactive} />
          ),
          tabBarIcon: ({ color }) => <TabIcon name="person-circle-outline" color={color} />,
        }}
      />
    </Tabs>
  );
}

function TabBarLabel({ label, color }: { label: string; color: ColorValue }) {
  return (
    <Text
      style={[
        styles.tabLabel,
        Platform.OS === 'web' ? undefined : styles.mobileTabLabel,
        { color },
      ]}
      numberOfLines={1}>
      {label}
    </Text>
  );
}

type IconName = ComponentProps<typeof Ionicons>['name'];

const subscribeToHydration = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function TabIcon({ name, color }: { name: IconName; color: ColorValue | null }) {
  const isHydrated = useSyncExternalStore(
    subscribeToHydration,
    getClientSnapshot,
    getServerSnapshot
  );

  if (Platform.OS === 'web' && !isHydrated) {
    return <View style={styles.iconPlaceholder} />;
  }

  return <Ionicons name={name} color={color ?? storeColors.tabInactive} size={26} />;
}

const styles = StyleSheet.create({
  tabBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    minHeight: 74,
    paddingHorizontal: 5,
    paddingTop: 7,
    paddingBottom: 7,
    borderTopWidth: 0,
    borderRadius: 25,
    backgroundColor: storeColors.orange,
    elevation: 10,
    shadowColor: '#291A0E',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
  },
  tabItem: {
    flex: 1,
    marginHorizontal: 2,
    marginVertical: 5,
    borderRadius: 20,
    overflow: 'hidden',
  },
  mobileTabBar: {
    height: 74,
    minHeight: 74,
    paddingHorizontal: 4,
    paddingTop: 5,
    paddingBottom: 5,
  },
  mobileTabItem: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    marginHorizontal: 0,
    marginVertical: 5,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobileTabIcon: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobileTabLabel: {
    width: '100%',
    textAlign: 'center',
    includeFontPadding: false,
  },
  tabLabel: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
  },
  iconPlaceholder: {
    width: 26,
    height: 26,
  },
});
