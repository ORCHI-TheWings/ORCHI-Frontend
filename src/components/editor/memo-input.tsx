import {useState} from 'react';
import {Pressable, StyleSheet, TextInput, View} from 'react-native';

import {Button} from '@/components/ui/button';
import {Icon} from '@/components/ui/icon';
import {Colors, Radius, Spacing} from '@/constants/theme';

const BOX_WIDTH = 280;

/**
 * Short text on the score ("숨", "활 바꿈", "3번 손가락"), typed where the page was tapped.
 * `x`/`y` are relative to the page sheet.
 */
export function MemoInput({
  x,
  y,
  pageWidth,
  onSubmit,
  onClose,
  busy,
}: {
  x: number;
  y: number;
  pageWidth: number;
  onSubmit: (text: string) => void;
  onClose: () => void;
  busy: boolean;
}) {
  const [text, setText] = useState('');
  const trimmed = text.trim();
  const left = Math.max(8, Math.min(x - 24, pageWidth - BOX_WIDTH - 8));
  const submit = () => {
    if (trimmed) onSubmit(trimmed);
  };

  return (
    <View style={[styles.box, {left, top: y + 14}]}>
      <TextInput
        value={text}
        onChangeText={setText}
        onSubmitEditing={submit}
        placeholder="예: 숨, 활 바꿈"
        placeholderTextColor={Colors.textSecondary}
        autoFocus
        returnKeyType="done"
        accessibilityLabel="악보에 적을 글자"
        style={styles.input}
      />
      <Button
        label="추가"
        size="sm"
        variant="primary"
        onPress={submit}
        disabled={!trimmed}
        loading={busy}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="닫기"
        onPress={onClose}
        hitSlop={8}
        style={({pressed}) => [styles.close, pressed && styles.pressed]}
      >
        <Icon name="close" size={18} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    position: 'absolute',
    width: BOX_WIDTH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    padding: 6,
    borderRadius: Radius.lg,
    backgroundColor: Colors.background,
    borderWidth: 1.5,
    borderColor: Colors.text,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: {width: 0, height: 2},
    elevation: 4,
  },
  input: {
    flex: 1,
    height: 36,
    paddingHorizontal: Spacing.sm,
    fontSize: 15,
    color: Colors.text,
  },
  close: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {opacity: 0.7},
});
