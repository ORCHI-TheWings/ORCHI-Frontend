import {useState} from 'react';

import type {EditBuffer} from '@/hooks/use-edit-buffer';
import {strokeBody} from '@/score/annotations';
import {SYMBOL_LABELS} from '@/score/notation';
import {rowForInk, type RowLayout} from '@/score/original-geometry';
import {
  interpretInk,
  type PenReading,
  type PenSymbol,
  type PenSystem,
} from '@/score/pen/interpret';

type Editor = EditBuffer;
type Strokes = [number, number][][];

/** "2박" for beat offset 1; half beats read "2.5박". */
const beatText = (beatOffset: number) => `${beatOffset + 1}박`;

const NOT_A_SYMBOL: Record<
  Extract<PenReading, {kind: 'ink'}>['reason'],
  string
> = {
  unread: '기호로 읽지 못해 필기로 남겼어요.',
  acrossMeasures:
    '크레센도와 데크레센도는 한 마디 안에 그려야 기호로 바뀌어요. 필기로 남겼어요.',
  tooShort: '음표 두 개 이상에 걸쳐 그려야 기호로 바뀌어요. 필기로 남겼어요.',
};

/** What the strokes were read as, in words, and the button that applies it. */
function describe(reading: Exclude<PenReading, {kind: 'ink'}>): {
  question: string;
  accept: string;
} {
  switch (reading.kind) {
    case 'symbol': {
      const {measure, symbol, beatOffset, duration} = reading;
      const where = `${measure.displayNumber}마디`;
      const label = SYMBOL_LABELS[symbol];
      return {
        question:
          duration > 0
            ? `${where} ${beatText(beatOffset)}부터 ${beatText(beatOffset + duration)}까지 ${label}로 읽었어요.`
            : `${where} ${beatText(beatOffset)}에 ${label}로 읽었어요.`,
        accept: '기호로 넣기',
      };
    }
    case 'exclude':
      return {
        question: `${reading.measure.displayNumber}마디에 친 X를 마디 제외로 읽었어요.`,
        accept: '마디 제외',
      };
    case 'include':
      return {
        question: `${reading.measure.displayNumber}마디는 제외한 마디예요. X를 제외 취소로 읽었어요.`,
        accept: '다시 포함',
      };
    case 'erase':
      return {
        question: `덮어 그린 기호 ${reading.elements.length}개를 지울까요?`,
        accept: '기호 지우기',
      };
  }
}

/** Strokes read as a symbol, an exclusion or a deletion, waiting for the user to accept. */
export type PenProposal = {
  pageIndex: number;
  strokes: Strokes;
  reading: Exclude<PenReading, {kind: 'ink'}>;
  question: string;
  accept: string;
};

/**
 * Reads smart pen strokes and turns them into draft changes: a dynamic level or a hairpin
 * becomes a symbol at its beat, an X over a measure excludes the measure, and ink covering
 * symbols the user added removes them.
 *
 * A reading is never applied by itself. Shapes are matched loosely and ordinary marks can be
 * read as symbols, so the reading is shown as a `proposal` and the user accepts it, keeps the
 * strokes as plain handwriting, or discards them (requirements §4.5: a handwriting reading
 * needs a step to check the result). Strokes that read as nothing are saved as handwriting
 * at once. Until a save succeeds the strokes stay on screen.
 */
/** A page of the originals as the smart pen reads it. */
export type PenSheet = {
  /** Which original page it is, kept with strokes saved as handwriting. */
  at: {fileOrder: number; page: number};
  /** Its width on screen: stroke points are divided by it. */
  width: number;
  /** Its staff lines, in screen pixels. */
  rows: RowLayout[];
};

export function useSmartPen({
  editor,
  sheetOf,
  symbols,
  scorePartId,
  onHandwritingSaved,
}: {
  editor: Editor;
  /** The part being edited; handwriting is kept on it. */
  scorePartId: string;
  /** The page with index `pageIndex`; null until it is laid out. */
  sheetOf: (pageIndex: number) => PenSheet | null;
  /** Symbols drawn under each measure, in drawing order, by measureId. */
  symbols: Record<string, {symbols: PenSymbol[]} | undefined>;
  /** Strokes were saved as handwriting: the screen should be showing handwriting. */
  onHandwritingSaved?: () => void;
}) {
  const [proposal, setProposal] = useState<PenProposal | null>(null);
  /** Strokes that read as nothing and are being saved, or could not be saved yet. */
  const [unsaved, setUnsaved] = useState<{
    pageIndex: number;
    strokes: Strokes;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const saveAsHandwriting = async (
    pageIndex: number,
    strokes: Strokes,
    message: string,
  ) => {
    setUnsaved({pageIndex, strokes});
    const sheet = sheetOf(pageIndex);
    if (!sheet) {
      setNotice('필기를 아직 저장하지 못했어요.');
      return;
    }
    // Saved with the editor's other edits as shared notes, as with the pen tool.
    const saved = await editor.addAnnotations(
      '펜 필기 추가',
      strokes.map(points =>
        strokeBody(sheet.at, points, 'pen', undefined, scorePartId),
      ),
    );
    if (!saved) {
      // Another change was being saved, or the request failed (the editor shows why).
      setNotice('필기를 아직 저장하지 못했어요.');
      return;
    }
    setUnsaved(null);
    setNotice(message);
    onHandwritingSaved?.();
  };

  /** Strokes of one group, from the layer of `pageIndex`. */
  const onInk = (pageIndex: number, strokes: Strokes) => {
    const sheet = sheetOf(pageIndex);
    const width = sheet?.width ?? 0;
    // Stroke points are stored divided by the page width (StrokeLayer).
    const ink = strokes.map(stroke =>
      stroke.map(([x, y]) => ({x: x * width, y: y * width})),
    );
    // The staff line the ink is on, laid out as the app's staff system (original-geometry):
    // the reading works on that system's coordinates.
    const row = sheet ? rowForInk(sheet.rows, ink) : null;
    const systems: PenSystem[] = row
      ? [
          {
            left: 0,
            top: 0,
            geometry: row.geometry,
            measures: row.row.map(({measure}) => ({
              measure,
              elements: editor.elements.filter(
                e => e.measureId === measure.measureId,
              ),
              symbols: symbols[measure.measureId]?.symbols ?? [],
            })),
          },
        ]
      : [];
    const reading = interpretInk(
      row ? ink.map(stroke => stroke.map(row.toSystem)) : ink,
      systems,
      row?.gap ?? 1,
    );
    setNotice(null);
    if (reading.kind === 'ink') {
      void saveAsHandwriting(pageIndex, strokes, NOT_A_SYMBOL[reading.reason]);
      return;
    }
    setProposal({pageIndex, strokes, reading, ...describe(reading)});
  };

  /** Tries again to save strokes whose save did not go through. */
  const retrySave = () => {
    if (!unsaved) return;
    void saveAsHandwriting(
      unsaved.pageIndex,
      unsaved.strokes,
      '필기로 남겼어요.',
    );
  };

  /** Applies the proposal. It stays, with the editor error, when the save fails. */
  const accept = async () => {
    if (!proposal) return;
    const {reading} = proposal;
    let saved: boolean;
    switch (reading.kind) {
      case 'symbol': {
        const {measure, symbol, beatOffset, duration} = reading;
        saved = await editor.addElement(
          `${measure.displayNumber}마디 ${SYMBOL_LABELS[symbol]} 추가`,
          measure.measureId,
          {
            beatOffset,
            duration,
            valuePayload: {symbol},
            sourcePosition: {},
          },
        );
        break;
      }
      case 'exclude':
        saved = await editor.setExcluded(
          `${reading.measure.displayNumber}마디 제외`,
          reading.measure.measureId,
          true,
        );
        break;
      case 'include':
        saved = await editor.setExcluded(
          `${reading.measure.displayNumber}마디 제외 취소`,
          reading.measure.measureId,
          false,
        );
        break;
      case 'erase':
        saved = await editor.removeMany('기호 지우기', {
          annotations: [],
          elements: reading.elements,
        });
        break;
    }
    if (saved) setProposal(null);
  };

  /** Keeps the proposal's strokes as plain handwriting instead. */
  const keepAsHandwriting = () => {
    if (!proposal) return;
    const {pageIndex, strokes} = proposal;
    setProposal(null);
    void saveAsHandwriting(pageIndex, strokes, '필기로 남겼어요.');
  };

  return {
    proposal,
    notice,
    /** Strokes to keep drawn on a page: read but not accepted or saved yet. */
    heldStrokes: (pageIndex: number): Strokes =>
      proposal?.pageIndex === pageIndex
        ? proposal.strokes
        : unsaved?.pageIndex === pageIndex
          ? unsaved.strokes
          : [],
    /** Strokes wait for a decision or a save: no new strokes are taken until then. */
    waiting: proposal !== null || unsaved !== null,
    canRetrySave: unsaved !== null,
    onInk,
    accept,
    keepAsHandwriting,
    retrySave,
    discard: () => {
      setProposal(null);
      setUnsaved(null);
      setNotice(null);
    },
  };
}
