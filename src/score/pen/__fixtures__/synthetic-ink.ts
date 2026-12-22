import {DYNAMIC_LEVELS, type DynamicLevel} from '@/score/notation';
import {LETTER_SHAPES, type Ink, type Point} from '@/score/pen/recognizer';

/*
 * Synthetic pen strokes for tests. They are the recognizer's own letter templates, slanted,
 * stretched and shaken, so they check the splitting, the level vocabulary and the geometry
 * rules. They are not handwriting samples and say nothing about real recognition rates.
 */

/** Deterministic random numbers in [0, 1) (mulberry32). */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Breaks a polyline into points about 2 units apart, like pen input. */
export function line(...corners: Point[]): Point[] {
  const out = [corners[0]];
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1];
    const b = corners[i];
    const steps = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 2));
    for (let k = 1; k <= steps; k++) {
      out.push({
        x: a.x + ((b.x - a.x) * k) / steps,
        y: a.y + ((b.y - a.y) * k) / steps,
      });
    }
  }
  return out;
}

/**
 * A dynamic level as if written by hand, centered on (cx, cy): letter height, slant, width
 * and stroke order vary, and every point is shaken by up to 0.8.
 */
export function writeLevel(
  level: DynamicLevel,
  random: () => number,
  center: Point = {x: 200, y: 200},
  height = 22 + random() * 16,
): Ink {
  const slant = (random() - 0.3) * 0.5;
  const strokes: Ink = [];
  let x = 0;
  for (const letter of level) {
    const shapes = LETTER_SHAPES[letter as keyof typeof LETTER_SHAPES];
    const shape = shapes[Math.floor(random() * shapes.length)];
    const sx = height * (0.85 + random() * 0.3);
    const sy = height * (0.9 + random() * 0.2);
    const dy = (random() - 0.5) * 4;
    let width = 0;
    for (const stroke of shape) {
      for (const [px] of stroke) width = Math.max(width, px * sx);
      strokes.push(
        line(
          ...stroke.map(([px, py]) => ({
            x: x + px * sx - slant * py * sy,
            y: dy + py * sy,
          })),
        ).map(p => ({
          x: p.x + (random() - 0.5) * 1.6,
          y: p.y + (random() - 0.5) * 1.6,
        })),
      );
    }
    x += width + height * (0.12 + random() * 0.2);
  }
  // Move the whole word so that its bounding box is centered on `center`.
  const xs = strokes.flat().map(p => p.x);
  const ys = strokes.flat().map(p => p.y);
  const dx = center.x - (Math.min(...xs) + Math.max(...xs)) / 2;
  const dyAll = center.y - (Math.min(...ys) + Math.max(...ys)) / 2;
  return strokes
    .map(stroke => stroke.map(p => ({x: p.x + dx, y: p.y + dyAll})))
    .sort(() => random() - 0.5);
}

/** A hairpin from x1 to x2 at height y, as one stroke with a corner or as two strokes. */
export function drawHairpin(
  direction: 'crescendo' | 'decrescendo',
  x1: number,
  x2: number,
  y: number,
  strokeCount: 1 | 2,
  open = 12,
): Ink {
  const [tipX, farX] = direction === 'crescendo' ? [x1, x2] : [x2, x1];
  const top = {x: farX, y: y - open / 2};
  const bottom = {x: farX, y: y + open / 2};
  if (strokeCount === 1) return [line(top, {x: tipX, y}, bottom)];
  // Drawn as two strokes, the arms do not meet exactly.
  return [line(top, {x: tipX, y: y - 1}), line({x: tipX, y: y + 1}, bottom)];
}

/** A zigzag scribble covering a w × h box centered on (cx, cy). */
export function scribble(cx: number, cy: number, w: number, h: number): Ink {
  const corners = Array.from({length: 11}, (_, i) => ({
    x: cx - w / 2 + (i * w) / 10,
    y: cy + (i % 2 ? h / 2 : -h / 2),
  }));
  return [line(...corners)];
}

/** An X covering a w × h box centered on (cx, cy). */
export function cross(cx: number, cy: number, w: number, h: number): Ink {
  return [
    line({x: cx - w / 2, y: cy - h / 2}, {x: cx + w / 2, y: cy + h / 2}),
    line({x: cx + w / 2, y: cy - h / 2}, {x: cx - w / 2, y: cy + h / 2}),
  ];
}

export {DYNAMIC_LEVELS};
