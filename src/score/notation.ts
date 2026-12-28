import type {Schemas} from '@/api/client';

export type Measure = Schemas['Measure'];
export type MusicElement = Schemas['MusicElement'];

/*
 * Readers for MusicElement.valuePayload (api-spec §5.12 `valuePayload` is an open object).
 * NOTE and CUE carry `pitch: {step, alter, octave}` (ai-backend-spec.md §5.5); inside the FE
 * a pitch is its name ("C4", "F#5", "Bbb3"): notePitch reads it, noteCorrection writes it
 * back. The SYMBOL and REHEARSAL_LETTER readers follow the shape used by src/mocks/.
 */

/**
 * Dynamic levels written as letters under the staff, soft to loud, then the accented ones
 * (sforzando family). The value is stored as written in `valuePayload.symbol`.
 * All of them are judged (live-analyzer judgeDynamics).
 * TODO(needs confirmation: requirements DEC-05): which marks count in judgment is not decided
 * in the requirements.
 */
export const DYNAMIC_LEVELS = [
  'ppp',
  'pp',
  'p',
  'mp',
  'mf',
  'f',
  'ff',
  'fff',
  'sf',
  'sfz',
  'fz',
  'fp',
] as const;

export type DynamicLevel = (typeof DYNAMIC_LEVELS)[number];

export type DynamicSymbol =
  DynamicLevel | 'crescendo' | 'decrescendo' | 'accent' | 'staccato';

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;

/** NOTE and CUE `valuePayload.pitch` on the wire (ai-backend-spec.md §5.5). */
export type SpecPitch = {
  step: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
  /** Semitones, -2 (double flat) to 2 (double sharp). */
  alter: number;
  octave: number;
};

/** A pitch name: letter, up to two sharps or flats, one octave digit. */
const PITCH_NAME = /^([A-G])(#{1,2}|b{1,2})?(\d)$/;

function isStep(value: unknown): value is SpecPitch['step'] {
  return (
    typeof value === 'string' && (LETTERS as readonly string[]).includes(value)
  );
}

function isIntIn(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

/** The spec pitch, or null for anything else (a string name such as "C4" included). */
export function parseSpecPitch(value: unknown): SpecPitch | null {
  if (typeof value !== 'object' || value === null) return null;
  const {step, alter, octave} = value as Record<string, unknown>;
  const semitones = alter ?? 0;
  if (!isStep(step) || !isIntIn(semitones, -2, 2) || !isIntIn(octave, 0, 9)) {
    return null;
  }
  return {step, alter: semitones, octave};
}

/** The name of a spec pitch: {C, 1, 4} → "C#4", {B, -2, 3} → "Bbb3". */
export function pitchName(pitch: SpecPitch): string {
  const accidental =
    pitch.alter > 0 ? '#'.repeat(pitch.alter) : 'b'.repeat(-pitch.alter);
  return `${pitch.step}${accidental}${pitch.octave}`;
}

/** The spec pitch of a name, or null when it is not one. Inverse of pitchName. */
export function pitchFromName(name: string): SpecPitch | null {
  const match = PITCH_NAME.exec(name);
  if (!match) return null;
  const accidental = match[2] ?? '';
  return {
    step: match[1] as SpecPitch['step'],
    // No accidental gives 0, not -0.
    alter: accidental.startsWith('b') ? -accidental.length : accidental.length,
    octave: Number(match[3]),
  };
}

/** Diatonic steps above the bottom staff line (E4 = 0, F5 = 8). */
export function pitchToStaffStep(pitch: string): number | null {
  const spec = pitchFromName(pitch);
  if (!spec) return null;
  return spec.octave * 7 + LETTERS.indexOf(spec.step) - (4 * 7 + 2);
}

/** The pitch name of a NOTE or CUE ("C#4"), or null without a valid spec pitch. */
export function notePitch(element: MusicElement): string | null {
  const pitch = parseSpecPitch(element.valuePayload.pitch);
  return pitch ? pitchName(pitch) : null;
}

/** NOTE length fields: MusicXML `type` value and dot count (ai-backend-spec §5.5). */
export type NoteLength = {noteType: string; dots: number};

/** The note length of each correctable duration in beats (quarter note = 1). */
export const NOTE_LENGTHS: ReadonlyMap<number, NoteLength> = new Map([
  [0.5, {noteType: 'eighth', dots: 0}],
  [1, {noteType: 'quarter', dots: 0}],
  [1.5, {noteType: 'quarter', dots: 1}],
  [2, {noteType: 'half', dots: 0}],
  [3, {noteType: 'half', dots: 1}],
  [4, {noteType: 'whole', dots: 0}],
]);

/**
 * The correction for a checked or corrected note (READ-008). A changed pitch goes back as the
 * spec object, and a changed length sets `noteType` and `dots` from NOTE_LENGTHS; otherwise the
 * payload is sent as it was.
 */
export function noteCorrection(
  element: MusicElement,
  draft: {pitch: string | null; duration: number},
): Omit<Schemas['MusicElementCorrection'], 'elementId'> {
  const pitch =
    draft.pitch !== null && draft.pitch !== notePitch(element)
      ? pitchFromName(draft.pitch)
      : null;
  const length =
    draft.duration !== element.duration
      ? NOTE_LENGTHS.get(draft.duration)
      : undefined;
  if (!pitch && !length) {
    return {valuePayload: element.valuePayload, duration: draft.duration};
  }
  const valuePayload = {...element.valuePayload};
  if (pitch) valuePayload.pitch = pitch;
  if (length) {
    valuePayload.noteType = length.noteType;
    valuePayload.dots = length.dots;
  }
  return {valuePayload, duration: draft.duration};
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

export function isDynamicLevel(value: unknown): value is DynamicLevel {
  return (DYNAMIC_LEVELS as readonly unknown[]).includes(value);
}

export function isDynamicSymbol(value: unknown): value is DynamicSymbol {
  return (
    isDynamicLevel(value) ||
    value === 'crescendo' ||
    value === 'decrescendo' ||
    value === 'accent' ||
    value === 'staccato'
  );
}

/** A symbol and where it applies inside its measure. */
export type PlacedSymbol = {
  symbol: DynamicSymbol;
  /** Beats from the start of the measure. Absent for a mark tied only to the measure. */
  beatOffset?: number;
  /** Beats covered (crescendo, decrescendo); 0 for a mark at one point. */
  duration?: number;
};

/**
 * True when a symbol belongs to its whole measure rather than to a beat: the symbol buttons
 * store beatOffset 0 and duration 4 (api-spec §5.12 leaves the beat fields of a symbol open),
 * and an annotation symbol has no beat at all. Such symbols are drawn side by side from the
 * start of the measure; the others are drawn at their beat.
 */
export function coversWholeMeasure(placed: PlacedSymbol): boolean {
  return (
    placed.beatOffset === undefined ||
    (placed.beatOffset === 0 && (placed.duration ?? 0) >= 4)
  );
}

export function placedSymbolOf(element: MusicElement): PlacedSymbol | null {
  const symbol = symbolOf(element);
  return symbol
    ? {symbol, beatOffset: element.beatOffset, duration: element.duration}
    : null;
}

export const SYMBOL_LABELS: Record<DynamicSymbol, string> = {
  ppp: 'ppp',
  pp: 'pp',
  p: 'p',
  mp: 'mp',
  mf: 'mf',
  f: 'f',
  ff: 'ff',
  fff: 'fff',
  sf: 'sf',
  sfz: 'sfz',
  fz: 'fz',
  fp: 'fp',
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

/** The levels that stay in effect until the next one, soft to loud. */
export const STEADY_LEVELS = [
  'ppp',
  'pp',
  'p',
  'mp',
  'mf',
  'f',
  'ff',
  'fff',
] as const;

export type SteadyLevel = (typeof STEADY_LEVELS)[number];

/**
 * The level in effect after a mark: the level itself, p after fp, and null for marks that
 * change one note only (sf, sfz, fz) or are not levels.
 */
export function steadyLevelAfter(
  symbol: DynamicSymbol | null,
): SteadyLevel | null {
  if (symbol === 'fp') return 'p';
  return (STEADY_LEVELS as readonly unknown[]).includes(symbol)
    ? (symbol as SteadyLevel)
    : null;
}

/** The level in effect at the start of measure `index` of the play list. */
export function dynamicBefore(
  playList: Measure[],
  byMeasure: Map<string, MusicElement[]>,
  index: number,
): SteadyLevel | null {
  for (let i = index - 1; i >= 0; i -= 1) {
    const levels = (byMeasure.get(playList[i].measureId) ?? [])
      .map(e => ({
        beatOffset: e.beatOffset,
        level: steadyLevelAfter(symbolOf(e)),
      }))
      .filter(m => m.level !== null)
      .sort((a, b) => b.beatOffset - a.beatOffset);
    if (levels[0]) return levels[0].level;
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
  const spec = pitchFromName(pitch);
  if (!spec) return null;
  const midi =
    (spec.octave + 1) * 12 +
    NATURAL_SEMITONE[spec.step] +
    spec.alter +
    semitones;
  const octave = Math.floor(midi / 12) - 1;
  if (octave < 0 || octave > 9) return null;
  return `${CHROMATIC[midi % 12]}${octave}`;
}
