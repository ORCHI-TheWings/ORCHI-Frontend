import {Pressable, StyleSheet, View} from 'react-native';

import {Icon} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Colors} from '@/constants/theme';

/**
 * 펜슬로만: only the Apple Pencil draws, fingers scroll. Turned on by itself when a pencil
 * is first used; this turns it off (to draw with a finger) or on again.
 */
export function PencilOnlyToggle({
  on,
  onToggle,
}: {
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel="펜슬로만 그리기"
        accessibilityHint="켜면 손가락으로는 악보를 넘기고 펜슬로만 그려요"
        accessibilityState={{checked: on}}
        onPress={onToggle}
        style={({pressed}) => [
          styles.button,
          on && styles.on,
          pressed && styles.pressed,
        ]}
      >
        <Icon
          name="pen"
          size={18}
          color={on ? Colors.onPrimary : Colors.textSecondary}
        />
        <AppText
          style={[styles.label, {color: on ? Colors.onPrimary : Colors.text}]}
          numberOfLines={1}
        >
          펜슬로만
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {padding: 2},
  button: {
    width: 52,
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  on: {backgroundColor: Colors.text, borderColor: Colors.text},
  pressed: {opacity: 0.7},
  label: {fontSize: 10, lineHeight: 13, fontWeight: '600'},
});
