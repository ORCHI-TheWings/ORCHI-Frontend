import type {ReactNode} from 'react';
import {StyleSheet, View} from 'react-native';

import {Colors, Spacing} from '@/constants/theme';

/**
 * The fixed row under a score screen's header (viewer and editor alike), holding the
 * part ▾ picker at its left edge. Keeping it on its own row means the picker stays in
 * the same place whatever the title's length.
 */
export function ScoreSubBar({children}: {children: ReactNode}) {
  return <View style={styles.bar}>{children}</View>;
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 48,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
});
