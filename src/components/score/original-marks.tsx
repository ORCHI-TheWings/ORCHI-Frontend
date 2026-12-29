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

import {
  Badge,
  NOTE_MARK_SYMBOL,
  SymbolMark,
  type MeasureBadge,
  type NoteMark,
} from '@/components/score/score-marks';
import {JudgmentColors} from '@/constants/theme';
import type {JudgedNote, UnplacedNote} from '@/score/judged-notes';
import type {RowLayout, ScreenBox} from '@/score/original-geometry';
import type {PenSymbol} from '@/score/pen/interpret';
import {INK} from '@/score/pen-style';
import type {UncertainSpot} from '@/components/editor/uncertain-mark-layer';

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

function markSymbol(mark: NoteMark): string | null {
  if (mark.kind === 'entry') return '✕';
  if (mark.kind === 'uncertain') return '?';
  return mark.direction ? NOTE_MARK_SYMBOL[mark.direction] : null;
}

/** Smallest staff space the numbers above a measure are sized from, to stay readable. */
const MIN_NUMBER_GAP = 5;

/**
 * Wrong notes whose place on the page is unknown, in a row above their measure: a ring with
 * the number of the note in the measure, and its direction. What does not fit the measure is
 * counted at the end ("+2").
 */
function unplacedNodes(
  box: ScreenBox,
  notes: UnplacedNote[],
  staffGap: number,
  hasBadge: boolean,
): ReactElement[] {
  const gap = Math.max(MIN_NUMBER_GAP, staffGap);
  const r = gap * 1.35;
  const step = gap * 5.2;
  const cy = box.y - staffGap * 1.2 - r;
  const start = box.x + r + (hasBadge ? staffGap * 1.25 + r : 0);
  const room = Math.max(1, Math.floor((box.x + box.width - start + r) / step));
  const shown =
    notes.length <= room ? notes : notes.slice(0, Math.max(1, room - 1));
  const nodes = shown.map(({elementId, order, mark}, i) => {
    const cx = start + i * step;
    const color = JudgmentColors[mark.kind];
    const symbol = markSymbol(mark);
    return (
      <G key={`${elementId}-order`}>
        <Ellipse
          cx={cx}
          cy={cy}
          rx={r}
          ry={r}
          fill="#ffffff"
          stroke={color}
          strokeWidth={1.8}
        />
        <SvgText
          x={cx}
          y={cy + gap * 0.62}
          fontSize={gap * 1.75}
          fontWeight="bold"
          fill={color}
          textAnchor="middle"
        >
          {order}
        </SvgText>
        {symbol ? (
          <SvgText
            x={cx + gap * 1.6}
            y={cy + gap * 0.62}
            fontSize={gap * 1.9}
            fontWeight="bold"
            fill={color}
          >
            {symbol}
          </SvgText>
        ) : null}
      </G>
    );
  });
  if (shown.length < notes.length) {
    nodes.push(
      <SvgText
        key={`more-${box.measure.measureId}`}
        x={start - r + shown.length * step}
        y={cy + gap * 0.62}
        fontSize={gap * 1.75}
        fontWeight="bold"
        fill={INK}
      >
        {`+${notes.length - shown.length}`}
      </SvgText>,
    );
  }
  return nodes;
}

/**
 * Practice and result marks over one page of the originals, in screen pixels: the measure
 * being played shaded with its playhead, a badge above each judged measure, and a ring with
 * the direction on each wrong note, drawn as on the app's staff before. Wrong notes without
 * a position are numbered above their measure.
 */
function JudgmentMarksImpl({
  width,
  height,
  boxes,
  gap,
  highlightMeasureId = null,
  playhead = null,
  badges,
  notes,
  unplaced,
}: {
  width: number;
  height: number;
  /** The measures on this page. */
  boxes: ScreenBox[];
  /** Staff line spacing on screen; marks are sized from it. */
  gap: number;
  highlightMeasureId?: string | null;
  /** How far through the highlighted measure, 0–1. */
  playhead?: number | null;
  badges?: Record<string, MeasureBadge>;
  notes: JudgedNote[];
  /** Wrong notes without a position, by measureId. */
  unplaced: Record<string, UnplacedNote[] | undefined>;
}) {
  const nodes: ReactElement[] = [];
  for (const box of boxes) {
    const {measureId} = box.measure;
    if (measureId === highlightMeasureId) {
      nodes.push(
        <Rect
          key={`hl-${measureId}`}
          x={box.x}
          y={box.y - gap * 1.5}
          width={box.width}
          height={box.height + gap * 3}
          fill="rgba(17,17,17,0.07)"
        />,
      );
      if (playhead !== null) {
        const px = box.x + Math.min(1, Math.max(0, playhead)) * box.width;
        nodes.push(
          <Line
            key="playhead"
            x1={px}
            x2={px}
            y1={box.y - gap * 1.5}
            y2={box.y + box.height + gap * 1.5}
            stroke={INK}
            strokeWidth={2}
          />,
        );
      }
    }
    const badge = badges?.[measureId];
    const numbered = unplaced[measureId];
    if (numbered) nodes.push(...unplacedNodes(box, numbered, gap, !!badge));
    if (badge) {
      nodes.push(
        <Badge
          key={`badge-${measureId}`}
          kind={badge}
          // Moved to the start when numbered notes take the row.
          cx={box.x + (numbered ? gap * 1.25 : box.width / 2)}
          cy={box.y - gap * 2.6}
          r={gap * 1.25}
        />,
      );
    }
  }
  for (const {elementId, x, y, mark} of notes) {
    const color = JudgmentColors[mark.kind];
    const symbol = markSymbol(mark);
    nodes.push(
      <Ellipse
        key={`${elementId}-mark`}
        cx={x}
        cy={y}
        rx={gap * 1.35}
        ry={gap * 1.35}
        fill="none"
        stroke={color}
        strokeWidth={1.8}
      />,
    );
    if (symbol) {
      nodes.push(
        <SvgText
          key={`${elementId}-mark-symbol`}
          x={x + gap * 1.6}
          y={y - gap * 0.8}
          fontSize={gap * 1.9}
          fontWeight="bold"
          fill={color}
        >
          {symbol}
        </SvgText>,
      );
    }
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

export const JudgmentMarks = memo(JudgmentMarksImpl);
