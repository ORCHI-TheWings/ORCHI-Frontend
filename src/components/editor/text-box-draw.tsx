import {useRef, useState, type ReactNode} from 'react';
import {StyleSheet, View} from 'react-native';
import {GestureDetector} from 'react-native-gesture-handler';

import {useInkGesture} from '@/components/editor/ink-gesture';
import {Colors} from '@/constants/theme';

type Rect = {x: number; y: number; width: number; height: number};

const rectOf = (a: {x: number; y: number}, b: {x: number; y: number}) => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(b.x - a.x),
  height: Math.abs(b.y - a.y),
});

/**
 * With the text tool, dragging over the page draws the box a memo is written in: its height
 * sets the letter size. A tap is left to the page below (a memo at the default size).
 */
export function TextBoxDraw({
  enabled,
  pencilOnly,
  onPencil,
  onStart,
  onBox,
  children,
}: {
  enabled: boolean;
  pencilOnly: boolean;
  onPencil?: () => void;
  /** A box has started: the tap that may follow its lift is not a tap. */
  onStart?: () => void;
  onBox: (rect: Rect) => void;
  children: ReactNode;
}) {
  const start = useRef<{x: number; y: number} | null>(null);
  const [rect, setRectState] = useState<Rect | null>(null);
  const latest = useRef<Rect | null>(null);
  const setRect = (next: Rect | null) => {
    latest.current = next;
    setRectState(next);
  };
  const draw = useInkGesture({
    enabled,
    pencilOnly,
    minDistance: 6,
    onPencil,
    onStart: (x, y) => {
      onStart?.();
      start.current = {x, y};
      setRect({x, y, width: 0, height: 0});
    },
    onMove: (x, y) => {
      if (start.current) setRect(rectOf(start.current, {x, y}));
    },
    onEnd: () => {
      start.current = null;
      const drawn = latest.current;
      setRect(null);
      if (drawn) onBox(drawn);
    },
  });
  return (
    <GestureDetector gesture={draw}>
      <View>
        {children}
        {rect && enabled ? (
          <View
            pointerEvents="none"
            style={[
              styles.rect,
              {
                left: rect.x,
                top: rect.y,
                width: rect.width,
                height: rect.height,
              },
            ]}
          />
        ) : null}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  rect: {
    position: 'absolute',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.text,
    borderRadius: 4,
  },
});
