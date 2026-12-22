/**
 * PracticeReport payloads (`coveragePayload`, `summaryPayload`, `problemRanges`) are
 * untyped objects in the spec. The backend writes them as schemaVersion 1
 * (PracticeReportGenerator):
 * - coveragePayload: {schemaVersion, evaluatedMeasureIds, unevaluatedMeasureIds}
 * - summaryPayload: {schemaVersion, byMetricType: {<metricType>: {<judgmentStatus>: count}},
 *   averageConfidence}
 * - problemRanges: {schemaVersion, ranges: [{fromMeasureId, toMeasureId}]}
 * The counts and ranges come from the server. What it does not carry (which metric went
 * wrong, early or late, in how many runs) is read from the saved run feedback.
 * TODO(needs confirmation: api-spec §5.18 PracticeReport payloads): the format is not in the
 * spec yet; it follows the backend implementation.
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

const STATUSES: Schemas['JudgmentStatus'][] = [
  'WITHIN',
  'OUT_OF_RANGE',
  'MISSED',
  'DEFERRED',
  'UNSUPPORTED',
  'NOT_EVALUATED',
];

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * The report view from a schemaVersion 1 server report, with problem details from the run
 * feedback. Null when the payloads are not in that shape (the caller then computes the
 * whole view from the feedback).
 */
export function readServerReport(
  report: PracticeReport,
  feedbacks: Feedback[],
  measures: Map<string, Schemas['Measure']>,
): ReportView | null {
  const summary = record(report.summaryPayload);
  const ranges = record(report.problemRanges);
  if (summary?.schemaVersion !== 1 || ranges?.schemaVersion !== 1) return null;
  const byMetricType = record(summary.byMetricType);
  if (!byMetricType || !Array.isArray(ranges.ranges)) return null;

  // Status counts per result card and in total.
  const totals = Object.fromEntries(STATUSES.map(st => [st, 0])) as Record<
    Schemas['JudgmentStatus'],
    number
  >;
  const perMetric = new Map<MetricKey, {within: number; judged: number}>();
  for (const [metricType, value] of Object.entries(byMetricType)) {
    const counts = record(value);
    if (!counts) return null;
    const count = (status: Schemas['JudgmentStatus']) =>
      num(counts[status]) ?? 0;
    for (const status of STATUSES) totals[status] += count(status);
    const key = metricKeyOf(metricType);
    if (!key) continue;
    const entry = perMetric.get(key) ?? {within: 0, judged: 0};
    entry.within += count('WITHIN');
    entry.judged += count('WITHIN') + count('OUT_OF_RANGE') + count('MISSED');
    perMetric.set(key, entry);
  }
  const metrics: ReportView['metrics'] = {};
  for (const [key, {within, judged}] of perMetric) {
    if (judged > 0)
      metrics[key] = {withinRatio: within / judged, judgedCount: judged};
  }
  const judged = totals.WITHIN + totals.OUT_OF_RANGE + totals.MISSED;
  const total = judged + totals.DEFERRED + totals.UNSUPPORTED || 1;

  // Problem rows: the app's per-measure details, kept where the server found a problem.
  const order = (measureId: unknown) =>
    typeof measureId === 'string'
      ? measures.get(measureId)?.playOrder
      : undefined;
  const spans = ranges.ranges
    .map(r => {
      const range = record(r);
      const from = order(range?.fromMeasureId);
      const to = order(range?.toMeasureId);
      return from !== undefined && to !== undefined ? {from, to} : null;
    })
    .filter((r): r is {from: number; to: number} => r !== null);
  const inProblemRange = (measureId: string) => {
    const at = measures.get(measureId)?.playOrder;
    return at !== undefined && spans.some(r => at >= r.from && at <= r.to);
  };
  const problems = buildReportView(feedbacks, measures).problems.filter(p =>
    inProblemRange(p.measureId),
  );

  return {
    coverage: {
      judged: judged / total,
      deferred: totals.DEFERRED / total,
      unsupported: totals.UNSUPPORTED / total,
    },
    metrics,
    problems,
  };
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
 * missing (no run finished) or not in the shape readServerReport reads, and by the mock
 * server.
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

/**
 * Why a result has no judged note, or null when some note was judged.
 * - `deferred`: notes were heard but every one stayed 판정 보류 (no analyzer result in time,
 *   api-spec §5.C E-21). The microphone worked, so it must not be blamed.
 * - `silent`: nothing reached judgment at all: the microphone didn't open or no sound came in.
 */
export function noJudgmentReason(
  view: ReportView,
): 'deferred' | 'silent' | null {
  if (Object.keys(view.metrics).length > 0) return null;
  return view.coverage.deferred > 0 ? 'deferred' : 'silent';
}
