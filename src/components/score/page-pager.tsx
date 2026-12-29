import {useEffect, useRef} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {usePanGesture} from 'react-native-gesture-handler';

import {Icon, type IconName} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';

/**
 * Original pages that turn sideways instead of scrolling: the swipe and the page row under
 * the practice screen's page, also used by the original pager.
 */

const SWIPE_DISTANCE = 60;
const SWIPE_VELOCITY = 600;
/** Height of the page indicator row under the score. */
export const PAGE_INDICATOR_HEIGHT = 84;

/** A sideways swipe turns the page: left → next, right → previous. */
export function usePageSwipe(turnPage: (delta: number) => void) {
  // Gestures run on the JS thread and read the latest handler through a ref.
  const turn = useRef(turnPage);
  useEffect(() => {
    turn.current = turnPage;
  });
  return usePanGesture({
    runOnJS: true,
    activeOffsetX: [-24, 24],
    failOffsetY: [-24, 24],
    onDeactivate: event => {
      if (event.canceled) return;
      if (
        event.translationX < -SWIPE_DISTANCE ||
        event.velocityX < -SWIPE_VELOCITY
      ) {
        turn.current(1);
      } else if (
        event.translationX > SWIPE_DISTANCE ||
        event.velocityX > SWIPE_VELOCITY
      ) {
        turn.current(-1);
      }
    },
  });
}

/** ‹ ●━ ● 1 / 3쪽 › */
export function PageIndicator({
  page,
  pageCount,
  onTurn,
}: {
  page: number;
  pageCount: number;
  onTurn: (delta: number) => void;
}) {
  return (
    <View style={styles.pager}>
      <PagerButton
        name="prev"
        label="이전 쪽"
        disabled={page <= 0}
        onPress={() => onTurn(-1)}
      />
      <View style={styles.pageDots}>
        {Array.from({length: pageCount}, (_, i) => (
          <View
            key={i}
            style={[styles.pageDot, i === page && styles.pageDotOn]}
          />
        ))}
        <AppText style={styles.pageText}>
          {page + 1} / {pageCount}쪽
        </AppText>
      </View>
      <PagerButton
        name="next"
        label="다음 쪽"
        disabled={page >= pageCount - 1}
        onPress={() => onTurn(1)}
      />
    </View>
  );
}

function PagerButton({
  name,
  label,
  disabled,
  onPress,
}: {
  name: IconName;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{disabled}}
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [
        styles.button,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Icon name={name} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pager: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.lg,
  },
  pageDots: {flexDirection: 'row', alignItems: 'center', gap: 6},
  pageDot: {width: 6, height: 6, borderRadius: 3, backgroundColor: '#C8C8CC'},
  pageDotOn: {width: 18, backgroundColor: Colors.text},
  pageText: {
    marginLeft: 6,
    fontSize: 12,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  button: {
    width: 44,
    height: 44,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {opacity: 0.35},
  pressed: {opacity: 0.7},
});
