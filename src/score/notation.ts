import type {Schemas} from '@/api/client';

export type Measure = Schemas['Measure'];
export type MusicElement = Schemas['MusicElement'];

/*
 * Readers for MusicElement.valuePayload. The spec leaves the payload shape open
 * (api-spec §5.12 `valuePayload` is an object), so these follow the shape used by
 * src/mocks/.
 * TODO(needs confirmation: api-spec §5.12 MusicElement.valuePayload): replace with the
 * recognition worker's real format.
 */

export type DynamicSymbol =
  'p' | 'f' | 'crescendo' | 'decrescendo' | 'accent' | 'staccato';

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;

/** Diatonic steps above the bottom staff line (E4 = 0, F5 = 8). */
export function pitchToStaffStep(pitch: string): number | null {
  const match = /^([A-G])(#|b)?(\d)$/.exec(pitch);
  if (!match) return null;
  const letterIndex = LETTERS.indexOf(match[1] as (typeof LETTERS)[number]);
  const octave = Number(match[3]);
  return octave * 7 + letterIndex - (4 * 7 + 2);
}

export function notePitch(element: MusicElement): string | null {
  const pitch = element.valuePayload.pitch;
  return typeof pitch === 'string' ? pitch : null;
}

export function rehearsalLetter(element: MusicElement): string | null {
  if (element.elementType !== 'REHEARSAL_LETTER') return null;
  const letter = element.valuePayload.letter;
  return typeof letter === 'string' ? letter : null;
}

export function tempoMarking(
  element: MusicElement,
): {bpm: number; text: string} | null {
  if (element.elementType !== 'SYMBOL') return null;
  const {kind, bpm, text} = element.valuePayload;
  if (kind !== 'tempo' || typeof bpm !== 'number') return null;
  return {bpm, text: typeof text === 'string' ? text : ''};
}

export function symbolOf(element: MusicElement): DynamicSymbol | null {
  if (element.elementType !== 'SYMBOL') return null;
  const symbol = element.valuePayload.symbol;
  return isDynamicSymbol(symbol) ? symbol : null;
}

export function isDynamicSymbol(value: unknown): value is DynamicSymbol {
  return (
    value === 'p' ||
    value === 'f' ||
    value === 'crescendo' ||
    value === 'decrescendo' ||
    value === 'accent' ||
    value === 'staccato'
  );
}

export const SYMBOL_LABELS: Record<DynamicSymbol, string> = {
  p: 'p',
  f: 'f',
  crescendo: '크레센도',
  decrescendo: '데크레센도',
  accent: '악센트',
  staccato: '스타카토',
};

/** True when every element of the measure is a rest (part is silent). */
export function isRestMeasure(elements: MusicElement[]): boolean {
  const sounding = elements.filter(
    e => e.elementType === 'NOTE' || e.elementType === 'REST',
  );
  return sounding.length > 0 && sounding.every(e => e.elementType === 'REST');
}

export function sortByPlayOrder(measures: Measure[]): Measure[] {
  return [...measures].sort((a, b) => a.playOrder - b.playOrder);
}

/** Groups elements by measureId. */
export function elementsByMeasure(
  elements: MusicElement[],
): Map<string, MusicElement[]> {
  const map = new Map<string, MusicElement[]>();
  for (const element of elements) {
    const list = map.get(element.measureId);
    if (list) list.push(element);
    else map.set(element.measureId, [element]);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.beatOffset - b.beatOffset);
  }
  return map;
}

/** Rehearsal letters in play order: letter → first measure. */
export function letterSections(
  measures: Measure[],
  byMeasure: Map<string, MusicElement[]>,
): {letter: string; measure: Measure}[] {
  const sections: {letter: string; measure: Measure}[] = [];
  for (const measure of sortByPlayOrder(measures)) {
    for (const element of byMeasure.get(measure.measureId) ?? []) {
      const letter = rehearsalLetter(element);
      if (letter) sections.push({letter, measure});
    }
  }
  return sections;
}

/** The letter section a measure belongs to ("A" for measures after letter A). */
export function sectionLetterAt(
  measure: Measure,
  sections: {letter: string; measure: Measure}[],
): string | null {
  let current: string | null = null;
  for (const section of sections) {
    if (section.measure.playOrder <= measure.playOrder)
      current = section.letter;
  }
  return current;
}

/** The last p or f marked in the measures before `index` of the play list. */
export function dynamicBefore(
  playList: Measure[],
  byMeasure: Map<string, MusicElement[]>,
  index: number,
): 'p' | 'f' | null {
  for (let i = index - 1; i >= 0; i -= 1) {
    const marks = (byMeasure.get(playList[i].measureId) ?? [])
      .filter(e => {
        const symbol = symbolOf(e);
        return symbol === 'p' || symbol === 'f';
      })
      .sort((a, b) => b.beatOffset - a.beatOffset);
    const symbol = marks[0] ? symbolOf(marks[0]) : null;
    if (symbol === 'p' || symbol === 'f') return symbol;
  }
  return null;
}

const CHROMATIC = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;
const NATURAL_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/**
 * The pitch `semitones` away ("C5" + 1 → "C#5"). Accidentals come out as sharps.
 * TODO(needs confirmation: api-spec §5.12 valuePayload.pitch): sharp or flat spelling after
 * a correction is not specified.
 */
export function shiftPitch(pitch: string, semitones: number): string | null {
  const match = /^([A-G])(#|b)?(\d)$/.exec(pitch);
  if (!match) return null;
  const accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  const midi =
    (Number(match[3]) + 1) * 12 +
    NATURAL_SEMITONE[match[1]] +
    accidental +
    semitones;
  const octave = Math.floor(midi / 12) - 1;
  if (octave < 0 || octave > 9) return null;
  return `${CHROMATIC[midi % 12]}${octave}`;
}
