import {useEffect, useRef} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import {AppText} from '@/components/ui/text';
import {Colors} from '@/constants/theme';

const TOAST_MS = 5000;

/**
 * 펜슬로만: only the Apple Pencil draws, fingers scroll. A switch at the end of the tool
 * bar; it turns on by itself when a pencil is first used, and this turns it off or on.
 */
export function PencilOnlyToggle({
  on,
  onToggle,
}: {
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel="펜슬로만 그리기"
      accessibilityHint="켜면 손가락으로는 악보를 넘기고 펜슬로만 그려요"
      accessibilityState={{checked: on}}
      onPress={onToggle}
      hitSlop={6}
      style={({pressed}) => [styles.wrap, pressed && styles.pressed]}
    >
      <View style={[styles.track, on && styles.trackOn]}>
        <View style={[styles.knob, on && styles.knobOn]} />
      </View>
    </Pressable>
  );
}

/** Shown once, when 펜슬로만 turns on by itself: "펜슬로만 그리기를 켰어요 [끄기]". */
export function PencilOnlyToast({
  onTurnOff,
  onDismiss,
  bottom,
}: {
  onTurnOff: () => void;
  onDismiss: () => void;
  bottom: number;
}) {
  // Hides itself after a while; the timer starts once, however often the parent renders.
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  });
  useEffect(() => {
    const id = setTimeout(() => dismiss.current(), TOAST_MS);
    return () => clearTimeout(id);
  }, []);
  return (
    <View
      style={[styles.toastRow, {bottom}]}
      pointerEvents="box-none"
      accessibilityLiveRegion="polite"
    >
      <View style={styles.toast}>
        <AppText style={styles.toastText}>펜슬로만 그리기를 켰어요</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="펜슬로만 그리기 끄기"
          onPress={onTurnOff}
          style={({pressed}) => [styles.toastButton, pressed && styles.pressed]}
        >
          <AppText style={styles.toastText}>끄기</AppText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    minWidth: 60,
    minHeight: 48,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {opacity: 0.7},
  track: {
    width: 46,
    height: 28,
    borderRadius: 14,
    padding: 3,
    backgroundColor: Colors.line,
  },
  trackOn: {backgroundColor: Colors.text},
  knob: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.background,
  },
  knobOn: {transform: [{translateX: 18}]},
  toastRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(17,17,17,0.9)',
  },
  toastText: {color: Colors.onPrimary, fontSize: 14, fontWeight: '700'},
  toastButton: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
});
