import type {ReactNode} from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {Button} from '@/components/ui/button';
import {Icon} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Colors, CONTENT_MAX_WIDTH, Radius, Spacing} from '@/constants/theme';

/** Top bar of a content screen: optional back arrow, title, and right-side actions. */
export function ScreenHeader({
  title,
  onBack,
  right,
  badge,
}: {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="뒤로"
            onPress={onBack}
            hitSlop={6}
            style={styles.iconButton}
          >
            <Icon name="back" />
          </Pressable>
        ) : null}
        <AppText variant="title" numberOfLines={1} style={styles.headerTitle}>
          {title}
        </AppText>
        {badge}
      </View>
      {right ? <View style={styles.headerRight}>{right}</View> : null}
    </View>
  );
}

/** Scrollable body with the standard padding and max width. */
export function ScreenBody({
  children,
  style,
  scroll = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  scroll?: boolean;
}) {
  const inner = <View style={[styles.bodyInner, style]}>{children}</View>;
  if (!scroll) return <View style={styles.bodyFill}>{inner}</View>;
  return (
    <ScrollView
      style={styles.bodyFill}
      contentContainerStyle={styles.bodyContent}
      keyboardShouldPersistTaps="handled"
    >
      {inner}
    </ScrollView>
  );
}

export function Section({
  title,
  right,
  children,
  style,
}: {
  title?: string;
  right?: ReactNode;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.section, style]}>
      {title || right ? (
        <View style={styles.sectionHeader}>
          {title ? <AppText variant="heading">{title}</AppText> : <View />}
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function LoadingView() {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={Colors.text} />
    </View>
  );
}

export function ErrorView({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.center}>
      <AppText style={styles.centerText}>{message}</AppText>
      {onRetry ? <Button label="다시 시도" onPress={onRetry} /> : null}
    </View>
  );
}

export function EmptyView({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <AppText variant="heading">{title}</AppText>
      {body ? <AppText variant="caption">{body}</AppText> : null}
      {action}
    </View>
  );
}

export function Dialog({
  visible,
  title,
  onClose,
  children,
  footer,
  width = 460,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
      supportedOrientations={['portrait', 'landscape']}
    >
      <View style={styles.overlay}>
        <View style={[styles.dialog, {maxWidth: width}]}>
          <View style={styles.dialogHeader}>
            <AppText variant="title">{title}</AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="닫기"
              onPress={onClose}
              hitSlop={6}
              style={styles.iconButton}
            >
              <Icon name="close" />
            </Pressable>
          </View>
          <ScrollView
            style={styles.dialogBody}
            contentContainerStyle={styles.dialogBodyContent}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
          {footer ? <View style={styles.dialogFooter}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 64,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
    backgroundColor: Colors.background,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexShrink: 1,
  },
  headerTitle: {flexShrink: 1},
  headerRight: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  bodyFill: {flex: 1, backgroundColor: Colors.background},
  bodyContent: {flexGrow: 1},
  bodyInner: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    padding: Spacing.xl,
    gap: Spacing.xl,
  },
  section: {gap: Spacing.md},
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    padding: Spacing.xl,
  },
  centerText: {textAlign: 'center'},
  empty: {gap: Spacing.sm, paddingVertical: Spacing.xl},
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  dialog: {
    width: '100%',
    maxHeight: '90%',
    backgroundColor: Colors.background,
    borderRadius: Radius.xl,
  },
  dialogHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.sm,
  },
  dialogBody: {flexGrow: 0},
  dialogBodyContent: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    gap: Spacing.lg,
  },
  dialogFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xl,
  },
});
