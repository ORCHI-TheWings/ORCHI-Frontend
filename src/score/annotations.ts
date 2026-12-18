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
