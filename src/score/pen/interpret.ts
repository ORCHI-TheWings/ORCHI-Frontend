import type {
  DynamicSymbol,
  Measure,
  MusicElement,
  PlacedSymbol,
} from '@/score/notation';
import {
  boundsOf,
  inkInBox,
  inked,
  isCross,
  readHairpin,
  readLetters,
  type Ink,
} from '@/score/pen/recognizer';
import type {SystemGeometry} from '@/score/staff-geometry';

/** A symbol drawn below a measure, with the element it comes from when it has one. */
export type PenSymbol = PlacedSymbol & {element?: MusicElement};

export type PenMeasure = {
  measure: Measure;
  elements: MusicElement[];
  /** In the order they are drawn (StaffSystem `marks`). */
  symbols: PenSymbol[];
};

/** One staff system as laid out on the page the ink was drawn on. */
export type PenSystem = {
  /** Top-left corner of the system on the page. */
  left: number;
  top: number;
  geometry: SystemGeometry;
  measures: PenMeasure[];
};

/** What a group of smart pen strokes means. */
export type PenReading =
  | {
      kind: 'symbol';
      measure: Measure;
      symbol: DynamicSymbol;
      beatOffset: number;
      duration: number;
    }
  | {kind: 'exclude'; measure: Measure}
  /** An X over a measure already left out: bring it back (the X toggles, like the old tool). */
  | {kind: 'include'; measure: Measure}
  | {kind: 'erase'; elements: MusicElement[]}
  /** Not turned into anything: the caller keeps the strokes as plain handwriting. */
  | {
      kind: 'ink';
      reason: 'unread' | 'acrossMeasures' | 'tooShort';
    };

/** Beat offsets a symbol can attach to: the note onsets, or the four beats of an empty measure. */
function onsets(measure: PenMeasure): number[] {
  const notes = measure.elements
    .filter(e => e.elementType === 'NOTE')
    .map(e => e.beatOffset);
  return notes.length > 0 ? [...new Set(notes)] : [0, 1, 2, 3];
}

/**
 * Reads smart pen ink drawn on a page. `ink` and the systems use page coordinates; `gap` is
 * the staff line spacing, the unit every size is judged by.
 *
 * Order: an X over one measure; a scribble covering symbols the user added (so that striking a
 * symbol out never adds another one); then, only for ink written in the row below the staff
 * where dynamics go, a hairpin or a dynamic level. Anything else stays handwriting, which is
 * display only (EDIT-003). The caller shows the reading and applies it only when the user
 * accepts it: shapes are matched loosely, so ordinary marks can be read as symbols.
 */
export function interpretInk(
  ink: Ink,
  systems: PenSystem[],
  gap: number,
): PenReading {
  const unread: PenReading = {kind: 'ink', reason: 'unread'};
  const strokes = inked(ink, gap);
  if (strokes.length === 0 || systems.length === 0) return unread;
  const pageBox = boundsOf(strokes);
  const pageMiddle = (pageBox.minY + pageBox.maxY) / 2;
  const middleOf = (s: PenSystem) => s.top + s.geometry.height / 2;
  const system = systems.reduce((best, s) =>
    Math.abs(middleOf(s) - pageMiddle) < Math.abs(middleOf(best) - pageMiddle)
      ? s
      : best,
  );
  const {geometry} = system;
  const count = system.measures.length;
  const local = strokes.map(stroke =>
    stroke.map(p => ({x: p.x - system.left, y: p.y - system.top})),
  );
  const box = boundsOf(local);
  const middleX = (box.minX + box.maxX) / 2;
  const middleY = (box.minY + box.maxY) / 2;
  // Ink over the clef, in the page margins or outside the measures belongs to no measure.
  if (
    count === 0 ||
    box.minX < geometry.xOf(0) - gap ||
    box.maxX > geometry.xOf(count) + gap
  ) {
    return unread;
  }
  const index = geometry.measureIndexAt(middleX);
  const target = system.measures[index];

  const nearestOnset = (measureIndex: number, x: number) =>
    onsets(system.measures[measureIndex]).reduce((best, beat) =>
      Math.abs(geometry.noteX(measureIndex, beat) - x) <
      Math.abs(geometry.noteX(measureIndex, best) - x)
        ? beat
        : best,
    );

  // An X over the staff of one measure, at least half the measure wide and most of the staff
  // high: leave the measure out of practice (EDIT-004 마디 단위 삭제 = exclude). The measure
  // and its number stay. An X reaching into a neighbouring measure names no single measure.
  const measureLeft = geometry.xOf(index);
  if (
    isCross(local, gap) &&
    box.w >= geometry.measureWidth * 0.5 &&
    box.h >= gap * 2.5 &&
    box.minX >= measureLeft - geometry.measureWidth * 0.1 &&
    box.maxX <= measureLeft + geometry.measureWidth * 1.1 &&
    middleY >= geometry.staffTop - gap &&
    middleY <= geometry.staffBottom + gap
  ) {
    return {
      kind: target.measure.isExcluded ? 'include' : 'exclude',
      measure: target.measure,
    };
  }

  // Ink covering symbols the user added removes them, whatever shape it has. Recognized
  // symbols of the original score are left alone, like the eraser tool (EDIT-002).
  const covered: MusicElement[] = [];
  let inkOnSymbols = 0;
  system.measures.forEach((measure, measureIndex) => {
    geometry.symbolSlots(measureIndex, measure.symbols).forEach((slot, i) => {
      const element = measure.symbols[i].element;
      if (!element || element.recognitionStatus !== 'USER_ADDED') return;
      const width = slot.width + gap * 0.6;
      const minX =
        (slot.centered ? slot.x - slot.width / 2 : slot.x) - gap * 0.3;
      const maxX = minX + width;
      // The ink has to reach across at least half of the symbol: a scribble over a level
      // must not also take the hairpin that starts at the same note.
      const across = Math.min(box.maxX, maxX) - Math.max(box.minX, minX);
      if (across < width * 0.5) return;
      const length = inkInBox(
        local,
        {
          minX,
          maxX,
          minY: geometry.symbolY - gap * 1.4,
          maxY: geometry.symbolY + gap * 1.4,
        },
        gap * 0.3,
      );
      // One line through the box is about as long as the box at most (its diagonal is
      // 3.1 × gap for a single letter): an underline, a slur or a strike does not cover it.
      if (length >= Math.max(gap * 3.5, width * 1.3)) {
        covered.push(element);
        inkOnSymbols += length;
      }
    });
  });
  // Most of the ink has to lie on the symbols it removes. A hairpin drawn from a note that
  // already carries a level runs through the level, but most of it lies beyond.
  const everywhere = {
    minX: -Infinity,
    maxX: Infinity,
    minY: -Infinity,
    maxY: Infinity,
  };
  if (
    covered.length > 0 &&
    inkOnSymbols >= inkInBox(local, everywhere, gap * 0.3) * 0.6
  ) {
    return {kind: 'erase', elements: covered};
  }

  // Dynamics are written in the row below the staff. Ink on the staff, above it or far below
  // is not read as one.
  if (
    middleY < geometry.staffBottom + gap * 0.5 ||
    middleY > geometry.staffBottom + gap * 6
  ) {
    return unread;
  }

  const hairpin = box.h <= gap * 3 ? readHairpin(local, gap) : null;
  if (hairpin) {
    const from = geometry.measureIndexAt(hairpin.x1);
    const to = geometry.measureIndexAt(hairpin.x2);
    // TODO(needs confirmation: api-spec §5.12): a MusicElement belongs to one measure and the
    // spec has no range across measures, so a hairpin over a bar line is not converted.
    if (from !== to) return {kind: 'ink', reason: 'acrossMeasures'};
    const start = nearestOnset(from, hairpin.x1);
    const end = nearestOnset(from, hairpin.x2);
    if (end <= start) return {kind: 'ink', reason: 'tooShort'};
    // TODO(needs confirmation: api-spec §5.12): the meaning of a symbol's beatOffset and
    // duration is not specified. A hairpin is stored from the onset of its first note to the
    // onset of its last note.
    return {
      kind: 'symbol',
      measure: system.measures[from].measure,
      symbol: hairpin.direction,
      beatOffset: start,
      duration: end - start,
    };
  }

  // Letters about as tall as dynamics are written: between one and five staff spaces.
  const letters =
    box.h >= gap * 1.2 && box.h <= gap * 5 ? readLetters(local) : null;
  if (letters) {
    return {
      kind: 'symbol',
      measure: target.measure,
      symbol: letters.level,
      beatOffset: nearestOnset(index, middleX),
      duration: 0,
    };
  }

  return unread;
}
