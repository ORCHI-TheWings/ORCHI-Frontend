import {useRef} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import {AppText} from '@/components/ui/text';
import type {Memo} from '@/score/annotations';
import {MEMO_LINE, memoFontSize, type MemoBox} from '@/score/memo-box';
import {TEXT_SCALES} from '@/score/pen-style';

/** Two taps on the same memo within this time select it. */
const DOUBLE_TAP_MS = 350;

/** A memo's box in page pixels: its own, or one around the middle of an older tap. */
export function memoBoxOf(memo: Memo, width: number, gap: number): MemoBox {
  const at = memo.at ?? {x: 0, y: 0};
  if (memo.at?.h) {
    return {x: at.x * width, y: at.y * width, h: memo.at.h * width};
  }
  const h = gap * (TEXT_SCALES[memo.size] ?? TEXT_SCALES[2]) * MEMO_LINE;
  return {x: at.x * width, y: at.y * width - h / 2, h};
}

/**
 * Memos written on the page, over one page. Positions are divided by page width, so they
 * land in the same place at any zoom and on every screen that draws the page at the same
 * width (editor, viewer). With `onSelect`, memos it allows can be double-tapped to move or
 * resize them.
 */
export function MemoLayer({
  memos,
  width,
  gap,
  canSelect,
  onSelect,
  hiddenId,
}: {
  memos: Memo[];
  width: number;
  gap: number;
  canSelect?: (memo: Memo) => boolean;
  onSelect?: (memo: Memo) => void;
  /** The memo being moved or resized: drawn by its edit box instead. */
  hiddenId?: string | null;
}) {
  const lastTap = useRef<{id: string; at: number} | null>(null);
  if (memos.length === 0) return null;
  const selectable = (memo: Memo) =>
    Boolean(onSelect && memo.annotationId && (canSelect?.(memo) ?? true));
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {memos.map((memo, i) => {
        if (!memo.at || memo.annotationId === hiddenId) return null;
        const box = memoBoxOf(memo, width, gap);
        const text = (
          <AppText
            numberOfLines={1}
            style={[
              styles.memo,
              {
                fontSize: memoFontSize(box.h),
                lineHeight: box.h,
                color: memo.color,
                opacity: memo.faded ? 0.35 : 1,
              },
            ]}
          >
            {memo.text}
          </AppText>
        );
        const position = {left: box.x, top: box.y};
        const key = memo.annotationId ?? `${box.x}-${box.y}-${i}`;
        if (!selectable(memo)) {
          return (
            <View
              key={key}
              pointerEvents="none"
              style={[styles.place, position]}
            >
              {text}
            </View>
          );
        }
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={`메모 ${memo.text}`}
            accessibilityHint="두 번 누르면 옮기거나 크기를 바꿀 수 있어요"
            onPress={() => {
              const id = memo.annotationId ?? '';
              const now = Date.now();
              const last = lastTap.current;
              if (last && last.id === id && now - last.at < DOUBLE_TAP_MS) {
                lastTap.current = null;
                onSelect?.(memo);
              } else {
                lastTap.current = {id, at: now};
              }
            }}
            style={[styles.place, position]}
          >
            {text}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  place: {position: 'absolute'},
  memo: {fontWeight: '600'},
});
