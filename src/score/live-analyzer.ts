/**
 * On-device judgment of one finished measure from microphone frames (api-spec revision 13:
 * the app's analyzer records judgments; the server stores what it receives).
 *
 * Each note gets a PITCH and a RHYTHM result (ENTRY instead of RHYTHM for the first note after
 * a rest measure). Notes that cannot be judged get DEFERRED, never a forced verdict
 * (flow-11-evaluation, EVAL-009~010).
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
  type Measure,
  type MusicElement,
} from '@/score/notation';

type FeedbackRequest = Schemas['ComprehensiveFeedbackCreateRequest'];
type Status = Schemas['JudgmentStatus'];

export const LIVE_ANALYZER_VERSION = 'web-yin-1';

/*
 * TODO(needs confirmation: plan.md 5.1 #9, PRAC-007, DEC-12): judgment strictness. Until the
 * strictness setting exists these fixed tolerances are used.
 */
export const PITCH_TOLERANCE_CENTS = 50;
export const ONSET_TOLERANCE_MS = 120;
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
}): FeedbackRequest[] {
  const {measure, elements, frames, timing, previousWasRest, noiseFloor} = args;
  if (isRestMeasure(elements)) return [];
  const notes = elements
    .filter(e => e.elementType === 'NOTE')
    .sort((a, b) => a.beatOffset - b.beatOffset);
  if (notes.length === 0) return [];

  const threshold = soundThreshold(noiseFloor);
  const onsets = detectOnsets(frames, threshold);
  const result: FeedbackRequest[] = [];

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
