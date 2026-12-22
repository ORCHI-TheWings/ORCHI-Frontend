import type {ReactNode} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import {Icon, type IconName} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';

/**
 * One row of the home-style lists (scores, practices, groups): optional thumbnail, title
 * with an optional badge, a caption line, and actions on the right.
 */
export function ListRow({
  thumbnail,
  leading,
  title,
  badge,
  subtitle,
  meta,
  trailing,
  actions,
  indent = 0,
  onPress,
  accessibilityLabel,
  selected,
}: {
  thumbnail?: ReactNode;
  /** Shown as is in place of a thumbnail, e.g. a group avatar. */
  leading?: ReactNode;
  title: string;
  badge?: ReactNode;
  subtitle?: ReactNode;
  /** Second, quieter caption line. */
  meta?: ReactNode;
  /** Shown at the right end inside the touch target, e.g. a duration and a chevron. */
  trailing?: ReactNode;
  /** Separate buttons after the touch target. */
  actions?: ReactNode;
  /** Nesting level, for sub-groups. */
  indent?: number;
  /** Opens the item (everything but `actions` is the touch target). */
  onPress?: () => void;
  accessibilityLabel?: string;
  /** Selection mode: a check circle before the thumbnail. Undefined outside the mode. */
  selected?: boolean;
}) {
  const selecting = selected !== undefined;
  const main = (
    <>
      {selecting ? (
        <View style={[styles.check, selected && styles.checkOn]}>
          {selected ? (
            <Icon name="check" size={16} color={Colors.onPrimary} />
          ) : null}
        </View>
      ) : null}
      {thumbnail ? <View style={styles.thumb}>{thumbnail}</View> : leading}
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <AppText style={styles.title} numberOfLines={1}>
            {title}
          </AppText>
          {badge}
        </View>
        {subtitle ? (
          <AppText variant="caption" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
        {meta ? (
          <AppText variant="caption" style={styles.meta} numberOfLines={1}>
            {meta}
          </AppText>
        ) : null}
      </View>
      {trailing}
    </>
  );
  return (
    <View style={[styles.row, indent > 0 && {paddingLeft: indent * 28}]}>
      {onPress ? (
        <Pressable
          accessibilityRole={selecting ? 'checkbox' : 'button'}
          accessibilityState={selecting ? {checked: selected} : undefined}
          accessibilityLabel={accessibilityLabel ?? title}
          onPress={onPress}
          style={({pressed}) => [styles.main, pressed && styles.pressed]}
        >
          {main}
        </Pressable>
      ) : (
        <View style={styles.main}>{main}</View>
      )}
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
}

/** 44×44 icon button used next to the row's main button. */
export function RowIconButton({
  name,
  label,
  onPress,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({pressed}) => [styles.iconButton, pressed && styles.pressed]}
    >
      <Icon name={name} />
    </Pressable>
  );
}

export const LIST_THUMB_WIDTH = 56;

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 72,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  thumb: {
    width: LIST_THUMB_WIDTH,
    height: 72,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    overflow: 'hidden',
    backgroundColor: '#FAFAFA',
  },
  main: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  text: {flex: 1, minWidth: 0, gap: 4},
  titleRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  title: {flexShrink: 1, fontSize: 16, lineHeight: 22, fontWeight: '700'},
  meta: {color: Colors.textSecondary},
  actions: {flexDirection: 'row', alignItems: 'center', gap: Spacing.xs},
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {opacity: 0.7},
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#C8C8CC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {backgroundColor: Colors.text, borderColor: Colors.text},
});
