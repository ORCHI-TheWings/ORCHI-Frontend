import type {ReactNode} from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';

import {AppText} from '@/components/ui/text';
import {Colors, Spacing, WIDE_LAYOUT_MIN_WIDTH} from '@/constants/theme';

/** Width of the login/sign-up column (mockup: 400). */
const COLUMN_MAX_WIDTH = 400;

/**
 * Frame of login and sign-up (preview canvas "ORCHI 로그인·회원가입 UI 시안 비교"): a centered
 * column on a white page with a centered title.
 * `top` sits above the title (sign-up: back button and progress). `action` is the main button,
 * under the form; with `pinActionOnPhone` it is pinned to the bottom on phones (sign-up steps).
 */
export function AuthLayout({
  title,
  top,
  children,
  action,
  pinActionOnPhone = false,
}: {
  title: string;
  top?: ReactNode;
  children: ReactNode;
  action: ReactNode;
  pinActionOnPhone?: boolean;
}) {
  const {width} = useWindowDimensions();
  const phone = width < WIDE_LAYOUT_MIN_WIDTH;
  const pinned = phone && pinActionOnPhone;

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.scroll,
            phone ? styles.scrollPhone : styles.scrollWide,
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.column}>
            {top}
            <AppText
              accessibilityRole="header"
              style={[styles.title, phone && styles.titlePhone]}
            >
              {title}
            </AppText>
            {children}
            {pinned ? null : action}
          </View>
        </ScrollView>
        {pinned ? <View style={styles.pinned}>{action}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {flex: 1, backgroundColor: Colors.background},
  flex: {flex: 1},
  scroll: {flexGrow: 1, alignItems: 'center'},
  scrollWide: {justifyContent: 'center', padding: Spacing.xxl},
  scrollPhone: {
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.xl,
  },
  column: {width: '100%', maxWidth: COLUMN_MAX_WIDTH, gap: 20},
  title: {
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: Colors.text,
    textAlign: 'center',
    marginVertical: Spacing.md,
  },
  titlePhone: {fontSize: 28, lineHeight: 36},
  pinned: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.lg,
  },
});
