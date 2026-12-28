import {memo, type ReactElement} from 'react';
import {StyleSheet} from 'react-native';
import Svg, {
  ClipPath,
  Defs,
  Ellipse,
  G,
  Line,
  Rect,
  Text as SvgText,
} from 'react-native-svg';

import {SymbolMark} from '@/components/score/staff-system';
import {JudgmentColors} from '@/constants/theme';
import type {RowLayout} from '@/score/original-geometry';
import type {PenSymbol} from '@/score/pen/interpret';
import {INK} from '@/score/pen-style';
import type {UncertainSpot} from '@/score/uncertain-notes';

/** A note the recognizer was unsure of, drawn on the original: the middle of its glyph. */
export type UncertainRing = {spot: UncertainSpot; cx: number; cy: number};

/**
 * What the editor adds over one page of the originals, in screen pixels: symbols put in with
 * the smart pen (the printed ones are on the page already), excluded measures hatched, the
 * measure being checked framed, and a ring with "?" on each uncertain note.
 */
function OriginalMarksImpl({
  width,
  height,
  rows,
  symbols,
  selectedMeasureId,
  uncertain,
}: {
  width: number;
  height: number;
  rows: RowLayout[];
  /** Symbols to draw under each measure, by measureId. */
  symbols: Record<string, PenSymbol[] | undefined>;
  selectedMeasureId: string | null;
  uncertain: UncertainRing[];
}) {
  const nodes: ReactElement[] = [];
  for (const layout of rows) {
    const {geometry, gap} = layout;
    layout.row.forEach((box, index) => {
      const {measure} = box;
      const drawn = symbols[measure.measureId] ?? [];
      geometry.symbolSlots(index, drawn).forEach((slot, i) => {
        // A centered symbol's x is its middle; a hairpin's is its start.
        const start = layout.toSheet(index, {x: slot.x, y: geometry.symbolY});
        const end = layout.toSheet(index, {
          x: slot.x + slot.width,
          y: geometry.symbolY,
        });
        nodes.push(
          <SymbolMark
            key={`${measure.measureId}-sym-${i}`}
            symbol={drawn[i].symbol}
            x={start.x}
            y={start.y}
            gap={gap}
            width={Math.max(gap, end.x - start.x)}
            centered={slot.centered}
          />,
        );
      });
      if (measure.isExcluded) {
        const clipId = `clip-${measure.measureId}`;
        const top = box.y - gap * 2;
        const h = box.height + gap * 4;
        const hatch: ReactElement[] = [];
        for (let d = -h; d < box.width; d += gap * 0.9) {
          hatch.push(
            <Line
              key={`h-${d}`}
              x1={box.x + d}
              y1={top + h}
              x2={box.x + d + h}
              y2={top}
              stroke="#777777"
              strokeWidth={0.6}
            />,
          );
        }
        nodes.push(
          <G key={`ex-${measure.measureId}`}>
            <Defs>
              <ClipPath id={clipId}>
                <Rect x={box.x} y={top} width={box.width} height={h} />
              </ClipPath>
            </Defs>
            <Rect
              x={box.x}
              y={top}
              width={box.width}
              height={h}
              fill="rgba(255,255,255,0.55)"
              stroke="#777777"
              strokeWidth={0.6}
            />
            <G clipPath={`url(#${clipId})`}>{hatch}</G>
          </G>,
        );
      }
      if (measure.measureId === selectedMeasureId) {
        nodes.push(
          <Rect
            key={`sel-${measure.measureId}`}
            x={box.x}
            y={box.y - gap * 3}
            width={box.width}
            height={box.height + gap * 6}
            fill="none"
            stroke={INK}
            strokeWidth={1}
            strokeDasharray="4 3"
          />,
        );
      }
    });
  }
  const gapOf = (y: number) =>
    rows.reduce(
      (best, r) =>
        Math.abs(r.middle - y) < Math.abs(best.middle - y) ? r : best,
      rows[0],
    )?.gap ?? 6;
  for (const {spot, cx, cy} of uncertain) {
    const gap = gapOf(cy);
    const color = JudgmentColors.uncertain;
    nodes.push(
      <Ellipse
        key={`${spot.element.elementId}-ring`}
        cx={cx}
        cy={cy}
        rx={gap * 1.35}
        ry={gap * 1.35}
        fill="none"
        stroke={color}
        strokeWidth={1.8}
      />,
      <SvgText
        key={`${spot.element.elementId}-q`}
        x={cx + gap * 1.6}
        y={cy - gap * 0.8}
        fontSize={gap * 1.9}
        fontWeight="bold"
        fill={color}
      >
        ?
      </SvgText>,
    );
  }
  if (nodes.length === 0) return null;
  return (
    <Svg
      width={width}
      height={height}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    >
      {nodes}
    </Svg>
  );
}

export const OriginalMarks = memo(OriginalMarksImpl);
