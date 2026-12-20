/** What the mock server does on `POST /practice-sessions/{id}/end`: build the report. */
import type {Schemas} from '@/api/client';
import {buildReportView} from '@/data/report-format';

type Feedback = Schemas['ComprehensiveFeedback'];
type Measure = Schemas['Measure'];

export function buildReportPayloads(
  feedbacks: Feedback[],
  measures: Map<string, Measure>,
): Pick<
  Schemas['PracticeReport'],
  'coveragePayload' | 'summaryPayload' | 'problemRanges'
> {
  const view = buildReportView(feedbacks, measures);
  return {
    coveragePayload: {...view.coverage},
    summaryPayload: {metrics: view.metrics},
    problemRanges: {items: view.problems},
  };
}
