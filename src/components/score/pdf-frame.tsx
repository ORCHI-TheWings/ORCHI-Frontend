import {Platform, StyleSheet, View} from 'react-native';
import {WebView} from 'react-native-webview';

import {Button} from '@/components/ui/button';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';
import {openBrowserAsync} from 'expo-web-browser';

/**
 * An uploaded PDF, all pages scrolling, in a WebView. iOS/iPadOS renders PDFs natively;
 * Android's WebView can't, so there it opens in the browser instead.
 */
export function PdfFrame({uri, height}: {uri: string; height: number}) {
  if (Platform.OS === 'android') {
    return (
      <View style={styles.fallback}>
        <AppText variant="caption">
          이 기기에서는 PDF를 화면 안에서 보여 줄 수 없어요.
        </AppText>
        <Button label="PDF 열기" onPress={() => void openBrowserAsync(uri)} />
      </View>
    );
  }
  return (
    <View style={[styles.frame, {height}]}>
      <WebView
        source={{uri}}
        originWhitelist={['*']}
        style={styles.flex}
        accessibilityLabel="원본 PDF"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  frame: {
    alignSelf: 'stretch',
    borderRadius: Radius.sm,
    overflow: 'hidden',
    backgroundColor: Colors.background,
  },
  fallback: {alignItems: 'center', gap: Spacing.md, padding: Spacing.xl},
});
