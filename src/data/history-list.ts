import type {Schemas} from '@/api/client';
import {deletePracticeSession, listPlayedSessions} from '@/data/practice';
import {
  getScore,
  getScorePart,
  getVersion,
  loadPartNotation,
} from '@/data/scores';
import {parseRangeSnapshot, rangeDisplayNumbers} from '@/data/snapshots';
import {formatRelativeDay} from '@/lib/format';

/**
 * Practice history, newest first: each session with its score, part and a range label
 * ("전체", "9–48마디", "B 17–32마디").
 */
export async function loadHistory(userId: string) {
  const sessions = await listPlayedSessions(userId);
  const versions = new Map<string, Promise<Schemas['ScoreVersion']>>();
  const scores = new Map<string, Promise<Schemas['Score']>>();
  const parts = new Map<string, Promise<Schemas['ScorePart']>>();
  const notations = new Map<string, ReturnType<typeof loadPartNotation>>();
  const once = <T>(
    map: Map<string, Promise<T>>,
    key: string,
    load: () => Promise<T>,
  ) => {
    let value = map.get(key);
    if (!value) {
      value = load();
      map.set(key, value);
    }
    return value;
  };
  // Sessions only carry ids, so each row looks up its score, part and measure numbers
  // (shared between sessions of the same score and part).
  const rows = await Promise.all(
    sessions.map(async session => {
      const version = await once(versions, session.versionId, () =>
        getVersion(session.versionId),
      );
      const [score, part, rangeLabel] = await Promise.all([
        once(scores, version.scoreId, () => getScore(version.scoreId)),
        once(parts, session.scorePartId, () =>
          getScorePart(session.scorePartId),
        ),
        rangeLabelOf(session, () =>
          once(notations, `${session.versionId}|${session.scorePartId}`, () =>
            loadPartNotation(session.versionId, session.scorePartId),
          ),
        ),
      ]);
      return {session, score, part, rangeLabel};
    }),
  );
  return rows.sort((a, b) =>
    b.session.startedAt.localeCompare(a.session.startedAt),
  );
}

/** "전체", "9–48마디", "B 17–32마디"; null when the range can't be read. */
async function rangeLabelOf(
  session: Schemas['PracticeSession'],
  notation: () => ReturnType<typeof loadPartNotation>,
): Promise<string | null> {
  const range = parseRangeSnapshot(session.rangeSnapshot);
  if (!range) return null;
  if (range.mode === 'ALL') return '전체';
  const numbers = await rangeDisplayNumbers(
    range,
    () => notation().then(n => n.measures),
    session.rangeDisplayNumbers,
  ).catch(() => null);
  const span = numbers ? `${numbers.start}–${numbers.end}마디` : '';
  const label =
    range.mode === 'LETTER' ? `${range.letter ?? ''} ${span}`.trim() : span;
  return label || null;
}

export type HistoryRow = Awaited<ReturnType<typeof loadHistory>>[number];

/**
 * "정확도 82%" from the server's result summary (api-spec v1.3 §5.15); null when the session
 * has no report or nothing was judged.
 */
export function accuracyLabel(
  session: Schemas['PracticeSession'],
): string | null {
  const accuracy = session.resultSummary?.accuracy;
  if (accuracy === null || accuracy === undefined) return null;
  return `정확도 ${Math.round(accuracy * 100)}%`;
}

/** "20:05" */
export function timeOf(iso: string): string {
  const date = new Date(iso);
  return `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes(),
  ).padStart(2, '0')}`;
}

/** Rows split into "오늘", "어제", "12월 17일" sections, keeping their order. */
export function byDay(rows: HistoryRow[]) {
  const days: {label: string; rows: HistoryRow[]}[] = [];
  for (const row of rows) {
    const label = formatRelativeDay(row.session.startedAt);
    const last = days[days.length - 1];
    if (last?.label === label) last.rows.push(row);
    else days.push({label, rows: [row]});
  }
  return days;
}

/**
 * Deletes the given sessions. Resolves with the ids that could not be deleted and the first
 * error, so a retry can go after just those.
 */
export async function deleteSessions(
  ids: string[],
): Promise<{failed: string[]; firstError: unknown}> {
  const results = await Promise.allSettled(
    ids.map(id => deletePracticeSession(id)),
  );
  const failed = ids.filter((_, i) => results[i].status === 'rejected');
  const firstError = (
    results.find(r => r.status === 'rejected') as
      PromiseRejectedResult | undefined
  )?.reason;
  return {failed, firstError};
}
