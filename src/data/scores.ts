/**
 * Score, version, part, measure, element, and accompaniment reads.
 * With EXPO_PUBLIC_USE_MOCKS=true they come from src/mocks/; otherwise from the API.
 */
import {api, type Schemas} from '@/api/client';
import {unwrap} from '@/api/errors';
import {USE_MOCKS} from '@/config';
import * as mock from '@/mocks/api';
import {pagesOf} from '@/score/sheets';

type S = Schemas;

// TODO(needs confirmation: api-spec §1.1 pagination): screens read only the first page.
const FIRST_PAGE = {page: 0, size: 50};

export async function listUserScores(
  userId: string,
): Promise<S['UserScoreItem'][]> {
  if (USE_MOCKS) return (await mock.listUserScores()).content;
  const page = await unwrap(
    api.GET('/users/{userId}/scores', {
      params: {path: {userId}, query: FIRST_PAGE},
    }),
  );
  return page.content;
}

export function getScore(scoreId: string): Promise<S['Score']> {
  if (USE_MOCKS) return mock.getScore(scoreId);
  return unwrap(api.GET('/scores/{scoreId}', {params: {path: {scoreId}}}));
}

export function getActiveVersion(scoreId: string): Promise<S['ScoreVersion']> {
  if (USE_MOCKS) return mock.getActiveVersion(scoreId);
  return unwrap(
    api.GET('/scores/{scoreId}/active-version', {params: {path: {scoreId}}}),
  );
}

export async function listVersions(
  scoreId: string,
): Promise<S['ScoreVersion'][]> {
  if (USE_MOCKS) return (await mock.listVersions(scoreId)).content;
  const page = await unwrap(
    api.GET('/scores/{scoreId}/score-versions', {
      params: {path: {scoreId}, query: FIRST_PAGE},
    }),
  );
  return page.content;
}

/**
 * False when every version of a never-published score was discarded: there is nothing left to
 * open, so lists hide it. Members can't list versions; then the score is kept.
 */
export async function hasOpenVersion(scoreId: string): Promise<boolean> {
  const versions = await listVersions(scoreId).catch(() => null);
  if (!versions || versions.length === 0) return true;
  return versions.some(v => v.versionStatus !== 'DISCARDED');
}

/** Original pages of a version, in page order, with short-lived download URLs. */
export async function listScoreFiles(
  versionId: string,
): Promise<S['ScoreFile'][]> {
  const files = USE_MOCKS
    ? await mock.listScoreFiles(versionId)
    : await unwrap(
        api.GET('/score-versions/{versionId}/score-files', {
          params: {path: {versionId}},
        }),
      );
  return [...files].sort((a, b) => a.fileOrder - b.fileOrder);
}

/** Re-reads one file for a fresh download URL (the old one expires). */
export function getScoreFile(fileId: string): Promise<S['ScoreFile']> {
  return unwrap(api.GET('/score-files/{fileId}', {params: {path: {fileId}}}));
}

/**
 * Why a version cannot be practiced yet, or null when it is READY. The server refuses a new
 * session on any other readiness with 409 VERSION_NOT_READY (api-spec §5.C 세션 생성).
 */
export function practiceBlockedReason(
  version: Pick<S['ScoreVersion'], 'readiness'> | null | undefined,
): string | null {
  switch (version?.readiness) {
    case 'READY':
      return null;
    case 'RECOGNIZING':
      return '악보를 읽는 중이에요. 인식이 끝나면 연습할 수 있어요.';
    case 'NEEDS_REVIEW':
      return '인식 결과 확인이 필요해서 아직 연습할 수 없어요.';
    case 'READ_ONLY':
      return '읽기만 가능한 악보라 연습할 수 없어요.';
    default:
      return '연습 준비가 끝나지 않은 악보예요.';
  }
}

/** Message for 409 VERSION_NOT_READY on session start or publish. */
export const VERSION_NOT_READY_MESSAGE =
  '악보 준비가 끝나지 않아 진행할 수 없어요. 인식이 끝난 뒤 다시 시도해 주세요.';

/**
 * Asks for the version as a PDF (SHARE-003). The server returns the job already running or
 * finished for the version when there is one (J2, E-19); poll it with getProcessingJob.
 */
export function requestPdfExport(
  versionId: string,
): Promise<S['ProcessingJob']> {
  if (USE_MOCKS) return mock.requestPdfExport(versionId);
  return unwrap(
    api.POST('/score-versions/{versionId}/processing-jobs', {
      params: {path: {versionId}},
      body: {jobType: 'PDF_EXPORT'},
    }),
  );
}

export function getVersion(versionId: string): Promise<S['ScoreVersion']> {
  if (USE_MOCKS) return mock.getVersion(versionId);
  return unwrap(
    api.GET('/score-versions/{versionId}', {params: {path: {versionId}}}),
  );
}

export function listScoreParts(scoreId: string): Promise<S['ScorePart'][]> {
  if (USE_MOCKS) return mock.listScoreParts(scoreId);
  return unwrap(
    api.GET('/scores/{scoreId}/score-parts', {params: {path: {scoreId}}}),
  );
}

export function getScorePart(scorePartId: string): Promise<S['ScorePart']> {
  if (USE_MOCKS) return mock.getScorePart(scorePartId);
  return unwrap(
    api.GET('/score-parts/{scorePartId}', {params: {path: {scorePartId}}}),
  );
}

export function listInstruments(): Promise<S['Instrument'][]> {
  if (USE_MOCKS) return mock.listInstruments();
  return unwrap(api.GET('/instruments'));
}

export function listMeasures(
  versionId: string,
  scorePartId: string,
): Promise<S['Measure'][]> {
  if (USE_MOCKS) return mock.listMeasures(versionId, scorePartId);
  return unwrap(
    api.GET('/score-versions/{versionId}/measures', {
      params: {path: {versionId}, query: {scorePartId}},
    }),
  );
}

export function listMusicElements(
  versionId: string,
  scorePartId: string,
): Promise<S['MusicElement'][]> {
  if (USE_MOCKS) return mock.listMusicElements(versionId, scorePartId);
  return unwrap(
    api.GET('/score-versions/{versionId}/music-elements', {
      params: {path: {versionId}, query: {scorePartId}},
    }),
  );
}

export function listAccompanimentParts(
  versionId: string,
): Promise<S['AccompanimentPart'][]> {
  if (USE_MOCKS) return mock.listAccompanimentParts(versionId);
  return unwrap(
    api.GET('/score-versions/{versionId}/accompaniment-parts', {
      params: {path: {versionId}},
    }),
  );
}

/**
 * The original pages (sheet keys) each part's measures are on, by scorePartId: a page that
 * holds only other parts is left out of a part's pages.
 */
export async function loadPartPages(
  versionId: string,
  parts: S['ScorePart'][],
): Promise<Record<string, string[]>> {
  const lists = await Promise.all(
    parts.map(part => listMeasures(versionId, part.scorePartId)),
  );
  return Object.fromEntries(
    parts.map((part, i) => [part.scorePartId, [...pagesOf(lists[i])]]),
  );
}

/** Measures and elements of one part, the data every score drawing needs. */
export async function loadPartNotation(versionId: string, scorePartId: string) {
  const [measures, elements] = await Promise.all([
    listMeasures(versionId, scorePartId),
    listMusicElements(versionId, scorePartId),
  ]);
  return {measures, elements};
}
