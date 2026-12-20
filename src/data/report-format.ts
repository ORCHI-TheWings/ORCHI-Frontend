/**
 * PracticeReport payloads (`coveragePayload`, `summaryPayload`, `problemRanges`) are
 * untyped objects in the spec. This file is the single place that knows the shape the demo
 * uses: the mock server builds it (src/mocks/report-builder.ts) and screens read it here.
 * TODO(needs confirmation: plan.md 5.1 #16, api-spec §5.18): replace with the backend's
 * format once specified.
 */
import type {Schemas} from '@/api/client';

type PracticeReport = Schemas['PracticeReport'];

/** Result cards. RHYTHM covers when notes start (RHYTHM, ENTRY) and end (EXIT). */
export type MetricKey = 'PITCH' | 'RHYTHM' | 'DYNAMICS';
/** Problem rows: the end of a note is listed apart from its start. */
export type ProblemKind = 'PITCH' | 'RHYTHM' | 'EXIT' | 'DYNAMICS';
const PROBLEM_KINDS: ProblemKind[] = ['PITCH', 'RHYTHM', 'EXIT', 'DYNAMICS'];
const DIRECTIONS = [
  'LATE',
  'EARLY',
  'LONG',
  'SHORT',
  'TOO_SOFT',
  'TOO_LOUD',
  'NO_CHANGE',
] as const;
export type ProblemDirection = (typeof DIRECTIONS)[number];

function directionOf(value: unknown): ProblemDirection | undefined {
  return DIRECTIONS.find(d => d === value);
}

export type MetricSummary = {
  /** WITHIN / (WITHIN + OUT_OF_RANGE + MISSED) of this metric. */
  withinRatio: number;
  judgedCount: number;
};

export type ProblemItem = {
  measureId: string;
  displayNumber: string;
  metricType: ProblemKind;
  /** How many runs had the problem. */
  count: number;
  direction?: ProblemDirection;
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
    !PROBLEM_KINDS.includes(v.metricType as ProblemKind) ||
    num(v.count) === null
  ) {
    return null;
  }
  return {
    measureId: v.measureId,
    displayNumber: v.displayNumber,
    metricType: v.metricType as ProblemKind,
    count: v.count as number,
    direction: directionOf(v.direction),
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
    metrics.DYNAMICS = parseMetric(m.DYNAMICS);
  }

  const items = report.problemRanges.items;
  const problems = Array.isArray(items)
    ? items.map(parseProblem).filter((p): p is ProblemItem => p !== null)
    : [];

  return {coverage: {judged, deferred, unsupported}, metrics, problems};
}

type Feedback = Pick<
  Schemas['ComprehensiveFeedback'],
  'runId' | 'measureId' | 'metricType' | 'judgmentStatus' | 'observationPayload'
>;

/** Entry and exit timing count toward rhythm. */
function metricKeyOf(metricType: string): MetricKey | null {
  if (metricType === 'PITCH') return 'PITCH';
  if (
    metricType === 'RHYTHM' ||
    metricType === 'ENTRY' ||
    metricType === 'EXIT'
  ) {
    return 'RHYTHM';
  }
  if (metricType === 'DYNAMICS') return 'DYNAMICS';
  return null;
}

/** Entry is listed as a late/early start, like any other note start. */
function problemKindOf(metricType: string): ProblemKind | null {
  if (metricType === 'ENTRY') return 'RHYTHM';
  return PROBLEM_KINDS.find(k => k === metricType) ?? null;
}

/**
 * The report view computed from the saved per-note feedback. Used when the server report is
 * missing (no run finished) or not in the shape parseReport reads, and by the mock server.
 * A problem's count is the number of runs that had it in that measure.
 */
export function buildReportView(
  feedbacks: Feedback[],
  measures: Map<string, Schemas['Measure']>,
): ReportView {
  const evaluated = feedbacks.filter(f => f.judgmentStatus !== 'NOT_EVALUATED');
  const total = evaluated.length || 1;
  const isJudged = (f: Feedback) =>
    f.judgmentStatus === 'WITHIN' ||
    f.judgmentStatus === 'OUT_OF_RANGE' ||
    f.judgmentStatus === 'MISSED';
  const count = (status: Schemas['JudgmentStatus']) =>
    evaluated.filter(f => f.judgmentStatus === status).length;

  const metrics: ReportView['metrics'] = {};
  for (const metric of ['PITCH', 'RHYTHM', 'DYNAMICS'] as MetricKey[]) {
    const list = evaluated.filter(
      f => metricKeyOf(f.metricType) === metric && isJudged(f),
    );
    if (list.length === 0) continue;
    const within = list.filter(f => f.judgmentStatus === 'WITHIN').length;
    metrics[metric] = {
      withinRatio: within / list.length,
      judgedCount: list.length,
    };
  }

  const problems = new Map<
    string,
    ProblemItem & {order: number; runs: Set<string>}
  >();
  for (const f of evaluated) {
    if (f.judgmentStatus !== 'OUT_OF_RANGE' && f.judgmentStatus !== 'MISSED') {
      continue;
    }
    const metricType = problemKindOf(f.metricType);
    const measure = measures.get(f.measureId);
    if (!metricType || !measure) continue;
    const key = `${f.measureId}|${metricType}`;
    const direction = f.observationPayload.direction;
    const existing =
      problems.get(key) ??
      ({
        measureId: f.measureId,
        displayNumber: measure.displayNumber,
        metricType,
        count: 0,
        direction: directionOf(direction),
        order: measure.playOrder,
        runs: new Set<string>(),
      } satisfies ProblemItem & {order: number; runs: Set<string>});
    existing.runs.add(f.runId);
    existing.count = existing.runs.size;
    problems.set(key, existing);
  }

  return {
    coverage: {
      judged: evaluated.filter(isJudged).length / total,
      deferred: count('DEFERRED') / total,
      unsupported: count('UNSUPPORTED') / total,
    },
    metrics,
    problems: [...problems.values()]
      .sort((a, b) => a.order - b.order)
      .map(({order: _order, runs: _runs, ...item}) => item),
  };
}

export const METRIC_LABELS: Record<MetricKey, string> = {
  PITCH: '음정',
  RHYTHM: '박자',
  DYNAMICS: '셈여림',
};

/** "박자 늦음 2회", "음정 오류", "끝음 김", "셈여림 약함" */
export function problemLabel(problem: ProblemItem): string {
  const times = problem.count > 1 ? ` ${problem.count}회` : '';
  switch (problem.metricType) {
    case 'RHYTHM': {
      const dir =
        problem.direction === 'LATE'
          ? ' 늦음'
          : problem.direction === 'EARLY'
            ? ' 빠름'
            : ' 어긋남';
      return `박자${dir}${times}`;
    }
    case 'EXIT': {
      const dir =
        problem.direction === 'LONG'
          ? ' 김'
          : problem.direction === 'SHORT'
            ? ' 짧음'
            : ' 어긋남';
      return `끝음${dir}${times}`;
    }
    case 'DYNAMICS': {
      const dir =
        problem.direction === 'TOO_SOFT'
          ? ' 약함'
          : problem.direction === 'TOO_LOUD'
            ? ' 강함'
            : problem.direction === 'NO_CHANGE'
              ? ' 변화 없음'
              : ' 어긋남';
      return `셈여림${dir}${times}`;
    }
    case 'PITCH':
      return `음정 오류${times}`;
  }
}

/** The result card a problem row belongs to. */
export function metricOfProblem(kind: ProblemKind): MetricKey {
  return kind === 'EXIT' ? 'RHYTHM' : kind;
}
