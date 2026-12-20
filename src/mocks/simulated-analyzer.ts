/**
 * Demo stand-in for on-device judgment (microphone → pitch detection). The library or model
 * is not chosen yet (plan.md bundle 0), so the demo produces fixed results per measure.
 */
import type {Schemas} from '@/api/client';
import {isRestMeasure, type Measure, type MusicElement} from '@/score/notation';

type FeedbackRequest = Schemas['ComprehensiveFeedbackCreateRequest'];

export const ANALYZER_VERSION = 'demo-simulation-1';

/*
 * metricType is a free string in the spec (api-spec O-1). observationPayload/basisSnapshot
 * shapes are open too.
 * TODO(needs confirmation: api-spec §5.17 ComprehensiveFeedback payloads): align with the
 * analyzer's real format.
 */
export type Metric = 'PITCH' | 'RHYTHM' | 'ENTRY';

type Scripted = {
  pitch?: Schemas['JudgmentStatus'];
  rhythm?: Schemas['JudgmentStatus'];
  direction?: 'LATE' | 'EARLY';
  pitchDirection?: 'HIGH' | 'LOW';
  /** Entry after a rest (flute parts rest 25–32 and come in at 33). */
  entry?: Schemas['JudgmentStatus'];
  /** Only on these runs (1-based). Default: every run. */
  runs?: number[];
};

const SCRIPT: Record<number, Scripted> = {
  6: {pitch: 'DEFERRED', rhythm: 'DEFERRED'},
  12: {pitch: 'OUT_OF_RANGE', pitchDirection: 'HIGH'},
  14: {rhythm: 'OUT_OF_RANGE', direction: 'LATE'},
  20: {pitch: 'OUT_OF_RANGE', pitchDirection: 'LOW', runs: [1]},
  23: {pitch: 'DEFERRED'},
  33: {entry: 'OUT_OF_RANGE', direction: 'LATE', runs: [1]},
  37: {pitch: 'UNSUPPORTED', rhythm: 'UNSUPPORTED'},
  41: {rhythm: 'OUT_OF_RANGE', direction: 'EARLY'},
  45: {pitch: 'OUT_OF_RANGE', pitchDirection: 'HIGH'},
  52: {pitch: 'DEFERRED', rhythm: 'DEFERRED'},
  56: {rhythm: 'OUT_OF_RANGE', direction: 'LATE'},
  60: {pitch: 'UNSUPPORTED'},
};

/** Judgment for one finished measure, as the app would send it with the run. */
export function judgeMeasure(
  measure: Measure,
  elements: MusicElement[],
  runNumber: number,
  previousWasRest: boolean,
): FeedbackRequest[] {
  if (isRestMeasure(elements)) return [];
  const firstNote = elements.find(e => e.elementType === 'NOTE');
  const scripted = SCRIPT[measure.playOrder];
  const active =
    scripted && (!scripted.runs || scripted.runs.includes(runNumber))
      ? scripted
      : undefined;

  const feedback = (
    metricType: Metric,
    judgmentStatus: Schemas['JudgmentStatus'],
    observationPayload: Record<string, unknown> = {},
  ): FeedbackRequest => ({
    measureId: measure.measureId,
    elementId:
      judgmentStatus === 'WITHIN' ? null : (firstNote?.elementId ?? null),
    metricType,
    basisSnapshot: {},
    observationPayload,
    judgmentStatus,
    confidence: judgmentStatus === 'DEFERRED' ? 0.4 : 0.9,
    analyzerVersion: ANALYZER_VERSION,
  });

  const result: FeedbackRequest[] = [
    feedback(
      'PITCH',
      active?.pitch ?? 'WITHIN',
      active?.pitchDirection ? {direction: active.pitchDirection} : {},
    ),
    feedback(
      'RHYTHM',
      active?.rhythm ?? 'WITHIN',
      active?.direction ? {direction: active.direction} : {},
    ),
  ];
  if (previousWasRest) {
    result.push(
      feedback(
        'ENTRY',
        active?.entry ?? 'WITHIN',
        active?.entry && active.direction ? {direction: active.direction} : {},
      ),
    );
  }
  return result;
}
