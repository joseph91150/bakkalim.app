import { StyleSheet, Text, View } from 'react-native';

import { storeColors } from '@/constants/store-theme';

export default function TabScreen({ title }: { title: string }) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  title: {
    color: storeColors.orangeDark,
    fontSize: 20,
    fontWeight: '700',
  },
});
