import type {Schemas} from '@/api/client';
import {isDynamicSymbol, type DynamicSymbol} from '@/score/notation';
import {HIGHLIGHTER_COLORS, INK, isColor, TEXT_SCALES} from '@/score/pen-style';

type Annotation = Schemas['Annotation'];

/*
 * Annotation.sourcePosition / contentPayload are untyped objects in the spec
 * (api-spec §5.13). The demo uses:
 * Notes are placed on the uploaded original pages: `fileOrder` is the file (ScoreFile.fileOrder)
 * and `page` the page inside it (0 for a photo), as in Measure.sourcePosition. Notes saved
 * before that (no `fileOrder`) were placed on the app's own drawn pages; they are not shown.
 *   STROKE: sourcePosition {fileOrder, page, points: [[x, y], …], scorePartId?} (x, y divided by page
 *           width; strokes are not tied to a measure, so the part they were drawn on is kept),
 *           contentPayload {tool: 'pen' | 'highlighter', color?: '#RRGGBB', width?: px}
 *   MEMO:   sourcePosition {fileOrder, page, x, y, h?} (divided by page width: with h, the top-left
 *           corner and line height of the box it was written in; without h, the middle of
 *           where it was tapped; older memos have none and sit above their measure),
 *           contentPayload {text, color?: '#RRGGBB', size?: 0–4}
 *   SYMBOL: contentPayload {symbol}
 * TODO(needs confirmation: api-spec §5.13 Annotation payloads): replace with the spec's format.
 */

export type StrokeTool = 'pen' | 'highlighter';

export type Stroke = {
  annotation: Annotation;
  /** The original file it is on; none for strokes saved on the app's drawn pages. */
  fileOrder?: number;
  page: number;
  points: [number, number][];
  tool: StrokeTool;
  color: string;
  /** Line width in px at fit width. */
  width: number;
  /** The part it was drawn on; strokes saved before this was kept have none. */
  scorePartId?: string;
};

/** How strokes saved before colors and sizes existed are drawn. */
const STROKE_DEFAULTS: Record<StrokeTool, {color: string; width: number}> = {
  pen: {color: INK, width: 2},
  highlighter: {color: HIGHLIGHTER_COLORS[0], width: 14},
};

const isWidth = (value: unknown): value is number =>
  typeof value === 'number' && value > 0 && value <= 40;

export function readStroke(annotation: Annotation): Stroke | null {
  if (annotation.annotationType !== 'STROKE') return null;
  const {fileOrder, page, points} = annotation.sourcePosition;
  if (typeof page !== 'number' || !Array.isArray(points)) return null;
  const valid = points.filter(
    (p): p is [number, number] =>
      Array.isArray(p) &&
      p.length === 2 &&
      typeof p[0] === 'number' &&
      typeof p[1] === 'number',
  );
  const payload = annotation.contentPayload;
  const part = annotation.sourcePosition.scorePartId;
  const tool = payload.tool === 'highlighter' ? 'highlighter' : 'pen';
  return {
    annotation,
    ...(typeof fileOrder === 'number' ? {fileOrder} : {}),
    page,
    points: valid,
    tool,
    color: isColor(payload.color) ? payload.color : STROKE_DEFAULTS[tool].color,
    width: isWidth(payload.width) ? payload.width : STROKE_DEFAULTS[tool].width,
    scorePartId: typeof part === 'string' ? part : undefined,
  };
}

/** Whether a stroke or memo is on this page of the originals. */
export function onSheet(
  at: {fileOrder?: number; page: number} | undefined,
  sheet: {fileOrder: number; page: number},
): boolean {
  return at?.fileOrder === sheet.fileOrder && at.page === sheet.page;
}

/** Strokes of one part. Old strokes without a part show on every part, as before. */
export function onPart(stroke: Stroke, scorePartId: string): boolean {
  return stroke.scorePartId === undefined || stroke.scorePartId === scorePartId;
}

/** A stroke drawn on a page of the originals (`at`), its points divided by the page width. */
export function strokeBody(
  at: {fileOrder: number; page: number},
  points: [number, number][],
  tool: StrokeTool,
  style: {color: string; width: number} = STROKE_DEFAULTS[tool],
  scorePartId?: string,
): Schemas['SharedAnnotationAddition'] {
  const {fileOrder, page} = at;
  return {
    measureId: null,
    sourcePosition: scorePartId
      ? {fileOrder, page, points, scorePartId}
      : {fileOrder, page, points},
    annotationType: 'STROKE',
    contentPayload: {tool, color: style.color, width: style.width},
  };
}

/** Text written on a measure, with its color and size (a TEXT_SCALES index). */
export type Memo = {
  text: string;
  color: string;
  size: number;
  /** Drawn faintly: shared notes while writing my own (내 메모). */
  faded?: boolean;
  /**
   * Where it was written on the page, divided by page width; none = above its measure. With
   * `h` it is a box (top-left corner, line height), otherwise the middle of a tap.
   */
  at?: {fileOrder?: number; page: number; x: number; y: number; h?: number};
  /** The note it came from, to select, move or resize it. */
  annotationId?: string;
};

const DEFAULT_MEMO_SIZE = 2;

export function readMemo(annotation: Annotation): Memo | null {
  if (annotation.annotationType !== 'MEMO') return null;
  const {text, color, size} = annotation.contentPayload;
  if (typeof text !== 'string') return null;
  const {fileOrder, page, x, y, h} = annotation.sourcePosition ?? {};
  const placed =
    typeof page === 'number' && typeof x === 'number' && typeof y === 'number';
  const boxed = typeof h === 'number' && h > 0;
  const file = typeof fileOrder === 'number' ? {fileOrder} : {};
  return {
    text,
    annotationId: annotation.annotationId,
    ...(placed
      ? {at: boxed ? {...file, page, x, y, h} : {...file, page, x, y}}
      : {}),
    color: isColor(color) ? color : INK,
    size:
      typeof size === 'number' && TEXT_SCALES[size] !== undefined
        ? size
        : DEFAULT_MEMO_SIZE,
  };
}

export function readSymbol(annotation: Annotation): DynamicSymbol | null {
  if (annotation.annotationType !== 'SYMBOL') return null;
  const symbol = annotation.contentPayload.symbol;
  return isDynamicSymbol(symbol) ? symbol : null;
}

/** Which notes to draw (EDIT-007, #41): all, my private notes, or the shared ones. */
/** 모두 보기 · 내 필기만 · 공유 필기만 · 숨기기. */
export type NoteFilter = 'ALL' | 'MINE' | 'SHARED' | 'NONE';

/**
 * 내 필기 is PRIVATE (only its author sees it), 공유 필기 is SHARED (written in a draft and
 * seen by everyone once published), as api-spec E-15 splits them.
 */
export function passesNoteFilter(
  annotation: Annotation,
  filter: NoteFilter,
): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'NONE') return false;
  return filter === 'MINE'
    ? annotation.visibility === 'PRIVATE'
    : annotation.visibility === 'SHARED';
}

/** The filter is worth showing only when both kinds of notes are there to tell apart. */
export function hasBothNoteKinds(annotations: Annotation[]): boolean {
  return (
    annotations.some(a => a.visibility === 'PRIVATE') &&
    annotations.some(a => a.visibility === 'SHARED')
  );
}
