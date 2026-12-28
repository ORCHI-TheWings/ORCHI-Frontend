import {useEffect, useRef, useState} from 'react';
import {Animated, StyleSheet} from 'react-native';

import {AppText} from '@/components/ui/text';
import {Colors, Radius} from '@/constants/theme';

/**
 * The page a third of the way down the screen while scrolling, or null a moment after the
 * scroll stops. `pageTops` are the pages' tops inside the scrolled content, below `offsetTop`.
 */
export function useScrollPage(
  pageTops: Record<number, number>,
  pageCount: number,
  viewportHeight: number,
  offsetTop: number,
) {
  const [page, setPage] = useState<number | null>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (hide.current) clearTimeout(hide.current);
    },
    [],
  );
  const onScroll = (y: number) => {
    const probe = y + viewportHeight / 3 - offsetTop;
    let current = 0;
    for (let i = 0; i < pageCount; i++) {
      const top = pageTops[i];
      if (top !== undefined && top <= probe) current = i;
    }
    setPage(current);
    if (hide.current) clearTimeout(hide.current);
    hide.current = setTimeout(() => setPage(null), 1200);
  };
  return {page, onScroll};
}

/** "2 / 3쪽" at the bottom centre, faded in while scrolling and out after. */
export function ScrollPageBadge({
  page,
  pageCount,
  bottom,
}: {
  page: number | null;
  pageCount: number;
  bottom: number;
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState(0);
  const visible = page !== null;
  useEffect(() => {
    const animation = Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: visible ? 120 : 300,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [visible, opacity]);
  if (page !== null && page !== shown) setShown(page);
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.badge, {bottom, opacity}]}
      accessibilityLiveRegion="polite"
    >
      <AppText style={styles.text}>
        {shown + 1} / {pageCount}쪽
      </AppText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(17,17,17,0.82)',
  },
  text: {
    color: Colors.onPrimary,
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
