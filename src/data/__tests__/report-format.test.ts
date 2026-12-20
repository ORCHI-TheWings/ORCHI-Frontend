import type {Schemas} from '@/api/client';
import {buildReportView} from '@/data/report-format';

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
