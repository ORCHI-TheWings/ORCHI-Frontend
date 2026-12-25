import {useState} from 'react';
import {type GestureResponderEvent, StyleSheet, View} from 'react-native';
import Svg, {Path} from 'react-native-svg';

import type {Stroke, StrokeTool} from '@/score/annotations';

export function pathOf(points: [number, number][], scale: number): string {
  return points
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x * scale} ${y * scale}`)
    .join(' ');
}

const STYLE: Record<
  StrokeTool,
  {color: string; width: number; opacity: number}
> = {
  pen: {color: '#111111', width: 2, opacity: 1},
  highlighter: {color: '#FFD60A', width: 14, opacity: 0.45},
};

/**
 * Freehand strokes over one page. While `drawTool` is set, touches draw a new stroke.
 * Points are stored divided by page width so they survive layout changes.
 */
export function StrokeLayer({
  width,
  height,
  strokes,
  drawTool,
  onStrokeEnd,
}: {
  width: number;
  height: number;
  strokes: Stroke[];
  drawTool: StrokeTool | null;
  onStrokeEnd: (points: [number, number][], tool: StrokeTool) => void;
}) {
  const [current, setCurrent] = useState<[number, number][]>([]);

  const point = (event: GestureResponderEvent): [number, number] => [
    Math.round((event.nativeEvent.locationX / width) * 10000) / 10000,
    Math.round((event.nativeEvent.locationY / width) * 10000) / 10000,
  ];

  const capturing = drawTool !== null;

  return (
    <View
      style={[StyleSheet.absoluteFill, {width, height}]}
      pointerEvents={capturing ? 'auto' : 'none'}
      onStartShouldSetResponder={() => capturing}
      onMoveShouldSetResponder={() => capturing}
      onResponderTerminationRequest={() => false}
      onResponderGrant={event => setCurrent([point(event)])}
      onResponderMove={event => {
        if (drawTool) setCurrent(list => [...list, point(event)]);
      }}
      onResponderRelease={() => {
        if (drawTool && current.length > 1) onStrokeEnd(current, drawTool);
        setCurrent([]);
      }}
    >
      <Svg width={width} height={height} pointerEvents="none">
        {strokes.map(stroke => {
          const style = STYLE[stroke.tool];
          return (
            <Path
              key={stroke.annotation.annotationId}
              d={pathOf(stroke.points, width)}
              stroke={style.color}
              strokeOpacity={style.opacity}
              strokeWidth={style.width}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          );
        })}
        {drawTool && current.length > 1 ? (
          <Path
            d={pathOf(current, width)}
            stroke={STYLE[drawTool].color}
            strokeOpacity={STYLE[drawTool].opacity}
            strokeWidth={STYLE[drawTool].width}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        ) : null}
      </Svg>
    </View>
  );
}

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
