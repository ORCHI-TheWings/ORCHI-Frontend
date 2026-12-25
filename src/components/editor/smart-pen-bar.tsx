import {StyleSheet, View} from 'react-native';

import {Button} from '@/components/ui/button';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';

/**
 * Asks what to do with smart pen strokes: apply the reading, keep them as plain handwriting,
 * or throw them away. Floats over the top of the score so that the tool bar and the footer
 * never cover it.
 */
export function SmartPenBar({
  message,
  acceptLabel,
  keepLabel,
  busy,
  onAccept,
  onKeep,
  onDiscard,
}: {
  message: string;
  /** Applies the reading; absent when there is nothing to apply. */
  acceptLabel?: string;
  /** Saves the strokes as plain handwriting. */
  keepLabel: string;
  /** A change is being saved. */
  busy: boolean;
  onAccept?: () => void;
  onKeep: () => void;
  onDiscard: () => void;
}) {
  return (
    <View style={styles.bar} accessibilityRole="alert">
      <AppText style={styles.message}>{message}</AppText>
      <View style={styles.actions}>
        {acceptLabel && onAccept ? (
          <Button
            label={acceptLabel}
            variant="primary"
            onPress={onAccept}
            loading={busy}
            disabled={busy}
          />
        ) : null}
        <Button label={keepLabel} onPress={onKeep} disabled={busy} />
        <Button label="버리기" onPress={onDiscard} disabled={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    top: Spacing.lg,
    alignSelf: 'center',
    maxWidth: '92%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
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
  message: {flexShrink: 1},
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm},
});
