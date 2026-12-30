import { useFonts } from 'expo-font';
import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { ScrollView, StatusBar, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
import colors from './assets/brand/colors.json';

void SplashScreen.preventAutoHideAsync().catch(() => {});

const fonts = {
  Geist: require('./assets/fonts/Geist-400.ttf'),
  GeistBold: require('./assets/fonts/Geist-700.ttf'),
  GeistMono: require('./assets/fonts/GeistMono-400.ttf'),
  PlexArabic: require('./assets/fonts/IBMPlexSansArabic-400.ttf'),
  PlexArabicBold: require('./assets/fonts/IBMPlexSansArabic-700.ttf'),
};

export default function App() {
  const [loaded, error] = useFonts(fonts);
  const dark = useColorScheme() === 'dark';
  const { width, height } = useWindowDimensions();
  const size = Math.min(120, width * 0.32, height * 0.15);
  const color = dark ? colors.background : colors.base;
  const backgroundColor = dark ? colors.base : colors.background;

  if (!loaded && !error) return null;
  return (
    <View style={[styles.screen, { backgroundColor }]} onLayout={() => SplashScreen.hide()}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <Image
          accessible accessibilityLabel="سِرّ، Sirr"
          source={dark ? require('./assets/brand/stacked-dark.png') : require('./assets/brand/stacked-light.png')}
          contentFit="contain" style={{ width: size, height: size * 430 / 204 }}
        />
        <View style={styles.copy}>
          <Text accessibilityLanguage="ar" style={[styles.arabic, { color }, loaded && { fontFamily: 'PlexArabicBold' }]}>
            محادثات آمنة ومؤقتة بسهولة وخصوصية.
          </Text>
          <Text accessibilityLanguage="en" style={[styles.english, { color }, loaded && { fontFamily: 'Geist' }]}>
            Temporary and private conversations, with ease.
          </Text>
        </View>
        <View style={styles.preview}>
          <Text accessibilityLanguage="ar" style={[{ color }, loaded && { fontFamily: 'PlexArabic' }]}>معاينة التصميم</Text>
          <Text accessibilityLanguage="en" style={[styles.label, { color: dark ? colors.accent : colors.surface }, loaded && { fontFamily: 'GeistMono' }]}>
            Design preview
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 32, paddingHorizontal: 24, paddingVertical: 48 },
  copy: { alignItems: 'center', gap: 8, maxWidth: 360 },
  arabic: { writingDirection: 'rtl', textAlign: 'center', fontSize: 21, lineHeight: 34 },
  english: { textAlign: 'center', fontSize: 17, lineHeight: 25, maxWidth: 285 },
  preview: { alignItems: 'center', gap: 2 },
  label: { fontSize: 12, textAlign: 'center' },
});
