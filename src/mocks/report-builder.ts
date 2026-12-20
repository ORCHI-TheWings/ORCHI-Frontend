/**
 * What the mock server does on `POST /practice-sessions/{id}/end`: build the report in the
 * backend's schemaVersion 1 shape (see src/data/report-format.ts).
 */
import type {Schemas} from '@/api/client';

type Feedback = Schemas['ComprehensiveFeedback'];
type Measure = Schemas['Measure'];

const isProblem = (status: Schemas['JudgmentStatus']) =>
  status === 'OUT_OF_RANGE' || status === 'MISSED';

export function buildReportPayloads(
  feedbacks: Feedback[],
  measures: Map<string, Measure>,
): Pick<
  Schemas['PracticeReport'],
  'coveragePayload' | 'summaryPayload' | 'problemRanges'
> {
  const byMetricType: Record<string, Record<string, number>> = {};
  for (const f of feedbacks) {
    const counts = (byMetricType[f.metricType] ??= {});
    counts[f.judgmentStatus] = (counts[f.judgmentStatus] ?? 0) + 1;
  }
  const confidences = feedbacks
    .filter(f => f.judgmentStatus !== 'NOT_EVALUATED')
    .map(f => f.confidence);

  const ordered = [...measures.values()].sort(
    (a, b) => a.playOrder - b.playOrder,
  );
  const evaluated = new Set(
    feedbacks
      .filter(f => f.judgmentStatus !== 'NOT_EVALUATED')
      .map(f => f.measureId),
  );
  const problem = new Set(
    feedbacks.filter(f => isProblem(f.judgmentStatus)).map(f => f.measureId),
  );

  // Neighbouring problem measures make one range.
  const ranges: {fromMeasureId: string; toMeasureId: string}[] = [];
  let open: {fromMeasureId: string; toMeasureId: string} | null = null;
  for (const m of ordered) {
    if (problem.has(m.measureId)) {
      if (open) open.toMeasureId = m.measureId;
      else {
        open = {fromMeasureId: m.measureId, toMeasureId: m.measureId};
        ranges.push(open);
      }
    } else {
      open = null;
    }
  }

  return {
    coveragePayload: {
      schemaVersion: 1,
      evaluatedMeasureIds: ordered
        .filter(m => evaluated.has(m.measureId))
        .map(m => m.measureId),
      unevaluatedMeasureIds: ordered
        .filter(m => !evaluated.has(m.measureId))
        .map(m => m.measureId),
    },
    summaryPayload: {
      schemaVersion: 1,
      byMetricType,
      averageConfidence:
        confidences.length > 0
          ? confidences.reduce((a, b) => a + b, 0) / confidences.length
          : null,
    },
    problemRanges: {schemaVersion: 1, ranges},
  };
}
