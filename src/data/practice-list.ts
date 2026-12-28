import type {Schemas} from '@/api/client';
import type {PracticeSetupParams} from '@/constants/routes';
import {listPlayedSessions} from '@/data/practice';
import {
  getActiveVersion,
  getScore,
  getScorePart,
  getVersion,
  loadPartNotation,
  practiceBlockedReason,
} from '@/data/scores';
import {parseRangeSnapshot, rangeDisplayNumbers} from '@/data/snapshots';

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
 * Only the newest `limit` settings are read, since each needs several requests (and older
 * sessions their score's notation). A
 * setting whose score cannot be read is left out instead of failing the whole list; the
 * list fails only when none can be read.
 * TODO(needs confirmation: api-spec §5.C): there is no saved practice preset resource;
 * this list is built from the practice history.
 */
export async function loadPracticeList(
  userId: string,
  limit: number,
): Promise<PracticeListItem[]> {
  const sessions = [...(await listPlayedSessions(userId))].sort((a, b) =>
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

  const caches = newCaches();
  const results = await Promise.allSettled(
    [...groups.values()]
      .slice(0, limit)
      .map(group => describeGroup(group, caches)),
  );
  const items = results.flatMap(r =>
    r.status === 'fulfilled' ? [r.value] : [],
  );
  const failed = results.find(r => r.status === 'rejected');
  if (items.length === 0 && failed) throw failed.reason;
  return items;
}

function newCaches() {
  return {
    versions: new Map<string, Promise<Schemas['ScoreVersion']>>(),
    scores: new Map<string, Promise<Schemas['Score']>>(),
    actives: new Map<string, Promise<Schemas['ScoreVersion'] | null>>(),
    parts: new Map<string, Promise<Schemas['ScorePart']>>(),
    notations: new Map<string, ReturnType<typeof loadPartNotation>>(),
  };
}

/** One practice's settings, for starting it again from its record. */
export function loadPracticeItem(
  session: Schemas['PracticeSession'],
): Promise<PracticeListItem> {
  return describeGroup([session], newCaches());
}

async function describeGroup(
  group: Schemas['PracticeSession'][],
  caches: ReturnType<typeof newCaches>,
): Promise<PracticeListItem> {
  const session = group[0];
  const version = await cached(caches.versions, session.versionId, () =>
    getVersion(session.versionId),
  );
  const range = parseRangeSnapshot(session.rangeSnapshot);
  const [score, active, part, numbers] = await Promise.all([
    cached(caches.scores, version.scoreId, () => getScore(version.scoreId)),
    cached(caches.actives, version.scoreId, () =>
      getActiveVersion(version.scoreId).catch(() => null),
    ),
    cached(caches.parts, session.scorePartId, () =>
      getScorePart(session.scorePartId),
    ),
    range && range.mode !== 'ALL'
      ? rangeDisplayNumbers(
          range,
          () =>
            cached(
              caches.notations,
              `${session.versionId}|${session.scorePartId}`,
              () => loadPartNotation(session.versionId, session.scorePartId),
            ).then(n => n.measures),
          session.rangeDisplayNumbers,
        )
      : null,
  ]);
  const start = numbers?.start;
  const end = numbers?.end;
  const span = start && end ? `${start}–${end}마디` : '';
  const rangeLabel = !range
    ? '범위 정보 없음'
    : range.mode === 'ALL'
      ? '전체'
      : range.mode === 'LETTER'
        ? `${range.letter ?? ''} ${span}`.trim()
        : span;
  const accompanimentIds = accompanimentIdsOf(session.accompanimentSnapshot);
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
}
