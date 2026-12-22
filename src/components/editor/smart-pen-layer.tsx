import {useEffect, useRef, useState} from 'react';
import {type GestureResponderEvent, StyleSheet, View} from 'react-native';
import Svg, {Path} from 'react-native-svg';

import {pathOf} from '@/components/editor/stroke-layer';

/** Quiet time after the last stroke before the strokes are read as one mark. */
export const SMART_PEN_PAUSE_MS = 700;

/** Blue while the strokes wait to be read, to tell them from saved (black) pen strokes. */
const WAITING_INK = '#2E5E9E';

type Points = [number, number][];

/**
 * Smart pen input over one page. Strokes drawn without a pause longer than
 * SMART_PEN_PAUSE_MS form one group, since a mark such as "mf" or a hairpin can take several
 * strokes; the group is then handed to `onInk` and cleared here. Points are divided by the
 * page width, like StrokeLayer, so the group can be saved as plain strokes.
 *
 * `held` strokes are groups already handed over that still wait for the user to accept the
 * reading or for a save; they stay drawn, and no new strokes are taken while `paused`.
 */
export function SmartPenLayer({
  width,
  height,
  active,
  paused,
  held,
  onInk,
}: {
  width: number;
  height: number;
  /** The smart pen is the selected tool. */
  active: boolean;
  paused: boolean;
  held: Points[];
  onInk: (strokes: Points[]) => void;
}) {
  const [current, setCurrent] = useState<Points>([]);
  const [pending, setPending] = useState<Points[]>([]);
  const currentRef = useRef<Points>([]);
  const pendingRef = useRef<Points[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onInkRef = useRef(onInk);
  useEffect(() => {
    onInkRef.current = onInk;
  }, [onInk]);

  /** Hands the group over now. */
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const strokes = pendingRef.current;
    pendingRef.current = [];
    setPending([]);
    if (strokes.length > 0) onInkRef.current(strokes);
  };
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });

  // Choosing another tool ends the group at once instead of dropping it.
  useEffect(() => {
    if (!active) flushRef.current();
  }, [active]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const point = (event: GestureResponderEvent): [number, number] => [
    Math.round((event.nativeEvent.locationX / width) * 10000) / 10000,
    Math.round((event.nativeEvent.locationY / width) * 10000) / 10000,
  ];

  const extend = (event: GestureResponderEvent) => {
    currentRef.current = [...currentRef.current, point(event)];
    setCurrent(currentRef.current);
  };

  /** The finger or pen left, or the touch was taken away (a second finger started a pan). */
  const endStroke = () => {
    if (currentRef.current.length > 1) {
      pendingRef.current = [...pendingRef.current, currentRef.current];
      setPending(pendingRef.current);
    }
    currentRef.current = [];
    setCurrent([]);
    if (pendingRef.current.length > 0) {
      timer.current = setTimeout(flush, SMART_PEN_PAUSE_MS);
    }
  };

  const capturing = active && !paused;

  return (
    <View
      style={[StyleSheet.absoluteFill, {width, height}]}
      pointerEvents={capturing ? 'auto' : 'none'}
      accessibilityLabel="악상 펜으로 쓰는 영역"
      onStartShouldSetResponder={() => capturing}
      onMoveShouldSetResponder={() => capturing}
      onResponderTerminationRequest={() => false}
      onResponderGrant={event => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        currentRef.current = [];
        extend(event);
      }}
      onResponderMove={extend}
      onResponderRelease={endStroke}
      onResponderTerminate={endStroke}
    >
      <Svg width={width} height={height} pointerEvents="none">
        {[...held, ...pending, current].map((points, i) =>
          points.length > 1 ? (
            <Path
              key={i}
              d={pathOf(points, width)}
              stroke={WAITING_INK}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ) : null,
        )}
      </Svg>
    </View>
  );
}
