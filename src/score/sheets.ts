import type {Schemas} from '@/api/client';

type ScoreFile = Schemas['ScoreFile'];
type Measure = Schemas['Measure'];

/**
 * One page of the uploaded originals: a photo, or one page of a PDF. Everything drawn over
 * the score (marks, notes, the practice position) is placed on a sheet, so every screen
 * shows the same page with the same things in the same places.
 */
export type Sheet = {
  key: string;
  file: ScoreFile;
  fileOrder: number;
  /** Page inside the file, from 0. Always 0 for a photo. */
  page: number;
};

export const sheetKey = (fileOrder: number, page: number) =>
  `${fileOrder}:${page}`;

/** A measure's place on its sheet, in pixels of the original page. */
export type MeasureBox = {
  measure: Measure;
  sheetKey: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * The sheets a part is on, in page order. With measure positions, only the pages holding
 * the part's measures (a part's own pages, or every page of a full score); without any,
 * every photo, as nothing tells which pages are the part's.
 * TODO(needs confirmation: ORCHI-Backend page pixel size): PDF pages are left out until the
 * app can learn the pixel size the positions are given in.
 */
export function sheetsOfPart(files: ScoreFile[], measures: Measure[]): Sheet[] {
  const images = [...files]
    .filter(f => f.fileType === 'IMAGE')
    .sort((a, b) => a.fileOrder - b.fileOrder);
  const used = new Set<string>();
  for (const m of measures) {
    const at = m.sourcePosition;
    if (at) used.add(sheetKey(at.fileOrder, at.page));
  }
  return images
    .map(file => ({
      key: sheetKey(file.fileOrder, 0),
      file,
      fileOrder: file.fileOrder,
      page: 0,
    }))
    .filter(sheet => used.size === 0 || used.has(sheet.key));
}

/** Measures that have a box on a page, with that box. */
export function measureBoxes(measures: Measure[]): MeasureBox[] {
  const boxes: MeasureBox[] = [];
  for (const measure of measures) {
    const at = measure.sourcePosition;
    if (!at?.bbox) continue;
    boxes.push({
      measure,
      sheetKey: sheetKey(at.fileOrder, at.page),
      ...at.bbox,
    });
  }
  return boxes;
}

/**
 * The staff line gap on a sheet in its pixels, from the measures on it (a measure box is
 * as tall as its staff, four gaps). Memo text is sized from it, as on the staff.
 */
export function staffGapOf(boxes: MeasureBox[], key: string): number | null {
  const heights = boxes
    .filter(b => b.sheetKey === key)
    .map(b => b.height)
    .sort((a, b) => a - b);
  if (heights.length === 0) return null;
  return heights[Math.floor(heights.length / 2)] / 4;
}

/** The sheet a measure is on, as an index into `sheets`; -1 when it has no place. */
export function sheetIndexOf(sheets: Sheet[], measure: Measure): number {
  const at = measure.sourcePosition;
  if (!at) return -1;
  return sheets.findIndex(s => s.key === sheetKey(at.fileOrder, at.page));
}

/** "41–60": the measures on each sheet, first to last, by sheet key. */
export function measureRanges(boxes: MeasureBox[]): Record<string, string> {
  const ranges: Record<string, {first: string; last: string}> = {};
  for (const box of boxes) {
    const n = box.measure.displayNumber;
    const range = ranges[box.sheetKey];
    if (range) range.last = n;
    else ranges[box.sheetKey] = {first: n, last: n};
  }
  return Object.fromEntries(
    Object.entries(ranges).map(([key, r]) => [
      key,
      r.first === r.last ? r.first : `${r.first}–${r.last}`,
    ]),
  );
}
