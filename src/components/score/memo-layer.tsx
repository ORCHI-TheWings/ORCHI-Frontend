import {StyleSheet, View} from 'react-native';

import {AppText} from '@/components/ui/text';
import type {Memo} from '@/score/annotations';
import {TEXT_SCALES} from '@/score/pen-style';

/**
 * Memos written where the page was tapped, over one page. Positions are divided by page
 * width, so they land in the same place at any zoom and on every screen that draws the
 * page at the same width (editor, viewer).
 */
export function MemoLayer({
  memos,
  width,
  gap,
}: {
  memos: Memo[];
  width: number;
  gap: number;
}) {
  if (memos.length === 0) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {memos.map((memo, i) => {
        if (!memo.at) return null;
        const fontSize = gap * (TEXT_SCALES[memo.size] ?? TEXT_SCALES[2]);
        return (
          <AppText
            key={`${memo.at.x}-${memo.at.y}-${i}`}
            numberOfLines={1}
            style={[
              styles.memo,
              {
                left: memo.at.x * width,
                // The tap marks the middle of the line.
                top: memo.at.y * width - fontSize * 0.65,
                fontSize,
                lineHeight: fontSize * 1.3,
                color: memo.color,
                opacity: memo.faded ? 0.35 : 1,
              },
            ]}
          >
            {memo.text}
          </AppText>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  memo: {position: 'absolute', fontWeight: '600'},
});
