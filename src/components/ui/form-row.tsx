import type {ReactNode} from 'react';
import {StyleSheet, View} from 'react-native';

import {AppText} from '@/components/ui/text';
import {Colors, Spacing} from '@/constants/theme';

/** Label on the left, control on the right, divider below (stacks on narrow screens). */
export function FormRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.row}>
      <AppText variant="bodyBold" style={styles.label}>
        {label}
      </AppText>
      <View style={styles.control}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  label: {width: 130},
  control: {flexGrow: 1, flexShrink: 1, flexBasis: 260, gap: Spacing.sm},
});
