import type {Schemas} from '@/api/client';
import {isDynamicSymbol, type DynamicSymbol} from '@/score/notation';

type Annotation = Schemas['Annotation'];

/*
 * Annotation.sourcePosition / contentPayload are untyped objects in the spec
 * (api-spec §5.13). The demo uses:
 *   STROKE: sourcePosition {page, points: [[x, y], …]} (x, y divided by page width),
 *           contentPayload {tool: 'pen' | 'highlighter'}
 *   MEMO:   contentPayload {text}
 *   SYMBOL: contentPayload {symbol}
 * TODO(needs confirmation: api-spec §5.13 Annotation payloads): replace with the spec's format.
 */

export type StrokeTool = 'pen' | 'highlighter';

export type Stroke = {
  annotation: Annotation;
  page: number;
  points: [number, number][];
  tool: StrokeTool;
};

export function readStroke(annotation: Annotation): Stroke | null {
  if (annotation.annotationType !== 'STROKE') return null;
  const {page, points} = annotation.sourcePosition;
  if (typeof page !== 'number' || !Array.isArray(points)) return null;
  const valid = points.filter(
    (p): p is [number, number] =>
      Array.isArray(p) &&
      p.length === 2 &&
      typeof p[0] === 'number' &&
      typeof p[1] === 'number',
  );
  const tool =
    annotation.contentPayload.tool === 'highlighter' ? 'highlighter' : 'pen';
  return {annotation, page, points: valid, tool};
}

export function strokeBody(
  page: number,
  points: [number, number][],
  tool: StrokeTool,
): Schemas['AnnotationCreateRequest'] {
  return {
    measureId: null,
    sourcePosition: {page, points},
    annotationType: 'STROKE',
    contentPayload: {tool},
    visibility: 'SHARED',
  };
}

export function readMemo(annotation: Annotation): string | null {
  if (annotation.annotationType !== 'MEMO') return null;
  const text = annotation.contentPayload.text;
  return typeof text === 'string' ? text : null;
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
