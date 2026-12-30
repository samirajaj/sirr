import { StatusBar, StyleSheet, Text, View } from 'react-native';

export default function App() {
  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <View accessible accessibilityLabel="سرّ، Sirr" style={styles.brand}>
        <View style={styles.mark}>
          <Text style={styles.letter}>س</Text>
        </View>
        <Text style={styles.arabic}>سرّ</Text>
        <Text style={styles.english}>Sirr</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f8fafc',
  },
  brand: { alignItems: 'center', gap: 6 },
  mark: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 76,
    minHeight: 76,
    borderRadius: 24,
    borderCurve: 'continuous',
    backgroundColor: '#0b6f63',
  },
  letter: { color: '#f8fafc', fontSize: 42, fontWeight: '700', paddingBottom: 8 },
  arabic: { color: '#142631', fontSize: 34, fontWeight: '700', writingDirection: 'rtl' },
  english: { color: '#526774', fontSize: 18, fontWeight: '600' },
});
