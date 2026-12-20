import type {Schemas} from '@/api/client';
import {
  getPracticeReport,
  getPracticeSession,
  listComprehensiveFeedbacks,
  listPracticeRuns,
} from '@/data/practice';
import {parseReport} from '@/data/report-format';
import {
  getActiveVersion,
  getScore,
  getScorePart,
  getVersion,
  loadPartNotation,
} from '@/data/scores';
import {parseRangeSnapshot} from '@/data/snapshots';

/** Everything the result and problem-measure screens show for one session. */
export async function loadSessionSummary(sessionId: string) {
  const [session, report] = await Promise.all([
    getPracticeSession(sessionId),
    getPracticeReport(sessionId),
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
  return {
    session,
    report,
    view: parseReport(report),
    version,
    // Decision #2: show "최신" / "업데이트됨" instead of version numbers.
    isLatest: activeVersion?.versionId === session.versionId,
    score,
    part,
    notation,
    rangeLabel,
    runs,
  };
}

export type RunFeedbacks = {
  run: Schemas['PracticeRun'];
  feedbacks: Schemas['ComprehensiveFeedback'][];
};

/** Every run of the session with its per-note feedback, oldest first. */
async function loadRuns(sessionId: string): Promise<RunFeedbacks[]> {
  const runs = await listPracticeRuns(sessionId).catch(() => []);
  const sorted = [...runs].sort((a, b) => a.runNumber - b.runNumber);
  return Promise.all(
    sorted.map(async run => ({
      run,
      feedbacks: await listComprehensiveFeedbacks(run.runId).catch(() => []),
    })),
  );
}

export type SessionSummary = Awaited<ReturnType<typeof loadSessionSummary>>;
