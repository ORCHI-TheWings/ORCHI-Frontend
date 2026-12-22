import type {Schemas} from '@/api/client';
import type {PitchFrame} from '@/audio/frames';
import {USE_MOCKS} from '@/config';
import type {MeasureSpan} from '@/hooks/use-practice-clock';
import {judgeMeasure} from '@/mocks/simulated-analyzer';
import {judgeMeasureFromFrames} from '@/score/live-analyzer';
import type {Measure, MusicElement, SteadyLevel} from '@/score/notation';

type FeedbackRequest = Schemas['ComprehensiveFeedbackCreateRequest'];

/**
 * Judges one finished measure.
 * - Microphone frames given (the input is open): the on-device analyzer judges the playing.
 * - No microphone and EXPO_PUBLIC_USE_MOCKS=true: a scripted analyzer stands in so the
 *   screens can be checked without playing.
 * - Otherwise: no judgment; the run is still saved for practice time.
 */
export function analyzeMeasure(args: {
  measure: Measure;
  elements: MusicElement[];
  runNumber: number;
  previousWasRest: boolean;
  span: MeasureSpan;
  beatMs: number;
  microphone: {frames: PitchFrame[]; noiseFloor: number} | null;
  /** The measure before, for judging the end of its last note (EXIT). */
  previous?: {measure: Measure; elements: MusicElement[]} | null;
  /** Level in effect before this measure (DYNAMICS). */
  dynamicBefore?: SteadyLevel | null;
}): FeedbackRequest[] {
  const {measure, elements, runNumber, previousWasRest, span, microphone} =
    args;
  if (microphone) {
    // A pause inside the measure moved the notes off their expected times.
    if (span.interrupted) return [];
    return judgeMeasureFromFrames({
      measure,
      elements,
      frames: microphone.frames,
      timing: {startMs: span.startMs, beatMs: args.beatMs},
      previousWasRest,
      noiseFloor: microphone.noiseFloor,
      previous: args.previous,
      dynamicBefore: args.dynamicBefore,
    });
  }
  if (!USE_MOCKS) return [];
  return judgeMeasure(measure, elements, runNumber, previousWasRest);
}

/** Judgments are made with the scripted stand-in even without a microphone. */
export const SIMULATED_ANALYZER = USE_MOCKS;
