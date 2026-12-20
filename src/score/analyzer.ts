import type {Schemas} from '@/api/client';
import {USE_MOCKS} from '@/config';
import {judgeMeasure} from '@/mocks/simulated-analyzer';
import type {Measure, MusicElement} from '@/score/notation';

type FeedbackRequest = Schemas['ComprehensiveFeedbackCreateRequest'];

/**
 * Judges one finished measure. With EXPO_PUBLIC_USE_MOCKS=true a scripted analyzer stands in
 * so the screens can be checked without a microphone.
 * TODO(needs confirmation: plan.md bundle 0): real-time judgment needs microphone input and
 * pitch detection, whose library/model is not chosen yet. Until then no judgments are made
 * against the real server.
 */
export function analyzeMeasure(
  measure: Measure,
  elements: MusicElement[],
  runNumber: number,
  afterRest: boolean,
): FeedbackRequest[] {
  if (!USE_MOCKS) return [];
  return judgeMeasure(measure, elements, runNumber, afterRest);
}

/** Whether judgments are made at all (false until the microphone analyzer exists). */
export const ANALYZER_AVAILABLE = USE_MOCKS;
