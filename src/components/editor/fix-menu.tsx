import {Pressable, StyleSheet, View} from 'react-native';

import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';

export type FixItem<K extends string> = {
  key: K;
  /** Read aloud. */
  label: string;
  /** Shown on the chip: words, or a mark such as p, f. */
  chip: string;
  /** A dynamics letter, drawn in the music font. */
  glyph?: boolean;
  /** Small number after the chip (notes left to check). */
  count?: number;
};

/**
 * The tools behind "악보 고치기", as word chips: they change the recognized score (marks,
 * measures, notes) rather than draw over it, so they sit apart from the pens.
 */
export function FixMenu<K extends string>({
  groups,
  selected,
  onSelect,
}: {
  groups: {title?: string; items: FixItem<K>[]}[];
  selected: K | null;
  onSelect: (key: K) => void;
}) {
  return (
    <View style={styles.panel} accessibilityLabel="악보 고치기">
      {groups.map((group, i) => (
        <View key={group.title ?? i} style={styles.group}>
          {group.title ? (
            <AppText variant="caption" style={styles.title}>
              {group.title}
            </AppText>
          ) : null}
          <View style={styles.row}>
            {group.items.map(item => {
              const on = selected === item.key;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  accessibilityState={{selected: on}}
                  onPress={() => onSelect(item.key)}
                  style={({pressed}) => [
                    styles.chip,
                    on && styles.chipOn,
                    pressed && styles.pressed,
                  ]}
                >
                  <AppText
                    style={[
                      styles.chipText,
                      item.glyph && styles.glyph,
                      on && styles.chipTextOn,
                    ]}
                  >
                    {item.chip}
                  </AppText>
                  {item.count ? (
                    <AppText style={[styles.count, on && styles.chipTextOn]}>
                      {item.count}
                    </AppText>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    padding: Spacing.md,
    gap: Spacing.sm,
    borderRadius: Radius.lg,
    backgroundColor: Colors.background,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: {width: 0, height: 2},
    elevation: 6,
    maxWidth: 460,
  },
  group: {gap: Spacing.xs},
  title: {paddingHorizontal: 2},
  row: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm},
  chip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: Colors.sidebar,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  chipOn: {backgroundColor: Colors.text},
  pressed: {opacity: 0.7},
  chipText: {fontSize: 14, fontWeight: '700', color: Colors.text},
  chipTextOn: {color: Colors.onPrimary},
  glyph: {fontFamily: 'Georgia', fontStyle: 'italic', fontSize: 17},
  count: {fontSize: 13, fontWeight: '700', color: Colors.textSecondary},
});
