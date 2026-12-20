/** What the mock server does on `POST /practice-sessions/{id}/end`: build the report. */
import type {Schemas} from '@/api/client';
import type {MetricKey, ProblemItem} from '@/data/report-format';

type Feedback = Schemas['ComprehensiveFeedback'];
type Measure = Schemas['Measure'];

export function buildReportPayloads(
  feedbacks: Feedback[],
  measures: Map<string, Measure>,
): Pick<
  Schemas['PracticeReport'],
  'coveragePayload' | 'summaryPayload' | 'problemRanges'
> {
  const evaluated = feedbacks.filter(f => f.judgmentStatus !== 'NOT_EVALUATED');
  const total = evaluated.length || 1;
  const isJudged = (f: Feedback) =>
    f.judgmentStatus === 'WITHIN' ||
    f.judgmentStatus === 'OUT_OF_RANGE' ||
    f.judgmentStatus === 'MISSED';
  const judged = evaluated.filter(isJudged).length;
  const deferred = evaluated.filter(
    f => f.judgmentStatus === 'DEFERRED',
  ).length;
  const unsupported = evaluated.filter(
    f => f.judgmentStatus === 'UNSUPPORTED',
  ).length;

  const metrics: Record<string, {withinRatio: number; judgedCount: number}> =
    {};
  for (const metric of ['PITCH', 'RHYTHM'] as MetricKey[]) {
    const list = evaluated.filter(f => f.metricType === metric && isJudged(f));
    if (list.length === 0) continue;
    const within = list.filter(f => f.judgmentStatus === 'WITHIN').length;
    metrics[metric] = {
      withinRatio: within / list.length,
      judgedCount: list.length,
    };
  }

  const problems = new Map<string, ProblemItem & {order: number}>();
  for (const f of evaluated) {
    if (f.judgmentStatus !== 'OUT_OF_RANGE' && f.judgmentStatus !== 'MISSED') {
      continue;
    }
    if (f.metricType !== 'PITCH' && f.metricType !== 'RHYTHM') continue;
    const measure = measures.get(f.measureId);
    if (!measure) continue;
    const key = `${f.measureId}|${f.metricType}`;
    const direction = f.observationPayload.direction;
    const existing = problems.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      problems.set(key, {
        measureId: f.measureId,
        displayNumber: measure.displayNumber,
        metricType: f.metricType,
        count: 1,
        direction:
          direction === 'LATE' || direction === 'EARLY' ? direction : undefined,
        order: measure.playOrder,
      });
    }
  }
  const items = [...problems.values()]
    .sort((a, b) => a.order - b.order)
    .map(({order: _order, ...item}) => item);

  return {
    coveragePayload: {
      judged: judged / total,
      deferred: deferred / total,
      unsupported: unsupported / total,
    },
    summaryPayload: {metrics},
    problemRanges: {items},
  };
}
