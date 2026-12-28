import {type ReactNode, useRef, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {GestureDetector} from 'react-native-gesture-handler';
import Svg, {Path} from 'react-native-svg';

import {useInkGesture} from '@/components/editor/ink-gesture';

import type {Stroke, StrokeTool} from '@/score/annotations';
import {HIGHLIGHTER_OPACITY} from '@/score/pen-style';

export function pathOf(points: [number, number][], scale: number): string {
  return points
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x * scale} ${y * scale}`)
    .join(' ');
}

const opacityOf = (tool: StrokeTool) =>
  tool === 'highlighter' ? HIGHLIGHTER_OPACITY : 1;

/** The tool that draws now, with its color and width. */
export type DrawTool = {tool: StrokeTool; color: string; width: number};

/**
 * Freehand strokes over one page. While `drawTool` is set, a drag draws a new stroke; with
 * `pencilOnly` only an Apple Pencil draws and fingers scroll the score.
 * Points are stored divided by page width so they survive layout changes.
 */
export function StrokeLayer({
  width,
  height,
  strokes,
  drawTool,
  onStrokeEnd,
  pencilOnly = false,
  onPencil,
}: {
  width: number;
  height: number;
  strokes: Stroke[];
  drawTool: DrawTool | null;
  onStrokeEnd: (points: [number, number][], tool: DrawTool) => void;
  pencilOnly?: boolean;
  /** A pencil touched the page. */
  onPencil?: () => void;
}) {
  const [current, setCurrent] = useState<[number, number][]>([]);
  // The stroke so far, read when it ends (state may not be updated yet).
  const drawing = useRef<[number, number][]>([]);

  const point = (x: number, y: number): [number, number] => [
    Math.round((x / width) * 10000) / 10000,
    Math.round((y / width) * 10000) / 10000,
  ];

  const capturing = drawTool !== null;
  const ink = useInkGesture({
    enabled: capturing,
    pencilOnly,
    onPencil,
    onStart: (x, y) => {
      drawing.current = [point(x, y)];
      setCurrent(drawing.current);
    },
    onMove: (x, y) => {
      drawing.current = [...drawing.current, point(x, y)];
      setCurrent(drawing.current);
    },
    onEnd: () => {
      if (drawTool && drawing.current.length > 1) {
        onStrokeEnd(drawing.current, drawTool);
      }
      drawing.current = [];
      setCurrent([]);
    },
  });

  return (
    <GestureDetector gesture={ink}>
      <View
        style={[StyleSheet.absoluteFill, {width, height}]}
        pointerEvents={capturing ? 'auto' : 'none'}
      >
        <Svg width={width} height={height} pointerEvents="none">
          {strokes.map(stroke => {
            return (
              <Path
                key={stroke.annotation.annotationId}
                d={pathOf(stroke.points, width)}
                stroke={stroke.color}
                strokeOpacity={opacityOf(stroke.tool)}
                strokeWidth={stroke.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            );
          })}
          {drawTool && current.length > 1 ? (
            <Path
              d={pathOf(current, width)}
              stroke={drawTool.color}
              strokeOpacity={opacityOf(drawTool.tool)}
              strokeWidth={drawTool.width}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ) : null}
        </Svg>
      </View>
    </GestureDetector>
  );
}

const ERASER_RADIUS = 12;

/** Every stroke passing within `radius` px of a page point. */
export function strokesNear(
  strokes: Stroke[],
  x: number,
  y: number,
  width: number,
  radius = ERASER_RADIUS,
): Stroke[] {
  const nx = x / width;
  const ny = y / width;
  const threshold = radius / width;
  return strokes.filter(s =>
    s.points.some(([px, py]) => Math.hypot(px - nx, py - ny) < threshold),
  );
}

/**
 * Eraser over one page, like a note app's stroke eraser: dragging rubs out only the strokes
 * it passes over. A tap is left to the page below (to erase one stroke or mark).
 * `onRub` gets page points along the drag, close enough together not to skip a thin line.
 */
export function PageEraser({
  enabled,
  pencilOnly,
  onPencil,
  onRub,
  onEnd,
  children,
}: {
  enabled: boolean;
  pencilOnly: boolean;
  onPencil?: () => void;
  onRub: (x: number, y: number) => void;
  onEnd: () => void;
  children: ReactNode;
}) {
  const [at, setAt] = useState<{x: number; y: number} | null>(null);
  const last = useRef<{x: number; y: number} | null>(null);
  const rubTo = (x: number, y: number) => {
    const from = last.current ?? {x, y};
    const steps = Math.max(
      1,
      Math.ceil(Math.hypot(x - from.x, y - from.y) / (ERASER_RADIUS / 2)),
    );
    for (let i = 1; i <= steps; i++) {
      onRub(
        from.x + ((x - from.x) * i) / steps,
        from.y + ((y - from.y) * i) / steps,
      );
    }
    last.current = {x, y};
    setAt({x, y});
  };
  const rub = useInkGesture({
    enabled,
    pencilOnly,
    minDistance: 4,
    onPencil,
    onStart: (x, y) => {
      last.current = null;
      rubTo(x, y);
    },
    onMove: rubTo,
    onEnd: () => {
      last.current = null;
      setAt(null);
      onEnd();
    },
  });
  return (
    <GestureDetector gesture={rub}>
      <View>
        {children}
        {at ? (
          <View
            pointerEvents="none"
            style={[
              styles.eraser,
              {left: at.x - ERASER_RADIUS, top: at.y - ERASER_RADIUS},
            ]}
          />
        ) : null}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  eraser: {
    position: 'absolute',
    width: ERASER_RADIUS * 2,
    height: ERASER_RADIUS * 2,
    borderRadius: ERASER_RADIUS,
    borderWidth: 1.5,
    borderColor: '#8E8E93',
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
});

/** The stroke passing within `radius` px of a page point, if any. */
export function strokeNear(
  strokes: Stroke[],
  x: number,
  y: number,
  width: number,
  radius = 16,
): Stroke | undefined {
  const nx = x / width;
  const ny = y / width;
  const threshold = radius / width;
  return strokes.find(s =>
    s.points.some(([px, py]) => Math.hypot(px - nx, py - ny) < threshold),
  );
}
