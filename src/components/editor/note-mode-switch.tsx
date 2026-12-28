import {Pressable, StyleSheet, View} from 'react-native';

import {AppText} from '@/components/ui/text';
import {Colors, Radius} from '@/constants/theme';

export type NoteMode = 'part' | 'mine';

const OPTIONS: {value: NoteMode; label: string}[] = [
  {value: 'part', label: '파트 악보'},
  {value: 'mine', label: '내 메모'},
];

/**
 * 파트 악보 (what everyone in the part sees, saved with 저장) or 내 메모 (only mine, saved as
 * I write). Small, with no icons, so it does not compete with the score.
 */
export function NoteModeSwitch({
  value,
  onChange,
  mineDisabled,
}: {
  value: NoteMode;
  onChange: (mode: NoteMode) => void;
  /** Why 내 메모 cannot be used now, if it cannot. */
  mineDisabled?: string;
}) {
  return (
    <View style={styles.track} accessibilityRole="radiogroup">
      {OPTIONS.map(option => {
        const selected = value === option.value;
        const disabled = option.value === 'mine' && !!mineDisabled;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{selected, disabled}}
            accessibilityHint={disabled ? mineDisabled : undefined}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            hitSlop={{top: 8, bottom: 8}}
            style={({pressed}) => [
              styles.option,
              selected && styles.optionOn,
              pressed && styles.pressed,
            ]}
          >
            <AppText
              style={[
                styles.label,
                selected && styles.labelOn,
                disabled && styles.labelOff,
              ]}
            >
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: 2,
    borderRadius: Radius.md,
    backgroundColor: Colors.sidebar,
  },
  option: {
    height: 28,
    paddingHorizontal: 12,
    borderRadius: Radius.md - 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionOn: {
    backgroundColor: Colors.background,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 2,
    shadowOffset: {width: 0, height: 1},
    elevation: 1,
  },
  pressed: {opacity: 0.7},
  label: {fontSize: 13, fontWeight: '600', color: Colors.textSecondary},
  labelOn: {color: Colors.text},
  labelOff: {color: Colors.textFaint},
});
