import {DYNAMIC_LEVELS, type DynamicLevel} from '@/score/notation';

/*
 * Shape recognition for the smart pen. Input is ink only: strokes as point lists in any
 * consistent unit (the editor passes page pixels). Which measure, beat or symbol the ink
 * belongs to is decided in interpret.ts.
 *
 * Letters are matched with the $P point-cloud recognizer (Vatavu, Anthony, Wobbrock 2012),
 * which ignores stroke order and direction. The templates below are drawn by hand, not
 * collected from users.
 * TODO(needs confirmation: requirements EDIT-003 "별도로 검증"): the reject threshold and the
 * templates were set from synthetic strokes; measure them on real handwriting samples.
 */

export type Point = {x: number; y: number};
export type Ink = Point[][];

export type Box = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  w: number;
  h: number;
};

const CLOUD_SIZE = 32;
/** Mean per-letter distance above this is not read as letters. */
export const REJECT_DISTANCE = 1.9;
const MAX_STROKES = 9;

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function pathLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++)
    total += dist(points[i - 1], points[i]);
  return total;
}

export function boundsOf(ink: Ink): Box {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const stroke of ink) {
    for (const p of stroke) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  }
  return {minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY};
}

/** CLOUD_SIZE points spaced evenly along the strokes, never bridging two strokes. */
function resample(ink: Ink): Point[] {
  const total = ink.reduce((sum, stroke) => sum + pathLength(stroke), 0);
  const first = ink[0][0];
  if (total === 0) return Array.from({length: CLOUD_SIZE}, () => ({...first}));
  const step = total / (CLOUD_SIZE - 1);
  const out: Point[] = [];
  let walked = 0;
  for (const stroke of ink) {
    const points = stroke.map(p => ({...p}));
    if (out.length === 0) out.push({...points[0]});
    for (let i = 1; i < points.length; i++) {
      const d = dist(points[i - 1], points[i]);
      if (d > 0 && walked + d >= step) {
        const t = (step - walked) / d;
        const q = {
          x: points[i - 1].x + t * (points[i].x - points[i - 1].x),
          y: points[i - 1].y + t * (points[i].y - points[i - 1].y),
        };
        out.push(q);
        points.splice(i, 0, q);
        walked = 0;
      } else {
        walked += d;
      }
    }
  }
  const lastStroke = ink[ink.length - 1];
  const last = lastStroke[lastStroke.length - 1];
  while (out.length < CLOUD_SIZE) out.push({...last});
  return out.slice(0, CLOUD_SIZE);
}

/** Resampled, scaled to a unit box and centered on the centroid. */
function toCloud(ink: Ink): Point[] {
  const points = resample(ink);
  const box = boundsOf([points]);
  const size = Math.max(box.w, box.h) || 1;
  const cx = points.reduce((sum, p) => sum + p.x, 0) / CLOUD_SIZE;
  const cy = points.reduce((sum, p) => sum + p.y, 0) / CLOUD_SIZE;
  return points.map(p => ({x: (p.x - cx) / size, y: (p.y - cy) / size}));
}

function cloudDistance(a: Point[], b: Point[], start: number): number {
  const used = new Array<boolean>(CLOUD_SIZE).fill(false);
  let sum = 0;
  let i = start;
  do {
    let best = -1;
    let min = Infinity;
    for (let j = 0; j < CLOUD_SIZE; j++) {
      if (used[j]) continue;
      const d = dist(a[i], b[j]);
      if (d < min) {
        min = d;
        best = j;
      }
    }
    used[best] = true;
    sum += (1 - ((i - start + CLOUD_SIZE) % CLOUD_SIZE) / CLOUD_SIZE) * min;
    i = (i + 1) % CLOUD_SIZE;
  } while (i !== start);
  return sum;
}

function cloudMatch(a: Point[], b: Point[]): number {
  const step = Math.floor(Math.sqrt(CLOUD_SIZE));
  let min = Infinity;
  for (let i = 0; i < CLOUD_SIZE; i += step) {
    min = Math.min(min, cloudDistance(a, b, i), cloudDistance(b, a, i));
  }
  return min;
}

type Letter = 'p' | 'm' | 'f' | 's' | 'z';
type Shape = [number, number][][];

const BOWL: [number, number][] = [
  [0.15, 0.12],
  [0.35, 0],
  [0.6, 0.02],
  [0.78, 0.18],
  [0.8, 0.38],
  [0.65, 0.55],
  [0.4, 0.6],
  [0.15, 0.5],
];

/**
 * Letter templates as polylines in a unit box (y grows downward). A letter written in more
 * than one way has one template per way. Each letter is scaled on its own before matching,
 * so only the proportions matter.
 */
export const LETTER_SHAPES: Record<Letter, Shape[]> = {
  p: [
    [
      [
        [0.15, 0],
        [0.15, 1],
      ],
      BOWL,
    ],
    [[[0.15, 0], [0.15, 1], ...BOWL]],
  ],
  f: [
    [
      [
        [0.85, 0.12],
        [0.7, 0.02],
        [0.55, 0],
        [0.42, 0.1],
        [0.38, 0.3],
        [0.38, 1],
      ],
      [
        [0.1, 0.4],
        [0.7, 0.4],
      ],
    ],
    [
      [
        [0.95, 0.1],
        [0.85, 0],
        [0.7, 0.02],
        [0.6, 0.15],
        [0.5, 0.5],
        [0.4, 0.85],
        [0.3, 0.98],
        [0.15, 1],
        [0.05, 0.92],
      ],
      [
        [0.3, 0.42],
        [0.8, 0.42],
      ],
    ],
  ],
  m: [
    [
      [
        [0, 0.05],
        [0, 0.65],
        [0, 0.2],
        [0.15, 0.03],
        [0.33, 0],
        [0.45, 0.12],
        [0.48, 0.65],
        [0.48, 0.2],
        [0.63, 0.03],
        [0.8, 0],
        [0.93, 0.12],
        [0.97, 0.65],
      ],
    ],
  ],
  s: [
    [
      [
        [0.85, 0.14],
        [0.65, 0.02],
        [0.4, 0],
        [0.18, 0.1],
        [0.14, 0.28],
        [0.3, 0.42],
        [0.62, 0.54],
        [0.84, 0.68],
        [0.86, 0.86],
        [0.66, 0.98],
        [0.38, 1],
        [0.12, 0.88],
      ],
    ],
  ],
  z: [
    [
      [
        [0.1, 0],
        [0.9, 0],
        [0.1, 1],
        [0.9, 1],
      ],
    ],
  ],
};

const toInk = (shape: Shape): Ink =>
  shape.map(stroke => stroke.map(([x, y]) => ({x, y})));

const TEMPLATES = (Object.keys(LETTER_SHAPES) as Letter[]).flatMap(letter =>
  LETTER_SHAPES[letter].map(shape => ({letter, cloud: toCloud(toInk(shape))})),
);

function letterDistances(ink: Ink): Record<Letter, number> {
  const cloud = toCloud(ink);
  const out = {p: Infinity, m: Infinity, f: Infinity, s: Infinity, z: Infinity};
  for (const template of TEMPLATES) {
    out[template.letter] = Math.min(
      out[template.letter],
      cloudMatch(cloud, template.cloud),
    );
  }
  return out;
}

export type LettersReading = {
  kind: 'level';
  level: DynamicLevel;
  /** Mean per-letter distance; lower is closer. */
  distance: number;
};

/**
 * Reads the ink as one dynamic level. Strokes are ordered left to right and every split into
 * one to three runs of neighbouring strokes is scored against every level of that length, so
 * a letter may take any number of strokes but one stroke cannot hold two letters.
 */
export function readLetters(ink: Ink): LettersReading | null {
  const count = ink.length;
  if (count === 0 || count > MAX_STROKES) return null;
  const centerX = (stroke: Point[]) => {
    const box = boundsOf([stroke]);
    return (box.minX + box.maxX) / 2;
  };
  const sorted = [...ink].sort((a, b) => centerX(a) - centerX(b));
  const cache = new Map<string, Record<Letter, number>>();
  const run = (from: number, to: number) => {
    const key = `${from}:${to}`;
    let distances = cache.get(key);
    if (!distances) {
      distances = letterDistances(sorted.slice(from, to));
      cache.set(key, distances);
    }
    return distances;
  };
  let best: LettersReading | null = null;
  const consider = (cuts: number[]) => {
    for (const level of DYNAMIC_LEVELS) {
      if (level.length !== cuts.length - 1) continue;
      let sum = 0;
      for (let i = 0; i < level.length; i++) {
        sum += run(cuts[i], cuts[i + 1])[level[i] as Letter];
      }
      const distance = sum / level.length;
      if (!best || distance < best.distance) {
        best = {kind: 'level', level, distance};
      }
    }
  };
  consider([0, count]);
  for (let a = 1; a < count; a++) {
    consider([0, a, count]);
    for (let b = a + 1; b < count; b++) consider([0, a, b, count]);
  }
  const reading = best as LettersReading | null;
  return reading && reading.distance <= REJECT_DISTANCE ? reading : null;
}

export type HairpinReading = {
  kind: 'hairpin';
  direction: 'crescendo' | 'decrescendo';
  /** Left and right ends of the ink. */
  x1: number;
  x2: number;
};

/**
 * A hairpin: two straight arms that meet at one end and open at the other, drawn as one
 * stroke with a corner or as two strokes. `unit` is the staff line spacing, so that sizes
 * are judged relative to the score and not in raw pixels.
 */
export function readHairpin(ink: Ink, unit: number): HairpinReading | null {
  if (ink.length > 2) return null;
  const box = boundsOf(ink);
  if (box.w < unit * 3 || box.w < 1.5 * box.h) return null;
  let arms: Point[][];
  if (ink.length === 1) {
    const points = ink[0];
    const total = pathLength(points);
    let walked = 0;
    let corner = -1;
    let cornerGap = Infinity;
    for (let i = 1; i < points.length - 1; i++) {
      walked += dist(points[i - 1], points[i]);
      if (points[i].x !== box.minX && points[i].x !== box.maxX) continue;
      const gap = Math.abs(walked / total - 0.5);
      if (gap < cornerGap) {
        cornerGap = gap;
        corner = i;
      }
    }
    if (corner < 0 || cornerGap > 0.25) return null;
    arms = [points.slice(0, corner + 1), points.slice(corner)];
  } else {
    arms = ink;
  }
  // Each arm as [left end, right end].
  const ends = arms.map(arm => {
    const a = arm[0];
    const b = arm[arm.length - 1];
    return a.x <= b.x ? [a, b] : [b, a];
  });
  for (let i = 0; i < 2; i++) {
    const chord = dist(ends[i][0], ends[i][1]);
    if (chord < 0.6 * box.w || pathLength(arms[i]) > 1.2 * chord) return null;
  }
  const leftGap = dist(ends[0][0], ends[1][0]);
  const rightGap = dist(ends[0][1], ends[1][1]);
  const closed = Math.min(leftGap, rightGap);
  const open = Math.max(leftGap, rightGap);
  if (open < unit * 0.7 || closed > 0.4 * open || closed > 0.25 * box.w) {
    return null;
  }
  return {
    kind: 'hairpin',
    direction: leftGap < rightGap ? 'crescendo' : 'decrescendo',
    x1: box.minX,
    x2: box.maxX,
  };
}

/** An X: two straight strokes with opposite slopes crossing near the middle of both. */
export function isCross(ink: Ink, unit: number): boolean {
  if (ink.length !== 2) return false;
  const segments = ink.map(stroke => {
    const a = stroke[0];
    const b = stroke[stroke.length - 1];
    return a.x <= b.x ? [a, b] : [b, a];
  });
  for (let i = 0; i < 2; i++) {
    const [a, b] = segments[i];
    if (
      b.x - a.x < unit ||
      Math.abs(b.y - a.y) < unit ||
      pathLength(ink[i]) > 1.25 * dist(a, b)
    ) {
      return false;
    }
  }
  const [[a, b], [c, d]] = segments;
  if ((b.y - a.y) * (d.y - c.y) >= 0) return false;
  const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den;
  const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
  return t > 0.2 && t < 0.8 && u > 0.2 && u < 0.8;
}

/**
 * Length of ink inside a box, in the unit of the points. Each segment is cut into pieces at
 * most `step` long and a piece counts with its own length when its middle is inside, so the
 * result does not depend on how densely the device samples the stroke.
 */
export function inkInBox(
  ink: Ink,
  box: {minX: number; minY: number; maxX: number; maxY: number},
  step: number,
): number {
  let total = 0;
  for (const stroke of ink) {
    for (let i = 1; i < stroke.length; i++) {
      const a = stroke[i - 1];
      const b = stroke[i];
      const length = dist(a, b);
      if (length === 0) continue;
      const pieces = Math.max(1, Math.ceil(length / step));
      for (let k = 0; k < pieces; k++) {
        const t = (k + 0.5) / pieces;
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t;
        if (x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY) {
          total += length / pieces;
        }
      }
    }
  }
  return total;
}

/** Strokes long enough to count; a tap or a dot is dropped. */
export function inked(ink: Ink, unit: number): Ink {
  return ink.filter(
    stroke => stroke.length > 1 && pathLength(stroke) > unit * 0.3,
  );
}
