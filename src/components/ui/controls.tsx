import {useRef, useState, type ComponentRef} from 'react';
import {
  type LayoutChangeEvent,
  type GestureResponderEvent,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  type TextInputProps,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {Icon} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';

/** Small status pill. `dark` is the filled black version (e.g. "업데이트됨"). */
export function Chip({
  label,
  dark = false,
  style,
}: {
  label: string;
  dark?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.chip, dark && styles.chipDark, style]}>
      <AppText style={[styles.chipText, dark && styles.chipTextDark]}>
        {label}
      </AppText>
    </View>
  );
}

/**
 * Pressable chip that stays pressed (black) while on. Replaces sliding toggles: used for
 * single on/off options and for multi-select lists such as accompaniment parts.
 */
export function ToggleChip({
  label,
  selected,
  onPress,
  disabled = false,
  pill = false,
  accessibilityRole = 'button',
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** Fully rounded (part tabs). */
  pill?: boolean;
  accessibilityRole?: 'button' | 'radio' | 'checkbox';
}) {
  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityState={
        accessibilityRole === 'button'
          ? {selected, disabled}
          : {checked: selected, disabled}
      }
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [
        styles.toggle,
        pill && styles.togglePill,
        selected && styles.toggleOn,
        disabled && styles.toggleDisabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <AppText
        style={[
          styles.toggleText,
          selected && styles.toggleTextOn,
          disabled && styles.toggleTextDisabled,
        ]}
        numberOfLines={1}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

/**
 * Compact tab strip for picking one part: gray track, the chosen tab raised in white. Reads as
 * a selector, not as a row of buttons; scrolls sideways when the parts don't fit.
 */
export function PartTabs<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: {
  options: {value: T; label: string}[];
  value: T | undefined;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.tabsScroll}
      contentContainerStyle={styles.tabs}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
    >
      {options.map(option => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{selected}}
            onPress={() => onChange(option.value)}
            style={[styles.tab, selected && styles.segmentSelected]}
          >
            <AppText
              style={[styles.tabText, selected && styles.segmentSelectedText]}
              numberOfLines={1}
            >
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** On/off switch with its label on the left (e.g. "필기 보기"). */
export function SwitchToggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{checked: value}}
      onPress={() => onChange(!value)}
      hitSlop={6}
      style={({pressed}) => [styles.switchRow, pressed && styles.pressed]}
    >
      <AppText style={styles.switchLabel}>{label}</AppText>
      <View style={[styles.switchTrack, value && styles.switchTrackOn]}>
        <View style={[styles.switchKnob, value && styles.switchKnobOn]} />
      </View>
    </Pressable>
  );
}

/** − value + stepper with square buttons (BPM). */
export function Stepper({
  value,
  unit,
  onChange,
  min,
  max,
  step = 1,
  label,
}: {
  value: number;
  unit?: string;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  label: string;
}) {
  return (
    <View
      style={styles.stepper}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{min, max, now: value}}
      accessibilityActions={[{name: 'increment'}, {name: 'decrement'}]}
      onAccessibilityAction={event =>
        onChange(
          event.nativeEvent.actionName === 'increment'
            ? Math.min(max, value + step)
            : Math.max(min, value - step),
        )
      }
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} 낮추기`}
        disabled={value <= min}
        onPress={() => onChange(Math.max(min, value - step))}
        style={({pressed}) => [
          styles.stepButton,
          value <= min && styles.disabled,
          pressed && styles.pressed,
        ]}
      >
        <Icon name="minus" strokeWidth={2.2} />
      </Pressable>
      <View style={styles.stepValue}>
        <AppText style={styles.stepNumber}>{value}</AppText>
        {unit ? <AppText style={styles.stepUnit}>{unit}</AppText> : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} 올리기`}
        disabled={value >= max}
        onPress={() => onChange(Math.min(max, value + step))}
        style={({pressed}) => [
          styles.stepButton,
          value >= max && styles.disabled,
          pressed && styles.pressed,
        ]}
      >
        <Icon name="plus" strokeWidth={2.2} />
      </Pressable>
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
              style={[
                styles.segmentText,
                selected && styles.segmentSelectedText,
              ]}
              numberOfLines={1}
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
        {checked ? (
          <Icon
            name="check"
            size={16}
            strokeWidth={2.6}
            color={Colors.onPrimary}
          />
        ) : null}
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
  buttonLabel,
  buttonSize = 'md',
  accessibilityLabel,
  style,
}: {
  options: SelectOption[];
  value: string | undefined;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Renders the trigger as an outlined button with this label (e.g. "악보 바꾸기"). */
  buttonLabel?: string;
  /** `sm` matches a small Button next to it; `xs` matches the 파트 악보 | 내 메모 switch. */
  buttonSize?: 'xs' | 'sm' | 'md';
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find(o => o.value === value);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const {height} = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // The list stays inside the window; a longer one scrolls within it.
  const overlayInset = {
    paddingTop: Spacing.xl + insets.top,
    paddingBottom: Spacing.xl + insets.bottom,
  };
  const listMaxHeight =
    height - overlayInset.paddingTop - overlayInset.paddingBottom;
  return (
    <>
      {buttonLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? buttonLabel}
          onPress={() => setOpen(true)}
          // The xs button is drawn small, but still takes a finger-sized tap.
          hitSlop={buttonSize === 'xs' ? 6 : undefined}
          style={({pressed}) => [
            styles.selectButton,
            buttonSize === 'sm' && styles.selectButtonSmall,
            buttonSize === 'xs' && styles.selectButtonTiny,
            pressed && styles.pressed,
            style,
          ]}
        >
          <AppText
            style={[
              styles.bold,
              buttonSize === 'sm' && styles.smallText,
              buttonSize === 'xs' && styles.tinyText,
            ]}
          >
            {buttonLabel}
          </AppText>
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          onPress={() => setOpen(true)}
          style={[styles.select, style]}
        >
          <AppText muted={!current} style={styles.selectText} numberOfLines={1}>
            {current?.label ?? placeholder}
          </AppText>
          <Icon name="down" size={20} color={Colors.textSecondary} />
        </Pressable>
      )}
      <Modal
        transparent
        visible={open}
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View style={[styles.overlay, overlayInset]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="닫기"
            onPress={() => setOpen(false)}
            style={StyleSheet.absoluteFill}
          />
          <ScrollView
            ref={scrollRef}
            style={[styles.selectList, {maxHeight: listMaxHeight}]}
            contentContainerStyle={styles.selectListContent}
          >
            {options.map(option => (
              <Pressable
                key={option.value}
                accessibilityRole="menuitem"
                onPress={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                onLayout={
                  option.value === value
                    ? e =>
                        // Open with the current choice in view.
                        scrollRef.current?.scrollTo({
                          y: Math.max(0, e.nativeEvent.layout.y - Spacing.sm),
                          animated: false,
                        })
                    : undefined
                }
                style={[
                  styles.selectItem,
                  option.value === value && styles.selectItemOn,
                ]}
              >
                <AppText
                  style={option.value === value ? styles.bold : undefined}
                >
                  {option.label}
                </AppText>
                {option.value === value ? (
                  <Icon name="check" size={18} />
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

/** Minimal horizontal slider (no extra dependency). */
export type SliderMark = {
  value: number;
  label: string;
  /** Drawn as a tick on the track; tapping the label moves the slider there. */
  emphasized?: boolean;
};

export function Slider({
  min,
  max,
  value,
  onChange,
  marks,
  accessibilityLabel,
}: {
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
  /** Labels under the track at their own positions. */
  marks?: SliderMark[];
  accessibilityLabel?: string;
}) {
  const [width, setWidth] = useState(0);
  const trackRef = useRef<ComponentRef<typeof View>>(null);
  const trackLeft = useRef(0);
  const ratioOf = (v: number) => (max > min ? (v - min) / (max - min) : 0);
  const ratio = ratioOf(value);
  const apply = (x: number) => {
    if (width <= 0) return;
    const clamped = Math.min(Math.max(x, 0), width);
    onChange(Math.round(min + (clamped / width) * (max - min)));
  };
  // React Native Web can leave locationX empty; then the page position minus the
  // track's position is used.
  const update = (event: GestureResponderEvent, measure: boolean) => {
    const {locationX, pageX} = event.nativeEvent;
    if (Number.isFinite(locationX)) {
      apply(locationX);
    } else if (measure) {
      trackRef.current?.measureInWindow(x => {
        trackLeft.current = x;
        apply(pageX - x);
      });
    } else {
      apply(pageX - trackLeft.current);
    }
  };
  return (
    <View style={styles.sliderWrap}>
      <View
        ref={trackRef}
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
        onResponderGrant={event => update(event, true)}
        onResponderMove={event => update(event, false)}
      >
        <View pointerEvents="none" style={styles.sliderTrack} />
        <View
          pointerEvents="none"
          style={[styles.sliderFill, {width: ratio * width}]}
        />
        {marks
          ?.filter(mark => mark.emphasized)
          .map(mark => (
            <View
              key={`tick-${mark.value}`}
              pointerEvents="none"
              style={[
                styles.sliderTick,
                {left: ratioOf(mark.value) * width - 1},
              ]}
            />
          ))}
        <View
          pointerEvents="none"
          style={[styles.sliderThumb, {left: Math.max(0, ratio * width - 3)}]}
        />
      </View>
      {marks && width > 0 ? (
        <View style={styles.sliderMarks}>
          {marks.map(mark => {
            const x = ratioOf(mark.value) * width;
            // Labels at the ends line up with the track's ends instead of overflowing.
            const left =
              x <= 0 ? 0 : x >= width ? width - MARK_WIDTH : x - MARK_WIDTH / 2;
            const edge =
              x <= 0 ? styles.markStart : x >= width ? styles.markEnd : null;
            const label = (
              <AppText
                style={[styles.markText, mark.emphasized && styles.markTextOn]}
              >
                {mark.label}
              </AppText>
            );
            return mark.emphasized ? (
              <Pressable
                key={mark.value}
                accessibilityRole="button"
                accessibilityLabel={`${mark.label}로 맞추기`}
                hitSlop={8}
                onPress={() => onChange(mark.value)}
                style={[styles.mark, {left}, edge]}
              >
                {label}
              </Pressable>
            ) : (
              <View key={mark.value} style={[styles.mark, {left}, edge]}>
                {label}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const MARK_WIDTH = 64;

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
    // Chips sit in rows (titles, actions), so they center on the row's line.
    alignSelf: 'center',
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radius.pill,
    backgroundColor: Colors.background,
  },
  chipDark: {backgroundColor: Colors.text, borderColor: Colors.text},
  chipText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '500',
    color: Colors.textSecondary,
  },
  chipTextDark: {color: Colors.onPrimary, fontWeight: '700'},
  // Every control is at least 44 high: the iPad/phone touch target (#39).
  toggle: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: Colors.line,
    backgroundColor: Colors.background,
  },
  togglePill: {minHeight: 44, borderRadius: Radius.pill},
  toggleOn: {backgroundColor: Colors.text, borderColor: Colors.text},
  toggleDisabled: {
    backgroundColor: Colors.fieldFill,
    borderColor: Colors.fieldFill,
  },
  toggleText: {fontSize: 14, fontWeight: '500', color: Colors.text},
  toggleTextOn: {color: Colors.onPrimary, fontWeight: '700'},
  toggleTextDisabled: {color: Colors.textFaint},
  pressed: {opacity: 0.75},
  stepper: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  stepButton: {
    width: 54,
    height: 54,
    borderRadius: Radius.lg,
    backgroundColor: Colors.fieldFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: {
    minWidth: 110,
    height: 54,
    borderRadius: Radius.lg,
    backgroundColor: Colors.fieldFill,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 4,
    paddingTop: 12,
  },
  stepNumber: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: Colors.text,
  },
  stepUnit: {fontSize: 12, color: Colors.textSecondary},
  segmented: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 4,
    borderRadius: Radius.lg,
    backgroundColor: Colors.fieldFill,
  },
  segment: {
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 72,
    minHeight: 44,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
  },
  segmentSelected: {
    backgroundColor: Colors.background,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 2,
    shadowOffset: {width: 0, height: 1},
    elevation: 1,
  },
  segmentText: {fontSize: 15, fontWeight: '500', color: Colors.textSecondary},
  segmentSelectedText: {fontWeight: '700', color: Colors.text},
  tabsScroll: {flexGrow: 0, flexShrink: 1},
  tabs: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: Radius.lg,
    backgroundColor: Colors.fieldFill,
  },
  tab: {
    minHeight: 44,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
  },
  tabText: {fontSize: 14, fontWeight: '500', color: Colors.textSecondary},
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
  },
  switchLabel: {fontSize: 14, fontWeight: '600'},
  switchTrack: {
    width: 44,
    height: 26,
    borderRadius: 13,
    padding: 3,
    backgroundColor: Colors.surfaceStrong,
    justifyContent: 'center',
  },
  switchTrackOn: {backgroundColor: Colors.text},
  switchKnob: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.background,
  },
  switchKnobOn: {alignSelf: 'flex-end'},
  disabled: {opacity: 0.4},
  bold: {fontWeight: '700'},
  field: {gap: Spacing.xs},
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderColor: 'transparent',
    borderRadius: Radius.lg,
    paddingHorizontal: 14,
    fontSize: 16,
    color: Colors.text,
    backgroundColor: Colors.fieldFill,
  },
  checkboxRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  checkbox: {
    width: 24,
    height: 24,
    borderWidth: 1.5,
    borderColor: '#B4B4BA',
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
  },
  checkboxChecked: {backgroundColor: Colors.text, borderColor: Colors.text},
  select: {
    minHeight: 48,
    borderRadius: Radius.lg,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    backgroundColor: Colors.fieldFill,
  },
  selectText: {flexShrink: 1, fontSize: 16, fontWeight: '500'},
  selectButtonSmall: {minHeight: 44, paddingHorizontal: 12},
  smallText: {fontSize: 13},
  selectButtonTiny: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  tinyText: {fontSize: 13, fontWeight: '600'},
  selectButton: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: Colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
  },
  selectList: {
    flexGrow: 0,
    width: '100%',
    maxWidth: 360,
    backgroundColor: Colors.background,
    borderRadius: Radius.xl,
  },
  selectListContent: {padding: Spacing.sm},
  selectItem: {
    minHeight: 48,
    paddingHorizontal: Spacing.lg,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectItemOn: {backgroundColor: Colors.fieldFill},
  sliderWrap: {flex: 1, minWidth: 160},
  sliderHitArea: {height: 44, justifyContent: 'center'},
  sliderTick: {
    position: 'absolute',
    width: 2,
    height: 16,
    borderRadius: 1,
    backgroundColor: Colors.textSecondary,
  },
  sliderMarks: {height: 20},
  mark: {
    position: 'absolute',
    top: 0,
    width: MARK_WIDTH,
    minHeight: 44,
    alignItems: 'center',
  },
  markStart: {alignItems: 'flex-start'},
  markEnd: {alignItems: 'flex-end'},
  markText: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  markTextOn: {fontWeight: '700', color: Colors.text},
  sliderTrack: {height: 6, borderRadius: 3, backgroundColor: Colors.line},
  sliderFill: {
    position: 'absolute',
    left: 0,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.text,
  },
  sliderThumb: {
    position: 'absolute',
    width: 6,
    height: 24,
    borderRadius: 3,
    backgroundColor: Colors.text,
  },
  divider: {height: 1, backgroundColor: Colors.line},
  error: {color: Colors.danger, fontSize: 14, fontWeight: '600'},
});
