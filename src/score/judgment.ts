import type {Schemas} from '@/api/client';
import type {MeasureBadge} from '@/components/score/staff-system';

type FeedbackLike = Pick<
  Schemas['ComprehensiveFeedback'],
  'metricType' | 'judgmentStatus'
>;

const isMiss = (status: Schemas['JudgmentStatus']) =>
  status === 'OUT_OF_RANGE' || status === 'MISSED';

/** The one mark shown above a measure: the most important result wins. */
export function badgeFor(feedbacks: FeedbackLike[]): MeasureBadge | undefined {
  if (feedbacks.length === 0) return undefined;
  if (
    feedbacks.some(f => f.metricType === 'PITCH' && isMiss(f.judgmentStatus))
  ) {
    return 'pitch';
  }
  if (
    feedbacks.some(
      f =>
        (f.metricType === 'RHYTHM' || f.metricType === 'ENTRY') &&
        isMiss(f.judgmentStatus),
    )
  ) {
    return 'rhythm';
  }
  if (feedbacks.some(f => f.judgmentStatus === 'DEFERRED')) return 'deferred';
  if (feedbacks.some(f => f.judgmentStatus === 'UNSUPPORTED')) {
    return 'unsupported';
  }
  if (feedbacks.some(f => f.judgmentStatus === 'WITHIN')) return 'within';
  return undefined;
}

export const BADGE_LABELS: Record<MeasureBadge, string> = {
  within: '기준 내',
  pitch: '음정 오류',
  rhythm: '박자 어긋남',
  deferred: '판정 보류',
  unsupported: '판정 미지원',
};
