import type {ReactNode} from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';

import {Logo} from '@/components/logo';
import {AppText} from '@/components/ui/text';
import {Colors, Spacing} from '@/constants/theme';

/**
 * Proposed layout for login/sign-up (no mockup yet): white background, centered form up to
 * 400 wide, black full-width submit button, no sidebar.
 */
export function AuthCard({
  subtitle,
  children,
}: {
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            <View style={styles.brand}>
              <Logo size={44} />
              <AppText style={styles.wordmark}>ORCI</AppText>
              <AppText variant="caption">{subtitle}</AppText>
            </View>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {flex: 1, backgroundColor: Colors.background},
  flex: {flex: 1},
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  card: {width: '100%', maxWidth: 400, gap: Spacing.lg},
  brand: {alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.lg},
  wordmark: {fontSize: 28, fontWeight: '800', letterSpacing: 2},
});
