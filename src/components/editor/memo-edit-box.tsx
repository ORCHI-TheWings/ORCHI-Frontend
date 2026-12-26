import {useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {GestureDetector, usePanGesture} from 'react-native-gesture-handler';

import {AppText} from '@/components/ui/text';
import {Colors} from '@/constants/theme';
import {memoFontSize, type MemoBox} from '@/score/memo-box';

const HANDLE = 22;

/**
 * A selected memo (double-tapped): drag it to move it, drag the corner handle to make the
 * letters bigger or smaller. Each drag is one change, reported when the finger lifts.
 */
export function MemoEditBox({
  text,
  color,
  box,
  minHeight,
  onChange,
}: {
  text: string;
  color: string;
  box: MemoBox;
  minHeight: number;
  onChange: (box: MemoBox) => void;
}) {
  // The box while a drag is going on; null shows `box` as given.
  const [live, setLive] = useState<MemoBox | null>(null);
  const shown = live ?? box;

  const move = usePanGesture({
    runOnJS: true,
    minDistance: 2,
    onUpdate: event =>
      setLive({
        ...box,
        x: box.x + event.translationX,
        y: box.y + event.translationY,
      }),
    onDeactivate: event => {
      if (!event.canceled) {
        onChange({
          ...box,
          x: box.x + event.translationX,
          y: box.y + event.translationY,
        });
      }
    },
    onFinalize: () => setLive(null),
  });
  const heightAfter = (dx: number, dy: number) =>
    // The corner follows the finger: whichever way it moved more sets the new size.
    Math.max(minHeight, box.h + Math.max(dy, dx / Math.max(1, text.length)));
  const resize = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onUpdate: event =>
      setLive({...box, h: heightAfter(event.translationX, event.translationY)}),
    onDeactivate: event => {
      if (!event.canceled) {
        onChange({
          ...box,
          h: heightAfter(event.translationX, event.translationY),
        });
      }
    },
    onFinalize: () => setLive(null),
  });

  return (
    <View
      style={[styles.box, {left: shown.x - 4, top: shown.y - 2}]}
      accessibilityLabel={`선택한 메모 ${text}`}
      accessibilityHint="끌어서 옮기고, 모서리 손잡이를 끌어서 크기를 바꿔요"
    >
      <GestureDetector gesture={move}>
        <View style={styles.body}>
          <AppText
            numberOfLines={1}
            style={[
              styles.text,
              {fontSize: memoFontSize(shown.h), lineHeight: shown.h, color},
            ]}
          >
            {text}
          </AppText>
        </View>
      </GestureDetector>
      <GestureDetector gesture={resize}>
        <View
          style={styles.handleHit}
          accessible
          accessibilityLabel="메모 크기 바꾸기"
        >
          <View style={styles.handle} />
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    position: 'absolute',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.text,
    borderRadius: 4,
  },
  body: {paddingHorizontal: 3, paddingVertical: 1},
  text: {fontWeight: '600'},
  handleHit: {
    position: 'absolute',
    right: -HANDLE,
    bottom: -HANDLE,
    width: HANDLE * 2,
    height: HANDLE * 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: HANDLE / 1.6,
    height: HANDLE / 1.6,
    borderRadius: HANDLE,
    backgroundColor: Colors.background,
    borderWidth: 2,
    borderColor: Colors.text,
  },
});
