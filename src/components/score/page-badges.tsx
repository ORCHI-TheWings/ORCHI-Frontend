import {useEffect, useRef, useState} from 'react';
import {Animated, Pressable, StyleSheet} from 'react-native';

import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';

/** How long the page number stays after the page changes. */
const PAGE_BADGE_MS = 1500;

/** Shows the page number for a moment; `flash` shows it again. */
export function usePageBadge() {
  const [visible, setVisible] = useState(false);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (hide.current) clearTimeout(hide.current);
    },
    [],
  );
  const flash = () => {
    setVisible(true);
    if (hide.current) clearTimeout(hide.current);
    hide.current = setTimeout(() => setVisible(false), PAGE_BADGE_MS);
  };
  return {visible, flash};
}

/** "3 / 12" at the bottom centre; tapping it opens the page thumbnails. */
export function PageBadge({
  visible,
  label,
  onPress,
}: {
  visible: boolean;
  label: string;
  onPress: () => void;
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const animation = Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: visible ? 120 : 300,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [visible, opacity]);
  return (
    <Animated.View
      style={[styles.pageBadge, {opacity}]}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}쪽, 눌러서 쪽 고르기`}
        onPress={onPress}
        style={styles.badgeButton}
        hitSlop={8}
      >
        <AppText style={styles.badgeText}>{label}</AppText>
      </Pressable>
    </Animated.View>
  );
}

/** "150%" while pinching; when zoomed, tapping it goes back to the whole page. */
export function ZoomBadge({
  zoom,
  pinchScale,
  onReset,
}: {
  zoom: number;
  pinchScale: Animated.Value;
  onReset: () => void;
}) {
  const [live, setLive] = useState<number | null>(null);
  useEffect(() => {
    const id = pinchScale.addListener(({value}) =>
      setLive(value === 1 ? null : value),
    );
    return () => pinchScale.removeListener(id);
  }, [pinchScale]);
  const percent = Math.round(zoom * (live ?? 1) * 100);
  if (live === null && zoom === 1) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`확대 ${percent}%, 눌러서 쪽 전체 보기`}
      disabled={live !== null}
      onPress={onReset}
      style={styles.zoomBadge}
    >
      <AppText style={styles.badgeText}>{percent}%</AppText>
      {live === null ? (
        <AppText style={styles.zoomHint}>· 쪽 맞춤</AppText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pageBadge: {
    position: 'absolute',
    bottom: Spacing.lg,
    alignSelf: 'center',
  },
  badgeButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(17,17,17,0.82)',
  },
  zoomBadge: {
    position: 'absolute',
    right: Spacing.lg,
    bottom: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(17,17,17,0.82)',
  },
  badgeText: {
    color: Colors.onPrimary,
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  zoomHint: {color: Colors.onPrimary, fontSize: 13},
});
