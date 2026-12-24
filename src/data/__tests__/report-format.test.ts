import type {Schemas} from '@/api/client';
import {
  buildReportView,
  noJudgmentReason,
  readServerReport,
} from '@/data/report-format';
import {buildReportPayloads} from '@/mocks/report-builder';

const measures = new Map(
  [
    {measureId: 'm1', displayNumber: '1', playOrder: 1},
    {measureId: 'm2', displayNumber: '2', playOrder: 2},
  ].map(m => [m.measureId, m as Schemas['Measure']]),
);

const fb = (
  runId: string,
  measureId: string,
  metricType: string,
  judgmentStatus: Schemas['JudgmentStatus'],
  direction?: string,
) => ({
  runId,
  measureId,
  metricType,
  judgmentStatus,
  observationPayload: direction ? {direction} : {},
});

describe('buildReportView', () => {
  it('counts a problem once per run, not once per wrong note', () => {
    const view = buildReportView(
      [
        fb('r1', 'm1', 'PITCH', 'OUT_OF_RANGE', 'HIGH'),
        fb('r1', 'm1', 'PITCH', 'OUT_OF_RANGE', 'LOW'),
        fb('r2', 'm1', 'PITCH', 'MISSED'),
        fb('r1', 'm1', 'RHYTHM', 'WITHIN'),
      ],
      measures,
    );
    expect(view.problems).toEqual([
      expect.objectContaining({measureId: 'm1', metricType: 'PITCH', count: 2}),
    ]);
    expect(view.metrics.PITCH?.withinRatio).toBe(0);
    expect(view.metrics.RHYTHM?.withinRatio).toBe(1);
  });

  it('reports entry timing with rhythm', () => {
    const view = buildReportView(
      [fb('r1', 'm2', 'ENTRY', 'OUT_OF_RANGE', 'LATE')],
      measures,
    );
    expect(view.problems).toEqual([
      expect.objectContaining({
        measureId: 'm2',
        metricType: 'RHYTHM',
        direction: 'LATE',
      }),
    ]);
  });

  it('is empty without feedback', () => {
    const view = buildReportView([], measures);
    expect(view.problems).toEqual([]);
    expect(view.metrics).toEqual({});
    expect(view.coverage.judged).toBe(0);
  });
});

describe('readServerReport (schemaVersion 1)', () => {
  const report = (
    byMetricType: Record<string, Record<string, number>>,
    ranges: {fromMeasureId: string; toMeasureId: string}[],
  ) =>
    ({
      coveragePayload: {
        schemaVersion: 1,
        evaluatedMeasureIds: ['m1', 'm2'],
        unevaluatedMeasureIds: [],
      },
      summaryPayload: {schemaVersion: 1, byMetricType, averageConfidence: 0.8},
      problemRanges: {schemaVersion: 1, ranges},
    }) as unknown as Schemas['PracticeReport'];

  it('takes the counts from the server and groups entry and exit with rhythm', () => {
    const view = readServerReport(
      report(
        {
          PITCH: {WITHIN: 3, OUT_OF_RANGE: 1},
          ENTRY: {WITHIN: 1},
          EXIT: {OUT_OF_RANGE: 1},
          RHYTHM: {WITHIN: 2, DEFERRED: 2},
        },
        [],
      ),
      [],
      measures,
    );
    expect(view?.metrics.PITCH).toEqual({withinRatio: 0.75, judgedCount: 4});
    expect(view?.metrics.RHYTHM).toEqual({withinRatio: 0.75, judgedCount: 4});
    expect(view?.coverage).toEqual({
      judged: 0.8,
      deferred: 0.2,
      unsupported: 0,
    });
  });

  it('keeps problem details only inside the server problem ranges', () => {
    const view = readServerReport(
      report({PITCH: {OUT_OF_RANGE: 2}}, [
        {fromMeasureId: 'm2', toMeasureId: 'm2'},
      ]),
      [
        fb('r1', 'm1', 'PITCH', 'OUT_OF_RANGE', 'HIGH'),
        fb('r1', 'm2', 'RHYTHM', 'OUT_OF_RANGE', 'LATE'),
      ],
      measures,
    );
    expect(view?.problems).toEqual([
      expect.objectContaining({measureId: 'm2', metricType: 'RHYTHM'}),
    ]);
  });

  it('has no metrics when nothing was judged (no microphone)', () => {
    const view = readServerReport(report({}, []), [], measures);
    expect(view?.metrics).toEqual({});
  });

  it('returns null for another shape', () => {
    const other = {
      coveragePayload: {judged: 1},
      summaryPayload: {metrics: {}},
      problemRanges: {items: []},
    } as unknown as Schemas['PracticeReport'];
    expect(readServerReport(other, [], measures)).toBeNull();
  });

  it('reads what the mock server writes', () => {
    const feedbacks = [
      fb('r1', 'm1', 'PITCH', 'WITHIN'),
      fb('r1', 'm2', 'PITCH', 'MISSED'),
    ].map(f => ({...f, confidence: 0.9}) as Schemas['ComprehensiveFeedback']);
    const payloads = buildReportPayloads(feedbacks, measures);
    const view = readServerReport(
      payloads as Schemas['PracticeReport'],
      feedbacks,
      measures,
    );
    expect(view?.metrics.PITCH?.withinRatio).toBe(0.5);
    expect(view?.problems.map(p => p.measureId)).toEqual(['m2']);
  });
});

describe('noJudgmentReason', () => {
  const view = (
    metrics: object,
    coverage: {judged: number; deferred: number; unsupported: number},
  ) =>
    ({metrics, coverage, problems: []}) as Parameters<
      typeof noJudgmentReason
    >[0];

  it('is null when some note was judged', () => {
    expect(
      noJudgmentReason(
        view({PITCH: {}}, {judged: 0.9, deferred: 0.1, unsupported: 0}),
      ),
    ).toBeNull();
  });

  it('does not blame the microphone when every note was held back', () => {
    expect(
      noJudgmentReason(view({}, {judged: 0, deferred: 1, unsupported: 0})),
    ).toBe('deferred');
  });

  it('points at the microphone or sound when nothing reached judgment', () => {
    expect(
      noJudgmentReason(view({}, {judged: 0, deferred: 0, unsupported: 0})),
    ).toBe('silent');
  });
});
