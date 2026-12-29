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
  listScoreFiles,
  listScoreParts,
  loadPartNotation,
  loadPartPages,
} from '@/data/scores';
import {parseRangeSnapshot} from '@/data/snapshots';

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
  const [score, part, activeVersion, notation, runs, files, partPages] =
    await Promise.all([
      getScore(version.scoreId),
      getScorePart(session.scorePartId),
      getActiveVersion(version.scoreId).catch(() => null),
      loadPartNotation(session.versionId, session.scorePartId),
      loadRuns(sessionId),
      // The originals the problem measures are cut out of; the result shows without them.
      listScoreFiles(session.versionId).catch(() => []),
      listScoreParts(version.scoreId)
        .then(parts => loadPartPages(session.versionId, parts))
        .catch(() => ({})),
    ]);
  const range = parseRangeSnapshot(session.rangeSnapshot);
  const number = (measureId: string | undefined) =>
    notation.measures.find(m => m.measureId === measureId)?.displayNumber;
  const fromServer = session.rangeDisplayNumbers;
  const rangeLabel = range
    ? `${fromServer?.start ?? number(range.startMeasureId) ?? '?'}–${fromServer?.end ?? number(range.endMeasureId) ?? '?'}마디`
    : null;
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
    runs,
    files,
    partPages,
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
