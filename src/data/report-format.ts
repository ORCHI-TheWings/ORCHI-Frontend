/**
 * PracticeReport payloads (`coveragePayload`, `summaryPayload`, `problemRanges`) are
 * untyped objects in the spec. This file is the single place that knows the shape the demo
 * uses: the mock server builds it (src/mocks/report-builder.ts) and screens read it here.
 * TODO(needs confirmation: plan.md 5.1 #16, api-spec §5.18): replace with the backend's
 * format once specified.
 */
import type {Schemas} from '@/api/client';

type PracticeReport = Schemas['PracticeReport'];

export type MetricKey = 'PITCH' | 'RHYTHM';

export type MetricSummary = {
  /** WITHIN / (WITHIN + OUT_OF_RANGE + MISSED) of this metric. */
  withinRatio: number;
  judgedCount: number;
};

export type ProblemItem = {
  measureId: string;
  displayNumber: string;
  metricType: MetricKey;
  /** How many runs had the problem. */
  count: number;
  direction?: 'LATE' | 'EARLY';
};

export type CoverageView = {
  judged: number;
  deferred: number;
  unsupported: number;
};

export type ReportView = {
  coverage: CoverageView;
  metrics: Partial<Record<MetricKey, MetricSummary>>;
  problems: ProblemItem[];
};

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function parseMetric(value: unknown): MetricSummary | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  const withinRatio = num(v.withinRatio);
  const judgedCount = num(v.judgedCount);
  if (withinRatio === null || judgedCount === null) return undefined;
  return {withinRatio, judgedCount};
}

function parseProblem(value: unknown): ProblemItem | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.measureId !== 'string' ||
    typeof v.displayNumber !== 'string' ||
    (v.metricType !== 'PITCH' && v.metricType !== 'RHYTHM') ||
    num(v.count) === null
  ) {
    return null;
  }
  return {
    measureId: v.measureId,
    displayNumber: v.displayNumber,
    metricType: v.metricType,
    count: v.count as number,
    direction:
      v.direction === 'LATE' || v.direction === 'EARLY'
        ? v.direction
        : undefined,
  };
}

/** Returns null when the payloads are not in the expected shape. */
export function parseReport(report: PracticeReport): ReportView | null {
  const c = report.coveragePayload;
  const judged = num(c.judged);
  const deferred = num(c.deferred);
  const unsupported = num(c.unsupported);
  if (judged === null || deferred === null || unsupported === null) return null;

  const metricsRaw = report.summaryPayload.metrics;
  const metrics: ReportView['metrics'] = {};
  if (typeof metricsRaw === 'object' && metricsRaw !== null) {
    const m = metricsRaw as Record<string, unknown>;
    metrics.PITCH = parseMetric(m.PITCH);
    metrics.RHYTHM = parseMetric(m.RHYTHM);
  }

  const items = report.problemRanges.items;
  const problems = Array.isArray(items)
    ? items.map(parseProblem).filter((p): p is ProblemItem => p !== null)
    : [];

  return {coverage: {judged, deferred, unsupported}, metrics, problems};
}

export const METRIC_LABELS: Record<MetricKey, string> = {
  PITCH: '음정',
  RHYTHM: '박자',
};

/** "박자 늦음 2회", "음정 오류" */
export function problemLabel(problem: ProblemItem): string {
  if (problem.metricType === 'RHYTHM') {
    const dir =
      problem.direction === 'LATE'
        ? ' 늦음'
        : problem.direction === 'EARLY'
          ? ' 빠름'
          : ' 어긋남';
    return `박자${dir}${problem.count > 1 ? ` ${problem.count}회` : ''}`;
  }
  return `음정 오류${problem.count > 1 ? ` ${problem.count}회` : ''}`;
}
