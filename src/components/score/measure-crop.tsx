import {Image} from 'expo-image';
import {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import type {Schemas} from '@/api/client';
import {
  JudgmentMarks,
  type JudgedNote,
} from '@/components/score/original-marks';
import type {SheetSize} from '@/components/score/original-sheet';
import type {MeasureBadge, NoteMark} from '@/components/score/score-marks';
import {AppText} from '@/components/ui/text';
import {Colors} from '@/constants/theme';
import {
  elementCenter,
  rowGap,
  screenBoxes,
  staffRows,
} from '@/score/original-geometry';
import type {MeasureBox, Sheet} from '@/score/sheets';

/** Staff line spacing of the cut-out on screen, at most. */
const CROP_GAP = 8;

/**
 * A measure cut out of its original page, with the measure before and after it on the same
 * line, and the practice marks over it: what the result screen shows for a problem measure.
 */
export function MeasureCrop({
  sheet,
  boxes,
  measureId,
  width,
  elements,
  badges,
  noteMarks,
}: {
  sheet: Sheet;
  /** Measure boxes of the part, in pixels of their pages. */
  boxes: MeasureBox[];
  measureId: string;
  width: number;
  elements: Schemas['MusicElement'][];
  badges: Record<string, MeasureBadge>;
  noteMarks: Record<string, NoteMark>;
}) {
  const [size, setSize] = useState<SheetSize | null>(null);
  // The line the measure is on, in the page's own pixels.
  const rows = staffRows(screenBoxes(boxes, sheet.key, 1));
  const row = rows.find(r => r.some(b => b.measure.measureId === measureId));
  const index = row?.findIndex(b => b.measure.measureId === measureId) ?? -1;
  if (!row || index < 0) {
    return <AppText variant="caption">이 마디의 위치를 찾지 못했어요.</AppText>;
  }
  // The measure with its neighbours on the line, more when they are narrow.
  const shown = row.slice(Math.max(0, index - 1), index + 2);
  const gap = rowGap(row);
  // Room above for the badges and below for what is written under the staff.
  let left = Math.max(0, shown[0].x - gap * 2);
  let right = Math.max(...shown.map(b => b.x + b.width)) + gap * 2;
  // Not larger than the staff is read at (a staff space of about 8 pt): narrow measures
  // show more of their line instead of filling the width with a few notes.
  const widest = (width * gap) / CROP_GAP;
  if (right - left < widest) {
    const target = row[index];
    const middle = target.x + target.width / 2;
    const pageWidth = size?.width ?? Infinity;
    left = Math.max(0, Math.min(middle - widest / 2, pageWidth - widest));
    right = left + widest;
  }
  const top = Math.max(0, Math.min(...shown.map(b => b.y)) - gap * 5);
  const bottom = Math.max(...shown.map(b => b.y + b.height)) + gap * 4;
  const scale = width / (right - left);
  const height = (bottom - top) * scale;
  const onScreen = shown.map(b => ({
    ...b,
    x: (b.x - left) * scale,
    y: (b.y - top) * scale,
    width: b.width * scale,
    height: b.height * scale,
  }));
  const notes: JudgedNote[] = [];
  for (const element of elements) {
    const mark = noteMarks[element.elementId];
    const center = mark ? elementCenter(element, sheet, 1) : null;
    if (mark && center) {
      notes.push({
        elementId: element.elementId,
        x: (center.x - left) * scale,
        y: (center.y - top) * scale,
        mark,
      });
    }
  }
  return (
    <View
      style={[styles.crop, {width, height}]}
      accessibilityRole="image"
      accessibilityLabel={`${row[index].measure.displayNumber}마디 원본`}
    >
      <Image
        source={{uri: sheet.file.downloadUrl}}
        onLoad={event => {
          const {width: w, height: h} = event.source;
          if (w > 0 && h > 0) setSize({width: w, height: h});
        }}
        style={
          size
            ? {
                position: 'absolute',
                left: -left * scale,
                top: -top * scale,
                width: size.width * scale,
                height: size.height * scale,
              }
            : styles.loading
        }
        contentFit="fill"
      />
      {size ? (
        <JudgmentMarks
          width={width}
          height={height}
          boxes={onScreen}
          gap={gap * scale}
          highlightMeasureId={measureId}
          badges={badges}
          notes={notes}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  crop: {overflow: 'hidden', backgroundColor: Colors.background},
  // Read once at any size to learn the page's size; hidden until then.
  loading: {position: 'absolute', width: 4, height: 4, opacity: 0},
});
