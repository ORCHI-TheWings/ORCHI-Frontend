import type {Schemas} from '@/api/client';
import type {MeasureBox} from '@/score/sheets';
import {systemGeometry, type SystemGeometry} from '@/score/staff-geometry';

type Element = Schemas['MusicElement'];

/** A box in screen pixels of a sheet drawn at some width. */
export type ScreenBox = {
  measure: MeasureBox['measure'];
  x: number;
  y: number;
  width: number;
  height: number;
};

/** One staff line of a sheet: its measures left to right. */
export type StaffRow = ScreenBox[];

/** Boxes of one sheet scaled from its own pixels to the screen. */
export function screenBoxes(
  boxes: MeasureBox[],
  sheetKey: string,
  scale: number,
): ScreenBox[] {
  return boxes
    .filter(b => b.sheetKey === sheetKey)
    .map(b => ({
      measure: b.measure,
      x: b.x * scale,
      y: b.y * scale,
      width: b.width * scale,
      height: b.height * scale,
    }));
}

const middleY = (b: ScreenBox) => b.y + b.height / 2;

/**
 * The staff lines of a sheet, top to bottom. Boxes whose middles lie within half a staff of
 * each other are on the same line (a photo can be a little tilted, so a line's boxes are not
 * all at the same height).
 */
export function staffRows(boxes: ScreenBox[]): StaffRow[] {
  const sorted = [...boxes].sort((a, b) => middleY(a) - middleY(b));
  const rows: StaffRow[] = [];
  for (const box of sorted) {
    const row = rows.at(-1);
    const rowMiddle = row
      ? row.reduce((sum, b) => sum + middleY(b), 0) / row.length
      : null;
    if (
      row &&
      rowMiddle !== null &&
      Math.abs(middleY(box) - rowMiddle) < box.height * 0.75
    ) {
      row.push(box);
    } else {
      rows.push([box]);
    }
  }
  return rows.map(row => row.sort((a, b) => a.x - b.x));
}

/** The staff line spacing of a row: a box is as tall as its staff, four spaces. */
export function rowGap(row: StaffRow): number {
  const heights = row.map(b => b.height).sort((a, b) => a - b);
  return (heights[Math.floor(heights.length / 2)] ?? 0) / 4;
}

/** Index of the box of a row under x: the one it falls in, else the nearest. */
function indexAt(row: StaffRow, x: number): number {
  let best = 0;
  let bestDistance = Infinity;
  row.forEach((b, i) => {
    const distance =
      x < b.x ? b.x - x : x > b.x + b.width ? x - (b.x + b.width) : 0;
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
}

/**
 * The measure under a point of a sheet: the staff line whose middle is nearest vertically,
 * then the measure across. Null when the sheet has no measure boxes.
 */
export function boxAt(
  rows: StaffRow[],
  x: number,
  y: number,
): ScreenBox | null {
  let best: {row: StaffRow; distance: number} | null = null;
  for (const row of rows) {
    if (row.length === 0) continue;
    const middle = row.reduce((sum, b) => sum + middleY(b), 0) / row.length;
    const distance = Math.abs(y - middle);
    if (!best || distance < best.distance) best = {row, distance};
  }
  return best ? best.row[indexAt(best.row, x)] : null;
}

/**
 * One staff line laid out as the app's own staff system (StaffGeometry), so that what reads
 * smart pen ink and places symbols on the app's staff works on the original as it is.
 *
 * The measures of a printed line are not equally wide, while the app's system gives every
 * measure the same width. Each measure is stretched to that width on its own: a point inside
 * a measure keeps its place relative to the measure's bar lines, and its height relative to
 * the measure's own staff (a tilted photo). Coordinates outside the line continue the
 * nearest measure's stretch.
 */
export type RowLayout = {
  row: StaffRow;
  gap: number;
  geometry: SystemGeometry;
  /** A screen point of the sheet in the system's coordinates. */
  toSystem: (p: {x: number; y: number}) => {x: number; y: number};
  /** A point of the system back on the sheet, in measure `index`. */
  toSheet: (index: number, p: {x: number; y: number}) => {x: number; y: number};
  /** y of the staff's middle line on the screen, for choosing the row a stroke is on. */
  middle: number;
};

export function rowLayout(row: StaffRow): RowLayout {
  const gap = rowGap(row);
  const average =
    row.reduce((sum, b) => sum + b.width, 0) / Math.max(1, row.length);
  // No clef column: the original's clef lies outside the first measure box.
  const clefWidth = gap * 0.5;
  const geometry = systemGeometry(
    average * row.length + clefWidth + 2,
    gap,
    row.length,
    false,
  );
  const {staffTop} = geometry;
  const stretch = (b: ScreenBox) =>
    geometry.measureWidth / Math.max(1, b.width);
  return {
    row,
    gap,
    geometry,
    middle:
      row.reduce((sum, b) => sum + middleY(b), 0) / Math.max(1, row.length),
    toSystem: ({x, y}) => {
      const index = indexAt(row, x);
      const b = row[index];
      return {
        x: geometry.xOf(index) + (x - b.x) * stretch(b),
        y: staffTop + (y - b.y),
      };
    },
    toSheet: (index, {x, y}) => {
      const b = row[Math.min(Math.max(0, index), row.length - 1)];
      return {
        x: b.x + (x - geometry.xOf(index)) / stretch(b),
        y: b.y + (y - staffTop),
      };
    },
  };
}

/**
 * The row layout a group of strokes is on. Dynamics are written under their staff, so ink
 * between two lines belongs to the upper one: the lowest line whose staff starts above the
 * ink (with one space of slack), else the first line.
 */
export function rowForInk(
  layouts: RowLayout[],
  ink: {x: number; y: number}[][],
): RowLayout | null {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const stroke of ink) {
    for (const p of stroke) {
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  }
  if (!Number.isFinite(minY)) return null;
  const middle = (minY + maxY) / 2;
  const sorted = [...layouts].sort((a, b) => a.middle - b.middle);
  let best: RowLayout | null = sorted[0] ?? null;
  for (const layout of sorted) {
    if (layout.middle - layout.gap * 3 <= middle) best = layout;
  }
  return best;
}

/** Where an element is on its sheet, in the sheet's own pixels; null when unknown. */
export function elementBox(element: Element): {
  fileOrder: number;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
} | null {
  const {fileOrder, page, bbox} = element.sourcePosition as {
    fileOrder?: unknown;
    page?: unknown;
    bbox?: unknown;
  };
  if (typeof fileOrder !== 'number' || !bbox || typeof bbox !== 'object') {
    return null;
  }
  const {x, y, width, height} = bbox as Record<string, unknown>;
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof width !== 'number' ||
    typeof height !== 'number'
  ) {
    return null;
  }
  return {
    fileOrder,
    page: typeof page === 'number' ? page : 0,
    x,
    y,
    width,
    height,
  };
}

/** The middle of an element's glyph on a sheet drawn at `scale`; null when it is elsewhere. */
export function elementCenter(
  element: Element,
  sheet: {fileOrder: number; page: number},
  scale: number,
): {x: number; y: number} | null {
  const at = elementBox(element);
  if (!at || at.fileOrder !== sheet.fileOrder || at.page !== sheet.page) {
    return null;
  }
  return {
    x: (at.x + at.width / 2) * scale,
    y: (at.y + at.height / 2) * scale,
  };
}
