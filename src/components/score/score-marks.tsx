import {
  useRef,
  type ComponentRef,
  type ReactElement,
  type ReactNode,
} from 'react';
import {Pressable, type GestureResponderEvent, type View} from 'react-native';
import {Ellipse, G, Line, Path, Text as SvgText} from 'react-native-svg';

import type {JudgmentColors} from '@/constants/theme';
import type {DynamicSymbol} from '@/score/notation';

/*
 * Marks drawn over the original pages (practice, results, the editor), and the press area
 * that reports where a page was tapped.
 */

const INK = '#111111';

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
