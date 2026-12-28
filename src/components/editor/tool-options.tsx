import {useState, type ReactNode} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import {Icon} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';
import {
  BASE_COLORS,
  BLUE,
  EXTRA_COLORS,
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_OPACITY,
  INK,
  RED,
  SIZE_COUNT,
  type InkStyle,
} from '@/score/pen-style';

export type OptionsKind = 'pen' | 'highlighter' | 'text';

const COLOR_NAMES: Record<string, string> = {
  [INK]: '검정',
  [RED]: '빨강',
  [BLUE]: '파랑',
  [HIGHLIGHTER_COLORS[0]]: '노랑',
  [HIGHLIGHTER_COLORS[1]]: '연두',
  [HIGHLIGHTER_COLORS[2]]: '하늘',
  [HIGHLIGHTER_COLORS[3]]: '분홍',
};

export const colorName = (color: string) => COLOR_NAMES[color] ?? `색 ${color}`;

const SIZES = Array.from({length: SIZE_COUNT}, (_, i) => i);
const DOTS = [4, 6, 8, 11, 15];
const BARS = [4, 6, 8, 11, 14];
const LETTERS = [12, 14, 17, 21, 26];

/**
 * Size and color of the pen, highlighter or text tool: five sizes as dots, bars or "가"
 * (no numbers), the default colors, colors added before, and "+" for another color.
 */
export function ToolOptions({
  kind,
  style,
  customColors,
  onChange,
  onAddColor,
  footer,
}: {
  kind: OptionsKind;
  style: InkStyle;
  customColors: string[];
  onChange: (style: InkStyle) => void;
  onAddColor: (color: string) => void;
  /** Below the colors, set apart by a line (the 펜슬로만 switch). */
  footer?: ReactNode;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const base: readonly string[] =
    kind === 'highlighter' ? HIGHLIGHTER_COLORS : BASE_COLORS;
  const colors = [...base, ...customColors.filter(c => !base.includes(c))];
  const translucent = kind === 'highlighter';

  return (
    <View style={styles.panel}>
      <View style={styles.row} accessibilityRole="radiogroup">
        {SIZES.map(size => {
          const selected = style.size === size;
          return (
            <Pressable
              key={size}
              accessibilityRole="radio"
              accessibilityLabel={`굵기 ${size + 1}단계`}
              accessibilityState={{selected}}
              onPress={() => onChange({...style, size})}
              style={({pressed}) => [
                styles.cell,
                selected && styles.cellOn,
                pressed && styles.pressed,
              ]}
            >
              {kind === 'text' ? (
                <AppText
                  style={{
                    fontSize: LETTERS[size],
                    lineHeight: LETTERS[size] + 4,
                    color: style.color,
                    fontWeight: '600',
                  }}
                >
                  가
                </AppText>
              ) : kind === 'highlighter' ? (
                <View
                  style={[
                    styles.bar,
                    {
                      height: BARS[size],
                      backgroundColor: style.color,
                      opacity: HIGHLIGHTER_OPACITY + 0.25,
                    },
                  ]}
                />
              ) : (
                <View
                  style={{
                    width: DOTS[size],
                    height: DOTS[size],
                    borderRadius: DOTS[size] / 2,
                    backgroundColor: style.color,
                  }}
                />
              )}
            </Pressable>
          );
        })}
      </View>
      <View style={styles.divider} />
      <View style={styles.row} accessibilityRole="radiogroup">
        {colors.map(color => (
          <Swatch
            key={color}
            color={color}
            translucent={translucent}
            selected={style.color === color}
            onPress={() => onChange({...style, color})}
          />
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="다른 색 추가"
          accessibilityState={{expanded: moreOpen}}
          onPress={() => setMoreOpen(!moreOpen)}
          style={({pressed}) => [styles.cell, pressed && styles.pressed]}
        >
          <View style={[styles.swatch, styles.add]}>
            <Icon name="plus" size={16} color={Colors.textSecondary} />
          </View>
        </Pressable>
      </View>
      {moreOpen ? (
        <View style={styles.more}>
          {EXTRA_COLORS.map(color => (
            <Swatch
              key={color}
              color={color}
              translucent={translucent}
              selected={false}
              onPress={() => {
                onAddColor(color);
                onChange({...style, color});
                setMoreOpen(false);
              }}
            />
          ))}
        </View>
      ) : null}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

function Swatch({
  color,
  translucent,
  selected,
  onPress,
}: {
  color: string;
  translucent: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={colorName(color)}
      accessibilityState={{selected}}
      onPress={onPress}
      style={({pressed}) => [styles.cell, pressed && styles.pressed]}
    >
      <View style={[styles.ring, selected && styles.ringOn]}>
        <View
          style={[
            styles.swatch,
            {
              backgroundColor: color,
              opacity: translucent ? HIGHLIGHTER_OPACITY + 0.25 : 1,
            },
          ]}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  footer: {
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    paddingTop: Spacing.xs,
  },
  panel: {
    padding: Spacing.sm,
    gap: Spacing.xs,
    borderRadius: Radius.lg,
    backgroundColor: Colors.background,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: {width: 0, height: 2},
    elevation: 6,
    maxWidth: 320,
  },
  row: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center'},
  cell: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  cellOn: {backgroundColor: Colors.sidebar},
  pressed: {opacity: 0.6},
  bar: {width: 24, borderRadius: 2, transform: [{skewX: '-12deg'}]},
  divider: {height: 1, backgroundColor: Colors.line, marginHorizontal: 6},
  ring: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  ringOn: {borderColor: Colors.text},
  swatch: {width: 24, height: 24, borderRadius: 12},
  add: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  more: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
  },
});
