import type {Schemas} from '@/api/client';
import type {PracticeSetupParams} from '@/constants/routes';
import {listPracticeSessions} from '@/data/practice';
import {
  getActiveVersion,
  getScore,
  getScorePart,
  getVersion,
  loadPartNotation,
  practiceBlockedReason,
} from '@/data/scores';
import {parseRangeSnapshot} from '@/data/snapshots';

export type PracticeListItem = {
  /** The latest session with these settings. */
  session: Schemas['PracticeSession'];
  /** How many sessions used the same settings. */
  count: number;
  score: Schemas['Score'];
  partName: string;
  rangeLabel: string;
  loop: boolean;
  accompanimentCount: number;
  /** The session was on the score's current version, so it can start again as is. */
  isLatest: boolean;
  /** Why the score's current version cannot be practiced now (not READY), else null. */
  blockedReason: string | null;
  /** Opens practice setup filled with these settings. */
  setupParams: PracticeSetupParams;
};

function cached<T>(
  map: Map<string, Promise<T>>,
  key: string,
  load: () => Promise<T>,
) {
  let value = map.get(key);
  if (!value) {
    value = load();
    map.set(key, value);
  }
  return value;
}

function accompanimentIdsOf(snapshot: Record<string, unknown>): string[] {
  const ids = snapshot.accompanimentIds;
  return snapshot.enabled === true && Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === 'string')
    : [];
}

/**
 * "내 연습": past sessions grouped by their settings (score version, part, range, tempo,
 * accompaniment), newest first. The API stores settings only as session snapshots, so a
 * practice is "edited" by starting a new session from them.
 * TODO(needs confirmation: api-spec §5.C): there is no saved practice preset resource;
 * this list is built from the practice history.
 */
export async function loadPracticeList(
  userId: string,
): Promise<PracticeListItem[]> {
  const sessions = [...(await listPracticeSessions(userId))].sort((a, b) =>
    b.startedAt.localeCompare(a.startedAt),
  );
  const groups = new Map<string, Schemas['PracticeSession'][]>();
  for (const session of sessions) {
    const key = JSON.stringify([
      session.versionId,
      session.scorePartId,
      session.rangeSnapshot,
      session.bpm,
      accompanimentIdsOf(session.accompanimentSnapshot),
    ]);
    groups.set(key, [...(groups.get(key) ?? []), session]);
  }

  const versions = new Map<string, Promise<Schemas['ScoreVersion']>>();
  const scores = new Map<string, Promise<Schemas['Score']>>();
  const actives = new Map<string, Promise<Schemas['ScoreVersion'] | null>>();
  const parts = new Map<string, Promise<Schemas['ScorePart']>>();
  const notations = new Map<string, ReturnType<typeof loadPartNotation>>();

  return Promise.all(
    [...groups.values()].map(async group => {
      const session = group[0];
      const version = await cached(versions, session.versionId, () =>
        getVersion(session.versionId),
      );
      const [score, active, part, notation] = await Promise.all([
        cached(scores, version.scoreId, () => getScore(version.scoreId)),
        cached(actives, version.scoreId, () =>
          getActiveVersion(version.scoreId).catch(() => null),
        ),
        cached(parts, session.scorePartId, () =>
          getScorePart(session.scorePartId),
        ),
        cached(notations, `${session.versionId}|${session.scorePartId}`, () =>
          loadPartNotation(session.versionId, session.scorePartId),
        ),
      ]);
      const range = parseRangeSnapshot(session.rangeSnapshot);
      const number = (measureId: string | undefined) =>
        notation.measures.find(m => m.measureId === measureId)?.displayNumber;
      const start = number(range?.startMeasureId);
      const end = number(range?.endMeasureId);
      const span = start && end ? `${start}–${end}마디` : '';
      const rangeLabel = !range
        ? '범위 정보 없음'
        : range.mode === 'ALL'
          ? '전체'
          : range.mode === 'LETTER'
            ? `${range.letter ?? ''} ${span}`.trim()
            : span;
      const accompanimentIds = accompanimentIdsOf(
        session.accompanimentSnapshot,
      );
      return {
        session,
        count: group.length,
        score,
        partName: part.partName,
        rangeLabel,
        loop: range?.loop ?? false,
        accompanimentCount: accompanimentIds.length,
        isLatest: active?.versionId === session.versionId,
        blockedReason: practiceBlockedReason(active),
        setupParams: {
          scoreId: score.scoreId,
          partId: session.scorePartId,
          mode: range?.mode,
          start: range?.mode === 'MEASURES' ? start : undefined,
          end: range?.mode === 'MEASURES' ? end : undefined,
          letter: range?.mode === 'LETTER' ? range.letter : undefined,
          loop: range?.loop ? '1' : '0',
          bpm: String(session.bpm),
          acc: accompanimentIds.join(',') || undefined,
        },
      };
    }),
  );
}
