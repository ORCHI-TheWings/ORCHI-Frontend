import {useRef} from 'react';
import {
  GestureStateManager,
  PointerType,
  usePanGesture,
} from 'react-native-gesture-handler';

/**
 * One-finger (or Apple Pencil) drag that draws or rubs out on a page. With `pencilOnly`
 * only a pencil starts it, so fingers fall through to the score and scroll it, as in note
 * apps. `onPencil` reports that a pencil touched, so the screen can turn `pencilOnly` on.
 * With `minDistance` the touch must move that far first; a shorter touch is left as a tap
 * for the page below. Points are in the layer's own coordinates.
 */
export function useInkGesture({
  enabled,
  pencilOnly,
  minDistance = 0,
  onPencil,
  onStart,
  onMove,
  onEnd,
}: {
  enabled: boolean;
  pencilOnly: boolean;
  minDistance?: number;
  onPencil?: () => void;
  onStart: (x: number, y: number) => void;
  onMove: (x: number, y: number) => void;
  onEnd: () => void;
}) {
  // Where the touch went down, until it has moved far enough to activate.
  const start = useRef<{x: number; y: number} | null>(null);
  return usePanGesture({
    runOnJS: true,
    enabled,
    maxPointers: 1,
    minDistance,
    // With 펜슬로만 it is decided at touch-down from what touched the screen (and then how
    // far it moved); otherwise the pan starts by itself after minDistance.
    manualActivation: pencilOnly,
    onBegin: event => {
      if (event.pointerType === PointerType.STYLUS) onPencil?.();
    },
    onTouchesDown: event => {
      if (!pencilOnly) return;
      // A mouse or trackpad (iPad with a keyboard case) draws too: it never scrolls by drag.
      const pencil =
        event.pointerType === PointerType.STYLUS ||
        event.pointerType === PointerType.MOUSE;
      if (!pencil) {
        GestureStateManager.fail(event.handlerTag);
        return;
      }
      const touch = event.changedTouches[0];
      if (minDistance === 0 || !touch) {
        GestureStateManager.activate(event.handlerTag);
        return;
      }
      start.current = {x: touch.x, y: touch.y};
    },
    onTouchesMove: event => {
      if (!pencilOnly) return;
      const touch = event.allTouches[0];
      const from = start.current;
      if (!touch || !from) return;
      if (Math.hypot(touch.x - from.x, touch.y - from.y) >= minDistance) {
        start.current = null;
        GestureStateManager.activate(event.handlerTag);
      }
    },
    onTouchesUp: event => {
      if (!pencilOnly) return;
      // Lifted before moving far enough: a tap, left to the page below.
      if (start.current) {
        start.current = null;
        GestureStateManager.fail(event.handlerTag);
      }
    },
    onActivate: event => onStart(event.x, event.y),
    onUpdate: event => onMove(event.x, event.y),
    onDeactivate: () => onEnd(),
    onFinalize: () => {
      start.current = null;
    },
  });
}
