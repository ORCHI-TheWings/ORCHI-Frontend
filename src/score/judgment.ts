import type {Schemas} from '@/api/client';
import type {MeasureBadge, NoteMark} from '@/components/score/staff-system';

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

type NoteFeedback = Pick<
  Schemas['ComprehensiveFeedback'],
  'metricType' | 'judgmentStatus' | 'elementId' | 'observationPayload'
>;

const MARK_KIND: Record<string, NoteMark['kind'] | undefined> = {
  PITCH: 'pitch',
  RHYTHM: 'rhythm',
  ENTRY: 'entry',
  // The end of a note is timing too; its arrow (⇥ ⇤) tells it from the start.
  EXIT: 'rhythm',
};

/**
 * Wrong notes for the practice screen, keyed by elementId. Notes played within the
 * criteria get no mark (they stay black). When one note has several misses, entry wins,
 * then pitch, then rhythm.
 * TODO(needs confirmation: api-spec §5.17 ComprehensiveFeedback payloads): the direction
 * is read from observationPayload.direction (HIGH/LOW/EARLY/LATE), which is the demo
 * analyzer's shape, not a spec field.
 */
export function noteMarksFor(
  feedbacks: NoteFeedback[],
): Record<string, NoteMark> {
  const order: NoteMark['kind'][] = ['entry', 'pitch', 'rhythm'];
  const marks: Record<string, NoteMark> = {};
  for (const f of feedbacks) {
    const kind = MARK_KIND[f.metricType];
    if (!kind || !f.elementId || !isMiss(f.judgmentStatus)) continue;
    const existing = marks[f.elementId];
    if (existing && order.indexOf(existing.kind) <= order.indexOf(kind)) {
      continue;
    }
    const direction = f.observationPayload?.direction;
    marks[f.elementId] = {
      kind,
      direction:
        direction === 'HIGH' ||
        direction === 'LOW' ||
        direction === 'EARLY' ||
        direction === 'LATE' ||
        direction === 'LONG' ||
        direction === 'SHORT'
          ? direction
          : undefined,
    };
  }
  return marks;
}

/** Measure-level mark kept during practice: only "can't judge" states. */
export function statusBadgeFor(
  feedbacks: FeedbackLike[],
): MeasureBadge | undefined {
  if (feedbacks.some(f => f.judgmentStatus === 'DEFERRED')) return 'deferred';
  if (feedbacks.some(f => f.judgmentStatus === 'UNSUPPORTED')) {
    return 'unsupported';
  }
  return undefined;
}

/**
 * Marks for a finished session, drawn the same way as during practice: wrong notes plus the
 * "can't judge" measure marks. With several runs, a later run's mark on a note replaces an
 * earlier one, so the score shows each note's latest miss.
 */
export function sessionMarks(
  runs: {feedbacks: (NoteFeedback & {measureId: string})[]}[],
): {
  noteMarks: Record<string, NoteMark>;
  badges: Record<string, MeasureBadge>;
} {
  const noteMarks: Record<string, NoteMark> = {};
  const byMeasure = new Map<string, FeedbackLike[]>();
  for (const {feedbacks} of runs) {
    Object.assign(noteMarks, noteMarksFor(feedbacks));
    for (const f of feedbacks) {
      const list = byMeasure.get(f.measureId);
      if (list) list.push(f);
      else byMeasure.set(f.measureId, [f]);
    }
  }
  const badges: Record<string, MeasureBadge> = {};
  for (const [measureId, list] of byMeasure) {
    const badge = statusBadgeFor(list);
    if (badge) badges[measureId] = badge;
  }
  return {noteMarks, badges};
}
