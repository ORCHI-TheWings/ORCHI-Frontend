import type {ReactNode} from 'react';
import Svg, {Circle, Path, Rect} from 'react-native-svg';

import {Colors} from '@/constants/theme';

/**
 * Line icons from the mockup canvas, drawn with SVG so iOS, Android and web match
 * (SF Symbols only render on iOS).
 */
export type IconName = keyof typeof SHAPES;

export function Icon({
  name,
  size = 22,
  color = Colors.text,
  strokeWidth = 1.8,
}: {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === 'play' || name === 'pause' || name === 'grip'
        ? filled(name, color)
        : SHAPES[name]}
    </Svg>
  );
}

function filled(name: 'play' | 'pause' | 'grip', color: string): ReactNode {
  if (name === 'play') {
    return <Path d="M7 4.5v15l13-7.5z" fill={color} stroke="none" />;
  }
  if (name === 'pause') {
    return (
      <>
        <Rect
          x={6}
          y={5}
          width={4}
          height={14}
          rx={1}
          fill={color}
          stroke="none"
        />
        <Rect
          x={14}
          y={5}
          width={4}
          height={14}
          rx={1}
          fill={color}
          stroke="none"
        />
      </>
    );
  }
  return (
    <>
      {[9, 15].flatMap(x =>
        [6, 12, 18].map(y => (
          <Circle
            key={`${x}-${y}`}
            cx={x}
            cy={y}
            r={1.6}
            fill={color}
            stroke="none"
          />
        )),
      )}
    </>
  );
}

const SHAPES = {
  back: <Path d="M15 5l-7 7 7 7" />,
  prev: <Path d="M15 6l-6 6 6 6" />,
  next: <Path d="M9 6l6 6-6 6" />,
  down: <Path d="M6 9l6 6 6-6" />,
  up: <Path d="M6 15l6-6 6 6" />,
  start: (
    <>
      <Path d="M6 5v14" />
      <Path d="M19 5 9 12l10 7z" />
    </>
  ),
  end: (
    <>
      <Path d="M18 5v14" />
      <Path d="M5 5l10 7-10 7z" />
    </>
  ),
  play: null,
  pause: null,
  grip: null,
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  close: <Path d="M6 6l12 12M18 6 6 18" />,
  minus: <Path d="M5 12h14" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  // Hairpins: wide and flat, so they read differently from an accent ">".
  crescendo: <Path d="M21 7.5 3 12l18 4.5" />,
  decrescendo: <Path d="M3 7.5 21 12 3 16.5" />,
  person: (
    <>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 21c1-4 4-6 8-6s7 2 8 6" />
    </>
  ),
  bell: (
    <>
      <Path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" />
      <Path d="M10 21h4" />
    </>
  ),
  mic: (
    <>
      <Rect x={9} y={3} width={6} height={11} rx={3} />
      <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
  phones: (
    <>
      <Path d="M4 15v-3a8 8 0 0 1 16 0v3" />
      <Rect x={3} y={14} width={4} height={6} rx={1.5} />
      <Rect x={17} y={14} width={4} height={6} rx={1.5} />
    </>
  ),
  expand: <Path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  shrink: <Path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />,
  /** Wrench: tools that fix the recognized score (악보 고치기). */
  fix: (
    <Path d="M14.5 4.5a4.5 4.5 0 0 0-4.6 6L4 16.4V20h3.6l5.9-5.9a4.5 4.5 0 0 0 6-4.6l-2.8 2.8-3-.4-.4-3z" />
  ),
  edit: (
    <>
      <Path d="M4 20h4l11-11-4-4L4 16z" />
      <Path d="M13 7l4 4" />
    </>
  ),
  undo: (
    <>
      <Path d="M9 14 4 9l5-5" />
      <Path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </>
  ),
  redo: (
    <>
      <Path d="M15 14l5-5-5-5" />
      <Path d="M20 9H10a6 6 0 0 0 0 12h3" />
    </>
  ),
  pen: <Path d="M4 20l4-1 11-11-3-3L5 16z" />,
  // The pen with a spark: its strokes are turned into symbols.
  smartPen: (
    <>
      <Path d="M4 20l4-1 11-11-3-3L5 16z" />
      <Path d="M6 3v5M3.5 5.5h5" />
    </>
  ),
  marker: (
    <>
      <Path d="M9 14l-4 4v2h4l4-4" />
      <Path d="M9 14l7-7 3 3-7 7z" />
    </>
  ),
  eraser: (
    <>
      <Path d="M8 20h12" />
      <Path d="M5 15l9-9 5 5-8 8H8z" />
    </>
  ),
  text: <Path d="M5 6V4h14v2M12 4v16M9 20h6" />,
  file: <Path d="M6 3h8l4 4v14H6zM14 3v4h4" />,
  /** Share-sheet style: arrow up out of a tray (PDF 내보내기). */
  export: <Path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 12v8h14v-8" />,
  trash: <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  /** A measure box with a slash: leave a measure out of practice and judgment. */
  exclude: (
    <>
      <Rect x={4} y={6} width={16} height={12} rx={1.5} />
      <Path d="M6 16 18 8" />
    </>
  ),
  eye: (
    <>
      <Path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <Circle cx={12} cy={12} r={3} />
    </>
  ),
  eyeOff: (
    <>
      <Path d="M2 12s3.5-7 10-7c2 0 3.8.7 5.2 1.6M22 12s-3.5 7-10 7c-2 0-3.8-.7-5.2-1.6" />
      <Path d="M4 4l16 16" />
    </>
  ),
  search: (
    <>
      <Circle cx={11} cy={11} r={7} />
      <Path d="m20 20-3.5-3.5" />
    </>
  ),
  more: (
    <>
      <Circle cx={5} cy={12} r={1.2} />
      <Circle cx={12} cy={12} r={1.2} />
      <Circle cx={19} cy={12} r={1.2} />
    </>
  ),
} satisfies Record<string, ReactNode>;
