import {
  coversWholeMeasure,
  isDynamicLevel,
  type PlacedSymbol,
} from '@/score/notation';

export function systemHeight(gap: number): number {
  return gap * 13;
}

/** Where one symbol below the staff is drawn. */
export type SymbolSlot = {
  /** Left edge, or the middle when `centered`. */
  x: number;
  /** Width of a crescendo or decrescendo; the rough width of the letters otherwise. */
  width: number;
  /** Letters centered on `x` (a symbol placed at a beat) instead of starting there. */
  centered: boolean;
};

/**
 * Positions inside one staff system. The smart pen, which has to know which measure, beat
 * and symbol a stroke touched, reads them from here; a line of the originals is laid out as
 * such a system (original-geometry), and added symbols are placed with it.
 */
export function systemGeometry(
  width: number,
  gap: number,
  measureCount: number,
  showClef = true,
) {
  const staffTop = gap * 5;
  const staffBottom = staffTop + gap * 4;
  const clefWidth = showClef ? gap * 4.2 : gap * 0.5;
  const left = 1;
  const usable = Math.max(1, width - clefWidth - left - 1);
  const measureWidth = usable / Math.max(1, measureCount);
  const xOf = (index: number) => left + clefWidth + index * measureWidth;
  /** x where a beat of the measure starts. A measure is laid out as four beats. */
  const xAtBeat = (index: number, beat: number) =>
    xOf(index) + gap * 1.4 + (beat / 4) * (measureWidth - gap * 2.4);
  /** Center of a note head at a beat. */
  const noteX = (index: number, beat: number) =>
    xAtBeat(index, beat) + gap * 0.7;
  const symbolY = staffBottom + gap * 2.6;

  /** Slots of a measure's symbols, in the order given. */
  const symbolSlots = (
    index: number,
    symbols: PlacedSymbol[],
  ): SymbolSlot[] => {
    let column = 0;
    const markWidth = (placed: PlacedSymbol) =>
      gap * 1.3 * (isDynamicLevel(placed.symbol) ? placed.symbol.length : 1);
    // Beats that carry a level, so that a hairpin from the same note starts after the letters.
    const levelWidthAt = new Map<number, number>();
    for (const placed of symbols) {
      if (isDynamicLevel(placed.symbol) && !coversWholeMeasure(placed)) {
        levelWidthAt.set(placed.beatOffset ?? 0, markWidth(placed));
      }
    }
    return symbols.map(placed => {
      const hairpin =
        placed.symbol === 'crescendo' || placed.symbol === 'decrescendo';
      const lettersWidth = markWidth(placed);
      if (coversWholeMeasure(placed)) {
        const x = xOf(index) + gap * 1.2 + column * gap * 3.2;
        column += 1;
        return {
          x,
          width: hairpin
            ? Math.min(measureWidth - gap * 2, gap * 9)
            : lettersWidth,
          centered: false,
        };
      }
      const beat = placed.beatOffset ?? 0;
      const x = noteX(index, beat);
      if (!hairpin) return {x, width: lettersWidth, centered: true};
      const level = levelWidthAt.get(beat);
      const start = level === undefined ? x : x + level / 2 + gap * 0.4;
      const end = noteX(index, beat + (placed.duration ?? 0));
      return {x: start, width: Math.max(gap, end - start), centered: false};
    });
  };

  return {
    height: systemHeight(gap),
    staffTop,
    staffBottom,
    left,
    clefWidth,
    measureWidth,
    xOf,
    xAtBeat,
    noteX,
    /** y of a staff step (0 = bottom line, 8 = top line). */
    stepY: (step: number) => staffBottom - (step * gap) / 2,
    symbolY,
    symbolSlots,
    /** Index of the measure under x, clamped to the system. */
    measureIndexAt: (x: number) =>
      Math.min(
        Math.max(0, measureCount - 1),
        Math.max(0, Math.floor((x - left - clefWidth) / measureWidth)),
      ),
  };
}

export type SystemGeometry = ReturnType<typeof systemGeometry>;
