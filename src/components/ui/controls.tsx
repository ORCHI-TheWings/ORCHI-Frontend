import {useState} from 'react';
import {
  type LayoutChangeEvent,
  type GestureResponderEvent,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  type TextInputProps,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';

export function Chip({
  label,
  style,
}: {
  label: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.chip, style]}>
      <AppText variant="label">{label}</AppText>
    </View>
  );
}

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  disabled?: boolean;
};

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.segmented} accessibilityRole="radiogroup">
      {options.map(option => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{
              selected,
              disabled: option.disabled ?? false,
            }}
            disabled={option.disabled}
            onPress={() => onChange(option.value)}
            style={[
              styles.segment,
              selected && styles.segmentSelected,
              option.disabled && styles.disabled,
            ]}
          >
            <AppText
              variant="label"
              style={selected ? styles.segmentSelectedText : undefined}
            >
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

export type TextFieldProps = TextInputProps & {
  label?: string;
  containerStyle?: StyleProp<ViewStyle>;
};

export function TextField({label, containerStyle, ...input}: TextFieldProps) {
  return (
    <View style={[styles.field, containerStyle]}>
      {label ? <AppText variant="caption">{label}</AppText> : null}
      <TextInput
        placeholderTextColor={Colors.textFaint}
        style={[styles.input, input.editable === false && styles.disabled]}
        {...input}
      />
    </View>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  accessibilityLabel,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{checked}}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={() => onChange(!checked)}
      style={styles.checkboxRow}
      hitSlop={6}
    >
      <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
        {checked ? <AppText style={styles.checkMark}>✓</AppText> : null}
      </View>
      {label ? <AppText>{label}</AppText> : null}
    </Pressable>
  );
}

export type SelectOption = {value: string; label: string};

export function Select({
  options,
  value,
  onChange,
  placeholder = '선택',
  style,
}: {
  options: SelectOption[];
  value: string | undefined;
  onChange: (value: string) => void;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find(o => o.value === value);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={[styles.select, style]}
      >
        <AppText muted={!current}>{current?.label ?? placeholder}</AppText>
        <AppText variant="caption">▾</AppText>
      </Pressable>
      <Modal
        transparent
        visible={open}
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable style={styles.overlay} onPress={() => setOpen(false)}>
          <View style={styles.selectList}>
            {options.map(option => (
              <Pressable
                key={option.value}
                accessibilityRole="menuitem"
                onPress={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                style={[
                  styles.selectItem,
                  option.value === value && styles.segmentSelected,
                ]}
              >
                <AppText>{option.label}</AppText>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

/** Minimal horizontal slider (no extra dependency). */
export function Slider({
  min,
  max,
  value,
  onChange,
  accessibilityLabel,
}: {
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
  accessibilityLabel?: string;
}) {
  const [width, setWidth] = useState(0);
  const ratio = max > min ? (value - min) / (max - min) : 0;
  const update = (event: GestureResponderEvent) => {
    if (width <= 0) return;
    const x = Math.min(Math.max(event.nativeEvent.locationX, 0), width);
    onChange(Math.round(min + (x / width) * (max - min)));
  };
  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{min, max, now: value}}
      accessibilityActions={[{name: 'increment'}, {name: 'decrement'}]}
      onAccessibilityAction={event => {
        if (event.nativeEvent.actionName === 'increment') {
          onChange(Math.min(max, value + 1));
        } else {
          onChange(Math.max(min, value - 1));
        }
      }}
      style={styles.sliderHitArea}
      onLayout={(event: LayoutChangeEvent) =>
        setWidth(event.nativeEvent.layout.width)
      }
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={update}
      onResponderMove={update}
    >
      <View pointerEvents="none" style={styles.sliderTrack} />
      <View
        pointerEvents="none"
        style={[styles.sliderThumb, {left: Math.max(0, ratio * width - 9)}]}
      />
    </View>
  );
}

export function Divider({style}: {style?: StyleProp<ViewStyle>}) {
  return <View style={[styles.divider, style]} />;
}

export function ErrorText({message}: {message: string | null | undefined}) {
  if (!message) return null;
  return (
    <AppText
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={styles.error}
    >
      {message}
    </AppText>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
  },
  segmented: {flexDirection: 'row', flexWrap: 'wrap'},
  segment: {
    minHeight: 34,
    paddingHorizontal: 12,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: -1,
    backgroundColor: Colors.background,
  },
  segmentSelected: {backgroundColor: Colors.surfaceStrong},
  segmentSelectedText: {fontWeight: '700'},
  disabled: {opacity: 0.4},
  field: {gap: Spacing.xs},
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    fontSize: 15,
    color: Colors.text,
    backgroundColor: Colors.background,
  },
  checkboxRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  checkbox: {
    width: 18,
    height: 18,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
  },
  checkboxChecked: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  checkMark: {color: Colors.onPrimary, fontSize: 12, lineHeight: 14},
  select: {
    minHeight: 40,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.background,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  selectList: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    paddingVertical: Spacing.xs,
  },
  selectItem: {paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md},
  sliderHitArea: {
    height: 32,
    justifyContent: 'center',
    flex: 1,
    minWidth: 160,
  },
  sliderTrack: {height: 2, backgroundColor: Colors.border},
  sliderThumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: Colors.text,
    backgroundColor: Colors.background,
  },
  divider: {height: StyleSheet.hairlineWidth, backgroundColor: Colors.border},
  error: {color: Colors.text, fontSize: 14, fontWeight: '600'},
});
