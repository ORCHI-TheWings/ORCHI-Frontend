import {useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import {Button} from '@/components/ui/button';
import {Segmented, TextField} from '@/components/ui/controls';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';
import {SYMBOL_LABELS, type DynamicSymbol} from '@/score/notation';

export type Purpose = 'display' | 'evaluation';

/**
 * "지시 속성" panel shown after tapping a measure with a symbol or text tool.
 * - 개인 메모 is disabled: PRIVATE annotations exist only on the active version, not on a
 *   draft (plan.md 5.1 #19).
 * - 표시용 → Annotation (SYMBOL), 평가 기준 → MusicElement (SYMBOL). They are different
 *   resources, so the choice is made before creating (plan.md 5.1 #20).
 */
export function PropertyPanel({
  measureNumber,
  symbol,
  onApply,
  onClose,
  busy,
}: {
  measureNumber: string;
  /** null for the text tool (memo). */
  symbol: DynamicSymbol | null;
  onApply: (input: {purpose: Purpose; text: string}) => void;
  onClose: () => void;
  busy: boolean;
}) {
  const [purpose, setPurpose] = useState<Purpose>('evaluation');
  const [text, setText] = useState('');
  const isMemo = symbol === null;

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <AppText variant="bodyBold">지시 속성</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="닫기"
          onPress={onClose}
          hitSlop={10}
        >
          <AppText variant="heading">×</AppText>
        </Pressable>
      </View>
      <AppText variant="caption">
        대상: {measureNumber}마디 · {isMemo ? '텍스트' : SYMBOL_LABELS[symbol]}
      </AppText>
      {isMemo ? (
        <TextField
          value={text}
          onChangeText={setText}
          placeholder="예: 여기서부터 조금씩 크게"
          autoFocus
          accessibilityLabel="메모 내용"
        />
      ) : null}
      <Segmented
        options={[
          {value: 'private', label: '개인 메모', disabled: true},
          {value: 'shared', label: '공유 지시'},
        ]}
        value="shared"
        onChange={() => {}}
      />
      <AppText variant="caption">초안에는 개인 메모를 남길 수 없어요.</AppText>
      {!isMemo ? (
        <Segmented
          options={[
            {value: 'display', label: '표시용'},
            {value: 'evaluation', label: '평가 기준'},
          ]}
          value={purpose}
          onChange={setPurpose}
        />
      ) : null}
      <Button
        label="적용"
        variant="primary"
        size="sm"
        onPress={() => onApply({purpose, text: text.trim()})}
        disabled={isMemo && text.trim().length === 0}
        loading={busy}
        style={styles.apply}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    width: 240,
    padding: Spacing.lg,
    gap: Spacing.sm,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.sm,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: {width: 0, height: 2},
    elevation: 4,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  apply: {alignSelf: 'flex-end'},
});
