/**
 * On-device judgment of one finished measure from microphone frames (api-spec revision 13:
 * the app's analyzer records judgments; the server stores what it receives).
 *
 * Each note gets a PITCH and a RHYTHM result (ENTRY instead of RHYTHM for the first note after
 * a rest measure). A note followed by a rest also gets EXIT, when the sound stopped (EVAL-002).
 * Dynamic marks get DYNAMICS, judged on the change in level the mark asks for (EVAL-005).
 * Notes that cannot be judged get DEFERRED, never a forced verdict (flow-11-evaluation,
 * EVAL-009~010).
 */
import type {Schemas} from '@/api/client';
import {
  detectOnsets,
  isVoiced,
  median,
  soundThreshold,
  type PitchFrame,
} from '@/audio/frames';
import {centsBetween, pitchToFrequency} from '@/audio/pitch';
import {
  isRestMeasure,
  notePitch,
  STEADY_LEVELS,
  steadyLevelAfter,
  symbolOf,
  type DynamicSymbol,
  type Measure,
  type MusicElement,
  type SteadyLevel,
} from '@/score/notation';

type FeedbackRequest = Schemas['ComprehensiveFeedbackCreateRequest'];
type Status = Schemas['JudgmentStatus'];

export const LIVE_ANALYZER_VERSION = 'web-yin-3';

/*
 * TODO(needs confirmation: plan.md 5.1 #9, PRAC-007, DEC-12): judgment strictness. Until the
 * strictness setting exists these fixed tolerances are used.
 */
export const PITCH_TOLERANCE_CENTS = 50;
export const ONSET_TOLERANCE_MS = 120;
/*
 * TODO(needs confirmation: DEC-05, DEC-12, EVAL-002·005): which rests end a phrase, the exit
 * tolerance, and how much louder/softer levels, accented marks and hairpins must be are not
 * decided. These values are provisional. Dynamics are judged as a change in level, never as
 * an absolute level: the microphone distance and the instrument set the absolute level.
 */
export const EXIT_TOLERANCE_MS = 150;
/** A rest at least this long (beats) after a note makes its end an exit. */
export const EXIT_MIN_REST_BEATS = 1;
/**
 * Level change a p↔f mark needs, and a crescendo/decrescendo needs over its span.
 *
 * Dynamics are judged by a fixed rule on the microphone level, not by a trained model, and
 * the rule cannot tell how loud a level is in itself (it never says "this was ppp"). It only
 * checks that the level moved the way the mark asks.
 * - Kept from the first p/f judgment: comparing the two beats before and after the mark,
 *   4 dB between p and f, 2 dB over a hairpin, and no verdict for a mark with no level
 *   before it.
 * - Added with the other levels, chosen arbitrarily and not measured on real playing: pairs of
 *   levels need the p↔f change in proportion to how many levels apart they are (p and f are
 *   3 apart, so one level is about 1.3 dB); sf, sfz and fz need the marked beat to be 4 dB
 *   above the two beats before it; fp needs a 4 dB drop after the first half beat.
 */
export const DYNAMIC_CHANGE_DB = 4;
export const HAIRPIN_CHANGE_DB = 2;
const LEVELS_FROM_P_TO_F =
  STEADY_LEVELS.indexOf('f') - STEADY_LEVELS.indexOf('p');

/** Change in dB asked for by moving from one level to another; negative means softer. */
export function levelChangeDb(from: SteadyLevel, to: SteadyLevel): number {
  const steps = STEADY_LEVELS.indexOf(to) - STEADY_LEVELS.indexOf(from);
  return (steps * DYNAMIC_CHANGE_DB) / LEVELS_FROM_P_TO_F;
}
/** Share of the note's middle that must sound / be pitched to judge it. */
const MIN_SOUND_SHARE = 0.3;
const MIN_VOICED_SHARE = 0.4;

export type MeasureTiming = {
  /** performance.now() time when the measure started on the practice clock. */
  startMs: number;
  /** One beat (beatOffset/duration unit) in ms at the session BPM. */
  beatMs: number;
};

type Observation = Record<string, unknown>;

export function judgeMeasureFromFrames(args: {
  measure: Measure;
  elements: MusicElement[];
  frames: PitchFrame[];
  timing: MeasureTiming;
  previousWasRest: boolean;
  /** Room level measured during the count-in (noiseFloorOf). */
  noiseFloor: number;
  /**
   * The previous measure, when its last note runs to the barline: if this measure starts
   * with a rest, that note's end is judged here, where the audio after it is available.
   */
  previous?: {measure: Measure; elements: MusicElement[]} | null;
  /** Level in effect before this measure, for judging the next level mark as a change. */
  dynamicBefore?: SteadyLevel | null;
}): FeedbackRequest[] {
  const {measure, elements, frames, timing, previousWasRest, noiseFloor} = args;
  const threshold = soundThreshold(noiseFloor);
  const result: FeedbackRequest[] = [];

  // The previous measure's last note, ended by this measure's opening rest.
  const opening = playOrder(elements)[0];
  if (args.previous && (!opening || opening.elementType === 'REST')) {
    const last = playOrder(args.previous.elements).at(-1);
    const restBeats = opening ? leadingRestBeats(elements) : BEATS_IN_MEASURE;
    if (last?.elementType === 'NOTE' && restBeats >= EXIT_MIN_REST_BEATS) {
      const startMs =
        timing.startMs - (BEATS_IN_MEASURE - last.beatOffset) * timing.beatMs;
      result.push(
        judgeExit({
          measure: args.previous.measure,
          note: last,
          startMs,
          endMs: startMs + last.duration * timing.beatMs,
          nextSoundMs: timing.startMs + restBeats * timing.beatMs,
          frames,
          threshold,
          timing,
        }),
      );
    }
  }

  result.push(
    ...judgeDynamics({
      measure,
      elements,
      frames,
      timing,
      threshold,
      dynamicBefore: args.dynamicBefore ?? null,
    }),
  );

  if (isRestMeasure(elements)) return result;
  const notes = elements
    .filter(e => e.elementType === 'NOTE')
    .sort((a, b) => a.beatOffset - b.beatOffset);
  if (notes.length === 0) return result;

  const onsets = detectOnsets(frames, threshold);
  const ordered = playOrder(elements);

  notes.forEach((note, index) => {
    const startMs = timing.startMs + note.beatOffset * timing.beatMs;
    const lengthMs = Math.max(1, note.duration) * timing.beatMs;
    const pitch = notePitch(note);
    const expectedHz = pitch ? pitchToFrequency(pitch) : null;
    const timeMetric = index === 0 && previousWasRest ? 'ENTRY' : 'RHYTHM';

    const feedback = (
      metricType: 'PITCH' | 'RHYTHM' | 'ENTRY',
      judgmentStatus: Status,
      confidence: number,
      observationPayload: Observation,
    ): FeedbackRequest => ({
      measureId: measure.measureId,
      elementId: note.elementId,
      metricType,
      basisSnapshot: {
        pitch,
        expectedHz,
        beatOffset: note.beatOffset,
        duration: note.duration,
        beatMs: timing.beatMs,
        pitchToleranceCents: PITCH_TOLERANCE_CENTS,
        onsetToleranceMs: ONSET_TOLERANCE_MS,
      },
      observationPayload,
      judgmentStatus,
      confidence: Math.round(confidence * 100) / 100,
      analyzerVersion: LIVE_ANALYZER_VERSION,
    });

    // The middle of the note: past the attack, before the release.
    const core = frames.filter(
      f => f.t >= startMs + lengthMs * 0.25 && f.t <= startMs + lengthMs * 0.9,
    );
    if (core.length < 2) {
      result.push(feedback('PITCH', 'DEFERRED', 0, {reason: 'TOO_SHORT'}));
      result.push(feedback(timeMetric, 'DEFERRED', 0, {reason: 'TOO_SHORT'}));
      return;
    }
    const soundShare =
      core.filter(f => f.rms >= threshold).length / core.length;
    if (soundShare < MIN_SOUND_SHARE) {
      result.push(feedback('PITCH', 'MISSED', 0.8, {soundShare}));
      result.push(feedback(timeMetric, 'MISSED', 0.8, {soundShare}));
      return;
    }

    // A rest after the note inside this measure: the note's end is an exit.
    const next = ordered[ordered.indexOf(note) + 1];
    if (next?.elementType === 'REST') {
      const restBeats = restRunBeats(ordered, ordered.indexOf(note) + 1);
      if (restBeats >= EXIT_MIN_REST_BEATS) {
        result.push(
          judgeExit({
            measure,
            note,
            startMs,
            endMs: startMs + note.duration * timing.beatMs,
            nextSoundMs:
              timing.startMs + (next.beatOffset + restBeats) * timing.beatMs,
            frames,
            threshold,
            timing,
          }),
        );
      }
    }

    // Pitch: median of the clearly pitched frames in the middle of the note.
    const voiced = core.filter(f => f.rms >= threshold && isVoiced(f));
    const voicedShare = voiced.length / core.length;
    if (!expectedHz) {
      result.push(feedback('PITCH', 'UNSUPPORTED', 0, {reason: 'NO_PITCH'}));
    } else if (voicedShare < MIN_VOICED_SHARE) {
      result.push(
        feedback('PITCH', 'DEFERRED', voicedShare, {
          reason: 'UNCLEAR_PITCH',
          voicedShare,
        }),
      );
    } else {
      const detectedHz = median(voiced.map(f => f.f0!));
      const raw = centsBetween(detectedHz, expectedHz);
      const octaves = Math.round(raw / 1200);
      const offCents = raw - octaves * 1200;
      const confidence = median(voiced.map(f => f.clarity));
      const within = Math.abs(offCents) <= PITCH_TOLERANCE_CENTS;
      // An octave away is either a detector slip (breathy or overblown tone) or a real wrong
      // octave; the analyzer cannot tell which, so it is deferred, never passed (EVAL-009/010).
      if (octaves !== 0) {
        result.push(
          feedback('PITCH', 'DEFERRED', confidence, {
            reason: 'OCTAVE_UNCERTAIN',
            detectedHz: Math.round(detectedHz * 10) / 10,
            octaveShift: octaves,
          }),
        );
      } else {
        result.push(
          feedback('PITCH', within ? 'WITHIN' : 'OUT_OF_RANGE', confidence, {
            detectedHz: Math.round(detectedHz * 10) / 10,
            cents: Math.round(offCents),
            ...(within ? {} : {direction: offCents > 0 ? 'HIGH' : 'LOW'}),
          }),
        );
      }
    }

    // Timing: the detected note start nearest to where the note should begin.
    const windowMs = Math.min(
      300,
      Math.max(ONSET_TOLERANCE_MS * 1.5, lengthMs * 0.5),
    );
    const candidates = onsets.filter(t => Math.abs(t - startMs) <= windowMs);
    if (candidates.length === 0) {
      // Sound is there but no start was heard: slurred repeat or a soft attack.
      result.push(feedback(timeMetric, 'DEFERRED', 0.3, {reason: 'NO_ONSET'}));
      return;
    }
    const onset = candidates.reduce((best, t) =>
      Math.abs(t - startMs) < Math.abs(best - startMs) ? t : best,
    );
    const deltaMs = Math.round(onset - startMs);
    const within = Math.abs(deltaMs) <= ONSET_TOLERANCE_MS;
    result.push(
      feedback(timeMetric, within ? 'WITHIN' : 'OUT_OF_RANGE', 0.8, {
        deltaMs,
        ...(within ? {} : {direction: deltaMs > 0 ? 'LATE' : 'EARLY'}),
      }),
    );
  });
  return result;
}

const BEATS_IN_MEASURE = 4; // TODO(needs confirmation: DEC-04): time signatures.

/** Notes and rests in time order (marks and letters left out). */
function playOrder(elements: MusicElement[]): MusicElement[] {
  return elements
    .filter(e => e.elementType === 'NOTE' || e.elementType === 'REST')
    .sort((a, b) => a.beatOffset - b.beatOffset);
}

/** Beats of rest from ordered[from] until the next note. */
function restRunBeats(ordered: MusicElement[], from: number): number {
  let beats = 0;
  for (let i = from; i < ordered.length; i += 1) {
    if (ordered[i].elementType !== 'REST') break;
    beats += ordered[i].duration;
  }
  // Rest to the end of the measure continues into the next one: count it as long enough.
  return from < ordered.length &&
    ordered.slice(from).every(e => e.elementType === 'REST')
    ? Math.max(beats, EXIT_MIN_REST_BEATS)
    : beats;
}

function leadingRestBeats(elements: MusicElement[]): number {
  return restRunBeats(playOrder(elements), 0);
}

function round(value: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

function db(ratio: number): number {
  return 20 * Math.log10(ratio);
}

/**
 * When the note stopped sounding: the first moment of steady quiet (three quiet frames) after
 * the middle of the note, looked for until a little past where it should end.
 */
export function judgeExit(args: {
  measure: Measure;
  note: MusicElement;
  startMs: number;
  endMs: number;
  /** Where the next note starts; the search never runs into it. */
  nextSoundMs: number;
  frames: PitchFrame[];
  threshold: number;
  timing: MeasureTiming;
}): FeedbackRequest {
  const {measure, note, startMs, endMs, frames, threshold} = args;
  const lengthMs = endMs - startMs;
  const searchTo = Math.min(endMs + 300, args.nextSoundMs);
  const make = (
    judgmentStatus: Status,
    confidence: number,
    observationPayload: Observation,
  ): FeedbackRequest => ({
    measureId: measure.measureId,
    elementId: note.elementId,
    metricType: 'EXIT',
    basisSnapshot: {
      beatOffset: note.beatOffset,
      duration: note.duration,
      beatMs: args.timing.beatMs,
      exitToleranceMs: EXIT_TOLERANCE_MS,
    },
    observationPayload,
    judgmentStatus,
    confidence,
    analyzerVersion: LIVE_ANALYZER_VERSION,
  });

  const window = frames.filter(
    f => f.t >= startMs + lengthMs * 0.3 && f.t <= searchTo,
  );
  const sounded = window.filter(f => f.t <= endMs - lengthMs * 0.1);
  if (
    sounded.length < 2 ||
    sounded.filter(f => f.rms >= threshold).length / sounded.length <
      MIN_SOUND_SHARE
  ) {
    // The note itself was not heard; its start/pitch results already say so.
    return make('DEFERRED', 0, {reason: 'NOT_PLAYED'});
  }
  let release: number | null = null;
  for (let i = 0; i + 2 < window.length; i += 1) {
    if (
      window[i].rms < threshold &&
      window[i + 1].rms < threshold &&
      window[i + 2].rms < threshold
    ) {
      release = window[i].t;
      break;
    }
  }
  const lastFrame = frames.at(-1)?.t ?? 0;
  if (release === null) {
    if (lastFrame < searchTo - 40) {
      return make('DEFERRED', 0.2, {reason: 'NOT_ENOUGH_AUDIO'});
    }
    return make('OUT_OF_RANGE', 0.6, {
      deltaMs: Math.round(searchTo - endMs),
      direction: 'LONG',
    });
  }
  const deltaMs = Math.round(release - endMs);
  const within = Math.abs(deltaMs) <= EXIT_TOLERANCE_MS;
  return make(within ? 'WITHIN' : 'OUT_OF_RANGE', 0.7, {
    deltaMs,
    ...(within ? {} : {direction: deltaMs > 0 ? 'LONG' : 'SHORT'}),
  });
}

/** Median level (dB re full scale) of the sounding frames in [fromMs, toMs]. */
function levelBetween(
  frames: PitchFrame[],
  fromMs: number,
  toMs: number,
  threshold: number,
): number | null {
  const sounding = frames.filter(
    f => f.t >= fromMs && f.t <= toMs && f.rms >= threshold,
  );
  if (sounding.length < 3) return null;
  return db(median(sounding.map(f => f.rms)));
}

/**
 * DYNAMICS for the marks in the measure.
 * - A level (ppp to fff) is judged as the change from the level just before the mark, in the
 *   direction and size the step from the level in effect asks for.
 * - sf, sfz and fz are judged as the marked beat being louder than the playing before it.
 * - fp is judged as the level dropping after the start of the marked note.
 * - A hairpin is judged as the change from its first to its last third.
 * Accent and staccato are not supported yet and say so.
 */
export function judgeDynamics(args: {
  measure: Measure;
  elements: MusicElement[];
  frames: PitchFrame[];
  timing: MeasureTiming;
  threshold: number;
  dynamicBefore: SteadyLevel | null;
}): FeedbackRequest[] {
  const {measure, elements, frames, timing, threshold} = args;
  const {beatMs} = timing;
  const lastFrame = frames.at(-1)?.t ?? 0;
  const marks = elements
    .map(e => ({element: e, symbol: symbolOf(e)}))
    .filter(
      (m): m is {element: MusicElement; symbol: DynamicSymbol} =>
        m.symbol !== null,
    )
    .sort((a, b) => a.element.beatOffset - b.element.beatOffset);

  let inEffect = args.dynamicBefore;
  const result: FeedbackRequest[] = [];
  for (const {element, symbol} of marks) {
    const atMs = timing.startMs + element.beatOffset * beatMs;
    const before = inEffect;
    const steady = steadyLevelAfter(symbol);
    const hairpin = symbol === 'crescendo' || symbol === 'decrescendo';
    // What the mark asks for in dB: negative means softer.
    const askedDb = hairpin
      ? HAIRPIN_CHANGE_DB
      : steady && symbol !== 'fp'
        ? before
          ? levelChangeDb(before, steady)
          : 0
        : DYNAMIC_CHANGE_DB;
    const make = (
      judgmentStatus: Status,
      confidence: number,
      observationPayload: Observation,
    ): FeedbackRequest => ({
      measureId: measure.measureId,
      elementId: element.elementId,
      metricType: 'DYNAMICS',
      basisSnapshot: {
        symbol,
        beatOffset: element.beatOffset,
        duration: element.duration,
        dynamicBefore: before,
        changeDb: round(Math.abs(askedDb), 1),
      },
      observationPayload,
      judgmentStatus,
      confidence,
      analyzerVersion: LIVE_ANALYZER_VERSION,
    });

    if (symbol === 'accent' || symbol === 'staccato') {
      result.push(make('UNSUPPORTED', 0, {reason: 'NOT_SUPPORTED_YET'}));
      continue;
    }

    if (symbol === 'fp') {
      // Loud start, soft straight after: the first half beat against the beats after it.
      inEffect = 'p';
      const start = levelBetween(frames, atMs, atMs + 0.5 * beatMs, threshold);
      const after = levelBetween(
        frames,
        atMs + 0.5 * beatMs,
        Math.min(atMs + 2 * beatMs, lastFrame),
        threshold,
      );
      if (start === null || after === null) {
        result.push(make('DEFERRED', 0.2, {reason: 'NOT_ENOUGH_SOUND'}));
        continue;
      }
      const changeDb = after - start;
      const within = -changeDb >= DYNAMIC_CHANGE_DB;
      result.push(
        make(within ? 'WITHIN' : 'OUT_OF_RANGE', 0.5, {
          changeDb: round(changeDb, 1),
          ...(within ? {} : {direction: 'NO_CHANGE'}),
        }),
      );
      continue;
    }

    if (!hairpin) {
      // A level, or an accented mark (sf, sfz, fz) that makes the marked beat louder.
      if (steady) {
        inEffect = steady;
        if (before === steady) continue; // No change asked for.
        if (before === null) {
          // Nothing to compare with: the level alone says nothing about the mark.
          result.push(make('UNSUPPORTED', 0, {reason: 'NO_REFERENCE'}));
          continue;
        }
      }
      const levelBefore = levelBetween(
        frames,
        atMs - 2 * beatMs,
        atMs - 0.05 * beatMs,
        threshold,
      );
      const levelAfter = levelBetween(
        frames,
        atMs + (steady ? 0.1 : 0) * beatMs,
        Math.min(atMs + (steady ? 2 : 1) * beatMs, lastFrame),
        threshold,
      );
      if (levelBefore === null || levelAfter === null) {
        result.push(make('DEFERRED', 0.2, {reason: 'NOT_ENOUGH_SOUND'}));
        continue;
      }
      const changeDb = levelAfter - levelBefore;
      const louder = askedDb > 0;
      const within = louder ? changeDb >= askedDb : changeDb <= askedDb;
      result.push(
        make(within ? 'WITHIN' : 'OUT_OF_RANGE', steady ? 0.6 : 0.5, {
          changeDb: round(changeDb, 1),
          ...(within ? {} : {direction: louder ? 'TOO_SOFT' : 'TOO_LOUD'}),
        }),
      );
      continue;
    }

    // Crescendo / decrescendo over the mark's span.
    const spanMs = Math.max(1, element.duration) * beatMs;
    const endMs = Math.min(atMs + spanMs, lastFrame);
    const third = (endMs - atMs) / 3;
    const first =
      third > 0 ? levelBetween(frames, atMs, atMs + third, threshold) : null;
    const last =
      third > 0 ? levelBetween(frames, endMs - third, endMs, threshold) : null;
    if (first === null || last === null || endMs - atMs < beatMs * 0.75) {
      result.push(make('DEFERRED', 0.2, {reason: 'NOT_ENOUGH_SOUND'}));
      continue;
    }
    const changeDb = last - first;
    const wanted = symbol === 'crescendo' ? changeDb : -changeDb;
    const within = wanted >= HAIRPIN_CHANGE_DB;
    result.push(
      make(within ? 'WITHIN' : 'OUT_OF_RANGE', 0.5, {
        changeDb: round(changeDb, 1),
        ...(within ? {} : {direction: 'NO_CHANGE'}),
      }),
    );
  }
  return result;
}
