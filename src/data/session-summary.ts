import type {Schemas} from '@/api/client';
import {
  getPracticeReport,
  getPracticeSession,
  listComprehensiveFeedbacks,
  listPracticeRuns,
} from '@/data/practice';
import {ApiError} from '@/api/errors';
import {buildReportView, readServerReport} from '@/data/report-format';
import {
  getActiveVersion,
  getScore,
  getScorePart,
  getVersion,
  loadPartNotation,
} from '@/data/scores';
import type {PracticeSetupParams} from '@/constants/routes';
import {accompanimentIdsOf, parseRangeSnapshot} from '@/data/snapshots';

/** Everything the result and problem-measure screens show for one session. */
export async function loadSessionSummary(sessionId: string) {
  const [session, report] = await Promise.all([
    getPracticeSession(sessionId),
    // No report when no run was saved (ended during the count-in): 404 (api-spec §5.18).
    getPracticeReport(sessionId).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }),
  ]);
  const version = await getVersion(session.versionId);
  const [score, part, activeVersion, notation, runs] = await Promise.all([
    getScore(version.scoreId),
    getScorePart(session.scorePartId),
    getActiveVersion(version.scoreId).catch(() => null),
    loadPartNotation(session.versionId, session.scorePartId),
    loadRuns(sessionId),
  ]);
  const range = parseRangeSnapshot(session.rangeSnapshot);
  const number = (measureId: string | undefined) =>
    notation.measures.find(m => m.measureId === measureId)?.displayNumber;
  const rangeLabel = range
    ? `${number(range.startMeasureId) ?? '?'}–${number(range.endMeasureId) ?? '?'}마디`
    : null;
  const start = number(range?.startMeasureId);
  const end = number(range?.endMeasureId);
  const accompanimentIds = accompanimentIdsOf(session.accompanimentSnapshot);
  // "같은 설정으로 다시 연습" (HIST-002): practice setup filled with this session's settings.
  const againParams: PracticeSetupParams = {
    scoreId: score.scoreId,
    partId: session.scorePartId,
    mode: range?.mode,
    start: range?.mode === 'MEASURES' ? start : undefined,
    end: range?.mode === 'MEASURES' ? end : undefined,
    letter: range?.mode === 'LETTER' ? range.letter : undefined,
    loop: range ? (range.loop ? '1' : '0') : undefined,
    bpm: String(session.bpm),
    acc: accompanimentIds.join(',') || undefined,
  };
  const measures = new Map(notation.measures.map(m => [m.measureId, m]));
  // The server report (schemaVersion 1) with details from the saved feedback; when there is
  // no report (404) or it is in another shape, the view computed from the feedback alone.
  const feedbacks = runs.flatMap(r => r.feedbacks);
  const view =
    (report ? readServerReport(report, feedbacks, measures) : null) ??
    buildReportView(feedbacks, measures);
  return {
    session,
    report,
    view,
    version,
    // Decision #2: show "최신" / "업데이트됨" instead of version numbers.
    isLatest: activeVersion?.versionId === session.versionId,
    score,
    part,
    notation,
    rangeLabel,
    againParams,
    runs,
  };
}

export type RunFeedbacks = {
  run: Schemas['PracticeRun'];
  feedbacks: Schemas['ComprehensiveFeedback'][];
};

/**
 * Every run of the session with its per-note feedback, oldest first. A failed request is
 * thrown, not read as "no runs": an empty result would show as a session with 0 judgments.
 */
async function loadRuns(sessionId: string): Promise<RunFeedbacks[]> {
  const runs = await listPracticeRuns(sessionId);
  const sorted = [...runs].sort((a, b) => a.runNumber - b.runNumber);
  return Promise.all(
    sorted.map(async run => ({
      run,
      feedbacks: await listComprehensiveFeedbacks(run.runId),
    })),
  );
}

export type SessionSummary = Awaited<ReturnType<typeof loadSessionSummary>>;
