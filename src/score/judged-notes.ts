import type {Schemas} from '@/api/client';
import type {NoteMark} from '@/components/score/score-marks';
import {elementBox, elementCenter} from '@/score/original-geometry';

type Element = Schemas['MusicElement'];

/** A judged note on the original: the middle of its glyph and its mark. */
export type JudgedNote = {
  elementId: string;
  x: number;
  y: number;
  mark: NoteMark;
};

/** A judged note whose place on the page is unknown: which note of its measure it is. */
export type UnplacedNote = {
  elementId: string;
  /** 1 for the first note of the measure; the notes of a chord count as one. */
  order: number;
  mark: NoteMark;
};

/**
 * The wrong notes to mark on one sheet drawn at `scale`. The recognizer may give a position
 * for the measures only: its notes are then returned by measure in `unplaced`, to be marked
 * above the measure. Their place is not guessed from the beat, since printed notes are not
 * evenly spaced and the ring could end up on the note beside it.
 */
export function judgedNotes(
  elements: Element[],
  noteMarks: Record<string, NoteMark | undefined>,
  sheet: {fileOrder: number; page: number},
  scale: number,
): {notes: JudgedNote[]; unplaced: Record<string, UnplacedNote[]>} {
  const notes: JudgedNote[] = [];
  const unplaced: Record<string, UnplacedNote[]> = {};
  for (const element of elements) {
    const mark = noteMarks[element.elementId];
    if (!mark) continue;
    const {elementId, measureId} = element;
    if (elementBox(element)) {
      const center = elementCenter(element, sheet, scale);
      if (center) notes.push({elementId, ...center, mark});
      continue;
    }
    (unplaced[measureId] ??= []).push({
      elementId,
      order: orderInMeasure(elements, element),
      mark,
    });
  }
  for (const list of Object.values(unplaced)) {
    list.sort((a, b) => a.order - b.order);
  }
  return {notes, unplaced};
}

function orderInMeasure(elements: Element[], element: Element): number {
  const earlier = new Set<number>();
  for (const e of elements) {
    if (
      e.elementType === 'NOTE' &&
      e.measureId === element.measureId &&
      e.beatOffset < element.beatOffset
    ) {
      earlier.add(e.beatOffset);
    }
  }
  return earlier.size + 1;
}
