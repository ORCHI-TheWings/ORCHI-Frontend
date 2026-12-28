import {Pressable, StyleSheet, View} from 'react-native';

import {Button} from '@/components/ui/button';
import {Icon, type IconName} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Colors, JudgmentColors, Radius, Spacing} from '@/constants/theme';

/**
 * Uncertain notes are never hidden (READ-008): while any are left this bar floats at the
 * bottom of the score. Folded it shows how many and offers to check them one by one; while
 * checking it steps through them: "? 1/3 이 음표가 맞나요? [맞아요] [고치기] ›".
 */
export function RecognitionCheckBar({
  total,
  position,
  bottom,
  where,
  onStart,
  onConfirmAll,
  onConfirm,
  onFix,
  onStep,
  onStop,
}: {
  total: number;
  /** Space below the bar, so a tool bar docked at the bottom stays clear. */
  bottom: number;
  /** Index of the note being checked, or null while folded. */
  position: number | null;
  /** The note being checked, e.g. "12마디 A4". */
  where: string;
  onStart: () => void;
  onConfirmAll: () => void;
  onConfirm: () => void;
  onFix: () => void;
  onStep: (delta: 1 | -1) => void;
  onStop: () => void;
}) {
  if (position === null) {
    return (
      <View style={[styles.bar, {bottom}]} accessibilityLiveRegion="polite">
        <Badge />
        <AppText style={styles.message}>확인할 음표가 {total}개 있어요</AppText>
        <Button
          label="하나씩 확인"
          size="sm"
          variant="primary"
          onPress={onStart}
        />
        <Button label="모두 맞아요" size="sm" onPress={onConfirmAll} />
      </View>
    );
  }
  return (
    <View style={[styles.bar, {bottom}]} accessibilityLiveRegion="polite">
      <Badge />
      <AppText style={styles.count}>
        {position + 1}/{total}
      </AppText>
      <AppText style={styles.message}>{where} 음표가 맞나요?</AppText>
      <Button label="맞아요" size="sm" variant="primary" onPress={onConfirm} />
      <Button label="고치기" size="sm" onPress={onFix} />
      {total > 1 ? (
        <>
          <StepButton
            icon="prev"
            label="이전 음표"
            onPress={() => onStep(-1)}
          />
          <StepButton icon="next" label="다음 음표" onPress={() => onStep(1)} />
        </>
      ) : null}
      <StepButton icon="close" label="확인 그만하기" onPress={onStop} />
    </View>
  );
}

function Badge() {
  return (
    <View style={styles.badge}>
      <AppText style={styles.badgeText}>?</AppText>
    </View>
  );
}

function StepButton({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({pressed}) => [styles.step, pressed && styles.pressed]}
    >
      <Icon name={icon} size={18} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '92%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.background,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 6,
    shadowOffset: {width: 0, height: 2},
    elevation: 4,
  },
  badge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: JudgmentColors.uncertain,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: JudgmentColors.uncertain,
  },
  count: {fontWeight: '700', fontVariant: ['tabular-nums']},
  message: {flexShrink: 1},
  step: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
  },
  pressed: {opacity: 0.6},
});
