import {
  memo,
  useRef,
  type ComponentRef,
  type ReactElement,
  type ReactNode,
} from 'react';
import {Pressable, type GestureResponderEvent, type View} from 'react-native';
import Svg, {
  ClipPath,
  Defs,
  Ellipse,
  G,
  Line,
  Path,
  Rect,
  Text as SvgText,
} from 'react-native-svg';

import {
  notePitch,
  pitchToStaffStep,
  rehearsalLetter,
  type DynamicSymbol,
  type Measure,
  type MusicElement,
  type PlacedSymbol,
} from '@/score/notation';
import type {Memo} from '@/score/annotations';
import {TEXT_SCALES} from '@/score/pen-style';
import {systemGeometry, systemHeight} from '@/score/staff-geometry';
import {JudgmentColors} from '@/constants/theme';

export type MeasureView = {measure: Measure; elements: MusicElement[]};

/** One mark above a measure during practice or in results. */
export type MeasureBadge =
  'within' | 'pitch' | 'rhythm' | 'deferred' | 'unsupported';

/** A wrong note during practice: thin colored ring plus a direction symbol. */
export type NoteMark = {
  kind: keyof typeof JudgmentColors;
  /** HIGH/LOW for pitch, EARLY/LATE for the start, LONG/SHORT for the end. */
  direction?: 'HIGH' | 'LOW' | 'EARLY' | 'LATE' | 'LONG' | 'SHORT';
};

export const NOTE_MARK_SYMBOL = {
  HIGH: '↑',
  LOW: '↓',
  EARLY: '←',
  LATE: '→',
  LONG: '⇥',
  SHORT: '⇤',
} as const;

export type MeasureMarks = {
  symbols?: PlacedSymbol[];
  memos?: Memo[];
};

type Props = {
  measures: MeasureView[];
  width: number;
  /** Space between staff lines. */
  gap?: number;
  showClef?: boolean;
  showMeasureNumber?: boolean;
  highlightMeasureId?: string | null;
  /** 0–1 position of the playhead inside the highlighted measure. */
  playhead?: number | null;
  badges?: Record<string, MeasureBadge | undefined>;
  /** Wrong notes by elementId. */
  noteMarks?: Record<string, NoteMark | undefined>;
  marks?: Record<string, MeasureMarks | undefined>;
  selectedMeasureId?: string | null;
  /** Location is relative to this system. */
  onMeasurePress?: (
    measureId: string,
    location: {x: number; y: number},
  ) => void;
};

const INK = '#111111';

export {systemHeight};

/** Simple G-clef outline in a 10 × 32 box; the staff spans y = 8…24. */
const CLEF_PATH =
  'M6 2 C9.5 5 9 9.5 5 13 C1 16.5 1.2 22 5 23.2 C9 24.2 10 19 7 17.2 C4.5 15.8 2.6 19 5 20.2 ' +
  'M6 2 C4.2 4 4 8 5 10.5 L6.4 28 C6.6 31 3.2 31.4 3.4 29.2';

function StaffSystemImpl({
  measures,
  width,
  gap = 7,
  showClef = true,
  showMeasureNumber = true,
  highlightMeasureId,
  playhead,
  badges,
  noteMarks,
  marks,
  selectedMeasureId,
  onMeasurePress,
}: Props) {
  const geometry = systemGeometry(width, gap, measures.length, showClef);
  const {height, staffTop, staffBottom, left, measureWidth, xOf, stepY} =
    geometry;

  const nodes: ReactElement[] = [];

  // Highlight / selection / exclusion backgrounds.
  measures.forEach(({measure}, index) => {
    const x = xOf(index);
    if (measure.measureId === highlightMeasureId) {
      nodes.push(
        <Rect
          key={`hl-${measure.measureId}`}
          x={x}
          y={staffTop - gap * 1.5}
          width={measureWidth}
          height={gap * 7}
          fill="rgba(17,17,17,0.07)"
        />,
      );
    }
    if (measure.measureId === selectedMeasureId) {
      nodes.push(
        <Rect
          key={`sel-${measure.measureId}`}
          x={x + 1}
          y={staffTop - gap * 3}
          width={measureWidth - 2}
          height={gap * 9.5}
          fill="none"
          stroke={INK}
          strokeWidth={1}
          strokeDasharray="4 3"
        />,
      );
    }
  });

  // Staff lines.
  for (let i = 0; i < 5; i++) {
    const y = staffTop + i * gap;
    nodes.push(
      <Line
        key={`staff-${i}`}
        x1={left}
        x2={width - 1}
        y1={y}
        y2={y}
        stroke={INK}
        strokeWidth={0.7}
      />,
    );
  }

  if (showClef) {
    const scale = gap / 4;
    nodes.push(
      <Path
        key="clef"
        d={CLEF_PATH}
        transform={`translate(${left + gap * 0.6} ${staffBottom - 24 * scale}) scale(${scale})`}
        stroke={INK}
        strokeWidth={1.4 / scale}
        fill="none"
      />,
    );
  }

  if (showMeasureNumber && measures[0]) {
    nodes.push(
      <SvgText
        key="number"
        x={left}
        y={staffTop - gap * 1.2}
        fontSize={Math.max(7, gap * 1.3)}
        fill="#555555"
      >
        {measures[0].measure.displayNumber}
      </SvgText>,
    );
  }

  measures.forEach((view, index) => {
    const x = xOf(index);
    const {measure, elements} = view;

    // Bar line at the end of the measure.
    nodes.push(
      <Line
        key={`bar-${measure.measureId}`}
        x1={x + measureWidth}
        x2={x + measureWidth}
        y1={staffTop}
        y2={staffBottom}
        stroke={INK}
        strokeWidth={0.8}
      />,
    );

    // Rehearsal letter box.
    for (const element of elements) {
      const letter = rehearsalLetter(element);
      if (!letter) continue;
      const size = gap * 2.4;
      nodes.push(
        <G key={`letter-${element.elementId}`}>
          <Rect
            x={x + 2}
            y={staffTop - gap * 4.4}
            width={size}
            height={size}
            fill="#ffffff"
            stroke={INK}
            strokeWidth={0.8}
          />
          <SvgText
            x={x + 2 + size / 2}
            y={staffTop - gap * 4.4 + size * 0.78}
            fontSize={size * 0.8}
            fontWeight="bold"
            fill={INK}
            textAnchor="middle"
          >
            {letter}
          </SvgText>
        </G>,
      );
    }

    const notes = elements.filter(
      e => e.elementType === 'NOTE' || e.elementType === 'REST',
    );
    const xAtBeat = (beat: number) => geometry.xAtBeat(index, beat);

    notes.forEach((element, i) => {
      if (element.elementType === 'REST') {
        // Whole-measure rest hanging from the 4th line.
        const w = gap * 1.3;
        nodes.push(
          <Rect
            key={element.elementId}
            x={x + measureWidth / 2 - w / 2}
            y={staffTop + gap}
            width={w}
            height={gap * 0.55}
            fill={INK}
          />,
        );
        return;
      }
      const pitch = notePitch(element);
      const step = pitch ? pitchToStaffStep(pitch) : null;
      if (step === null) return;
      const cx = xAtBeat(element.beatOffset) + gap * 0.7;
      const cy = stepY(step);
      const hollow = element.duration >= 2;
      const rx = gap * 0.66;
      const ry = gap * 0.46;

      // Ledger lines.
      for (let s = -2; s >= step; s -= 2) {
        nodes.push(
          <Line
            key={`${element.elementId}-l${s}`}
            x1={cx - rx * 1.7}
            x2={cx + rx * 1.7}
            y1={stepY(s)}
            y2={stepY(s)}
            stroke={INK}
            strokeWidth={0.7}
          />,
        );
      }
      for (let s = 10; s <= step; s += 2) {
        nodes.push(
          <Line
            key={`${element.elementId}-l${s}`}
            x1={cx - rx * 1.7}
            x2={cx + rx * 1.7}
            y1={stepY(s)}
            y2={stepY(s)}
            stroke={INK}
            strokeWidth={0.7}
          />,
        );
      }

      nodes.push(
        <Ellipse
          key={`${element.elementId}-head`}
          cx={cx}
          cy={cy}
          rx={rx}
          ry={ry}
          fill={hollow ? 'none' : INK}
          stroke={INK}
          strokeWidth={hollow ? 1.1 : 0.5}
          transform={`rotate(-20 ${cx} ${cy})`}
        />,
      );

      const mark = noteMarks?.[element.elementId];
      if (mark) {
        const color = JudgmentColors[mark.kind];
        const symbol =
          mark.kind === 'entry'
            ? '✕'
            : mark.kind === 'uncertain'
              ? '?'
              : mark.direction
                ? NOTE_MARK_SYMBOL[mark.direction]
                : null;
        nodes.push(
          <Ellipse
            key={`${element.elementId}-mark`}
            cx={cx}
            cy={cy}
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
              key={`${element.elementId}-mark-symbol`}
              x={cx + gap * 1.6}
              y={cy - gap * 0.8}
              fontSize={gap * 1.9}
              fontWeight="bold"
              fill={color}
            >
              {symbol}
            </SvgText>,
          );
        }
      }

      if (element.duration >= 4) return; // whole note: no stem

      // Eighth pairs share a beam; the first note of the pair draws it.
      const next = notes[i + 1];
      const prev = notes[i - 1];
      const startsPair =
        element.duration === 0.5 &&
        next?.elementType === 'NOTE' &&
        next.duration === 0.5 &&
        element.beatOffset % 1 === 0;
      const endsPair =
        element.duration === 0.5 &&
        prev?.elementType === 'NOTE' &&
        prev.duration === 0.5 &&
        prev.beatOffset % 1 === 0 &&
        element.beatOffset === prev.beatOffset + 0.5;

      const up = step < 4;
      const stemX = up ? cx + rx - 0.4 : cx - rx + 0.4;
      const stemLength = gap * 3.4;
      const stemEnd = up ? cy - stemLength : cy + stemLength;

      if (startsPair && next) {
        const nextStep = pitchToStaffStep(notePitch(next) ?? '') ?? step;
        const nextCx = xAtBeat(next.beatOffset) + gap * 0.7;
        const pairUp = (step + nextStep) / 2 < 4;
        const sx1 = pairUp ? cx + rx - 0.4 : cx - rx + 0.4;
        const sx2 = pairUp ? nextCx + rx - 0.4 : nextCx - rx + 0.4;
        const y1 = stepY(step);
        const y2 = stepY(nextStep);
        const beamY = pairUp
          ? Math.min(y1, y2) - stemLength
          : Math.max(y1, y2) + stemLength;
        nodes.push(
          <Line
            key={`${element.elementId}-stem`}
            x1={sx1}
            x2={sx1}
            y1={y1}
            y2={beamY}
            stroke={INK}
            strokeWidth={0.9}
          />,
          <Line
            key={`${element.elementId}-stem2`}
            x1={sx2}
            x2={sx2}
            y1={y2}
            y2={beamY}
            stroke={INK}
            strokeWidth={0.9}
          />,
          <Line
            key={`${element.elementId}-beam`}
            x1={sx1}
            x2={sx2}
            y1={beamY}
            y2={beamY}
            stroke={INK}
            strokeWidth={gap * 0.45}
          />,
        );
        return;
      }
      if (endsPair) return; // drawn by the first note

      nodes.push(
        <Line
          key={`${element.elementId}-stem`}
          x1={stemX}
          x2={stemX}
          y1={cy}
          y2={stemEnd}
          stroke={INK}
          strokeWidth={0.9}
        />,
      );
      if (element.duration === 0.5) {
        const dir = up ? 1 : -1;
        nodes.push(
          <Path
            key={`${element.elementId}-flag`}
            d={`M${stemX} ${stemEnd} q ${gap * 0.9} ${dir * gap * 0.9} ${gap * 0.6} ${dir * gap * 2.2}`}
            stroke={INK}
            strokeWidth={1}
            fill="none"
          />,
        );
      }
    });

    // Dynamics and other symbols below the staff; memos above.
    const measureMarks = marks?.[measure.measureId];
    const symbols = measureMarks?.symbols ?? [];
    geometry.symbolSlots(index, symbols).forEach((slot, i) => {
      nodes.push(
        <SymbolMark
          key={`${measure.measureId}-sym-${i}`}
          symbol={symbols[i].symbol}
          x={slot.x}
          y={geometry.symbolY}
          gap={gap}
          width={slot.width}
          centered={slot.centered}
        />,
      );
    });
    // Stacked upwards; each line as tall as its own letters.
    let memoY = staffTop - gap * 1.6;
    measureMarks?.memos?.forEach((memo, i) => {
      const fontSize = gap * (TEXT_SCALES[memo.size] ?? TEXT_SCALES[2]);
      nodes.push(
        <SvgText
          key={`${measure.measureId}-memo-${i}`}
          x={x + gap * 0.8}
          y={memoY}
          fontSize={fontSize}
          fontWeight="600"
          fill={memo.color}
          fillOpacity={memo.faded ? 0.35 : 1}
        >
          {memo.text}
        </SvgText>,
      );
      memoY -= fontSize * 1.15;
    });

    // Excluded measure: hatched.
    if (measure.isExcluded) {
      const clipId = `clip-${measure.measureId}`;
      const hatch: ReactElement[] = [];
      const top = staffTop - gap * 2;
      const h = gap * 8;
      for (let d = -h; d < measureWidth; d += gap * 0.9) {
        hatch.push(
          <Line
            key={`h-${d}`}
            x1={x + d}
            y1={top + h}
            x2={x + d + h}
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
              <Rect x={x} y={top} width={measureWidth} height={h} />
            </ClipPath>
          </Defs>
          <Rect
            x={x}
            y={top}
            width={measureWidth}
            height={h}
            fill="rgba(255,255,255,0.55)"
            stroke="#777777"
            strokeWidth={0.6}
          />
          <G clipPath={`url(#${clipId})`}>{hatch}</G>
        </G>,
      );
    }

    // Judgment badge above the measure.
    const badge = badges?.[measure.measureId];
    if (badge) {
      nodes.push(
        <Badge
          key={`badge-${measure.measureId}`}
          kind={badge}
          cx={x + measureWidth / 2}
          cy={staffTop - gap * 2.6}
          r={gap * 1.25}
        />,
      );
    }

    if (
      measure.measureId === highlightMeasureId &&
      playhead !== null &&
      playhead !== undefined
    ) {
      const px = x + Math.min(1, Math.max(0, playhead)) * measureWidth;
      nodes.push(
        <Line
          key="playhead"
          x1={px}
          x2={px}
          y1={staffTop - gap * 1.5}
          y2={staffBottom + gap * 1.5}
          stroke={INK}
          strokeWidth={2}
        />,
      );
    }
  });

  const svg = (
    <Svg width={width} height={height}>
      {nodes}
    </Svg>
  );

  if (!onMeasurePress) return svg;
  const handlePress = (x: number, y: number) => {
    const target = measures[geometry.measureIndexAt(x)];
    if (target) onMeasurePress(target.measure.measureId, {x, y});
  };
  return (
    <SystemPressArea
      onPress={handlePress}
      label={`${measures[0]?.measure.displayNumber ?? ''}마디부터 ${measures.length}마디`}
    >
      {svg}
    </SystemPressArea>
  );
}

/**
 * Reports where a tap landed inside the system. React Native Web leaves `locationX` empty
 * for presses, so the position is then taken from the page position minus the system's.
 */
export function SystemPressArea({
  onPress,
  label,
  children,
}: {
  onPress: (x: number, y: number) => void;
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const handlePress = (event: GestureResponderEvent) => {
    const {locationX, locationY, pageX, pageY} = event.nativeEvent;
    if (Number.isFinite(locationX) && Number.isFinite(locationY)) {
      onPress(locationX, locationY);
      return;
    }
    ref.current?.measureInWindow((x, y) => onPress(pageX - x, pageY - y));
  };
  return (
    <Pressable
      ref={ref}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {children}
    </Pressable>
  );
}

export const StaffSystem = memo(StaffSystemImpl);

export function Badge({
  kind,
  cx,
  cy,
  r,
}: {
  kind: MeasureBadge;
  cx: number;
  cy: number;
  r: number;
}) {
  const stroke = INK;
  const ring = (
    <Ellipse
      cx={cx}
      cy={cy}
      rx={r}
      ry={r}
      fill={kind === 'within' ? '#ffffff' : '#f0f0f0'}
      stroke={stroke}
      strokeWidth={0.9}
      strokeDasharray={
        kind === 'deferred' || kind === 'unsupported' ? '2 2' : undefined
      }
    />
  );
  const k = r * 0.5;
  let icon: ReactElement;
  switch (kind) {
    case 'within':
      icon = (
        <Path
          d={`M${cx - k} ${cy} L${cx - k * 0.2} ${cy + k * 0.8} L${cx + k} ${cy - k * 0.7}`}
          stroke={stroke}
          strokeWidth={1.4}
          fill="none"
        />
      );
      break;
    case 'pitch':
      icon = (
        <Path
          d={`M${cx - k} ${cy - k} L${cx + k} ${cy + k} M${cx + k} ${cy - k} L${cx - k} ${cy + k}`}
          stroke={stroke}
          strokeWidth={1.5}
        />
      );
      break;
    case 'rhythm':
      icon = (
        <G>
          <Ellipse
            cx={cx}
            cy={cy}
            rx={k * 1.2}
            ry={k * 1.2}
            fill="none"
            stroke={stroke}
            strokeWidth={1.1}
          />
          <Path
            d={`M${cx} ${cy - k * 0.8} L${cx} ${cy} L${cx + k * 0.6} ${cy + k * 0.3}`}
            stroke={stroke}
            strokeWidth={1.1}
            fill="none"
          />
        </G>
      );
      break;
    case 'deferred':
      icon = (
        <SvgText
          x={cx}
          y={cy + r * 0.42}
          fontSize={r * 1.2}
          fontWeight="bold"
          fill={stroke}
          textAnchor="middle"
        >
          ?
        </SvgText>
      );
      break;
    case 'unsupported':
      icon = (
        <Line
          x1={cx - k}
          x2={cx + k}
          y1={cy}
          y2={cy}
          stroke={stroke}
          strokeWidth={1.5}
        />
      );
      break;
  }
  return (
    <G>
      {ring}
      {icon}
    </G>
  );
}

export function SymbolMark({
  symbol,
  x,
  y,
  gap,
  width,
  centered,
}: {
  symbol: DynamicSymbol;
  x: number;
  y: number;
  gap: number;
  /** Width of a crescendo or decrescendo. */
  width: number;
  /** Letters centered on x (a symbol placed at a beat). */
  centered: boolean;
}) {
  switch (symbol) {
    case 'crescendo':
    case 'decrescendo': {
      const w = width;
      const open = gap * 0.8;
      const d =
        symbol === 'crescendo'
          ? `M${x + w} ${y - open} L${x} ${y} L${x + w} ${y + open}`
          : `M${x} ${y - open} L${x + w} ${y} L${x} ${y + open}`;
      return <Path d={d} stroke={INK} strokeWidth={1} fill="none" />;
    }
    case 'accent':
      return (
        <Path
          d={`M${x} ${y - gap * 0.6} L${x + gap * 1.4} ${y} L${x} ${y + gap * 0.6}`}
          stroke={INK}
          strokeWidth={1.1}
          fill="none"
        />
      );
    case 'staccato':
      return (
        <Ellipse
          cx={x + gap * 0.4}
          cy={y}
          rx={gap * 0.3}
          ry={gap * 0.3}
          fill={INK}
        />
      );
    default:
      // Dynamic levels (p, mf, sfz, …) are written as their letters.
      return (
        <SvgText
          x={x}
          y={y + gap * 0.5}
          fontSize={gap * 2.2}
          fontWeight="bold"
          fontStyle="italic"
          fill={INK}
          textAnchor={centered ? 'middle' : 'start'}
        >
          {symbol}
        </SvgText>
      );
  }
}
