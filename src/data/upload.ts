/**
 * Score upload (SCORE-001, SCORE-004): create the score, its parts and first version, put the
 * original files to S3 through presigned URLs, register them, then poll the recognition job
 * the server starts on registration (api-spec §5.7–§5.10).
 */
import {api, type Schemas} from '@/api/client';
import {unwrap} from '@/api/errors';
import {USE_MOCKS} from '@/config';
import * as mock from '@/mocks/api';

type S = Schemas;

/** One picked page or file, in page order. */
export type PickedFile = {
  uri: string;
  name: string;
  contentType: string;
  byteSize: number;
};

/** api-spec §5.9 upload limits (initial operating values). */
export const UPLOAD_LIMITS = {
  pdfMaxBytes: 50 * 1024 * 1024,
  imageMaxBytes: 15 * 1024 * 1024,
  imageMaxCount: 30,
  imageTypes: ['image/jpeg', 'image/png', 'image/heic'],
} as const;

export function createScore(
  groupId: string,
  body: Pick<S['ScoreCreateRequest'], 'title'>,
): Promise<S['Score']> {
  const request: S['ScoreCreateRequest'] = {...body, sourceType: 'UPLOADED'};
  if (USE_MOCKS) return mock.createScore(groupId, request);
  return unwrap(
    api.POST('/part-groups/{groupId}/scores', {
      params: {path: {groupId}},
      body: request,
    }),
  );
}

/** Image types the title reader takes (api-spec §5.6 제목 인식: no PDF, no HEIC). */
export const TITLE_IMAGE_TYPES = ['image/jpeg', 'image/png'] as const;

/**
 * Reads the song title off a first page before the score exists (api-spec §5.6 제목 인식,
 * v1.7). The image goes in the request body as it is. Null when no title was found.
 */
export async function recognizeScoreTitle(
  groupId: string,
  file: PickedFile,
): Promise<string | null> {
  if (USE_MOCKS)
    return (await mock.recognizeScoreTitle(groupId, file.name)).title;
  const blob = await (await fetch(file.uri)).blob();
  const result = await unwrap(
    api.POST('/part-groups/{groupId}/scores/recognize-title', {
      params: {path: {groupId}},
      // The body is the image bytes (typed as a string for binary in the generated types).
      body: blob as unknown as string,
      bodySerializer: body => body,
      headers: {'Content-Type': file.contentType},
    }),
  );
  return result.title;
}

export function createScorePart(
  scoreId: string,
  body: S['ScorePartCreateRequest'],
): Promise<S['ScorePart']> {
  if (USE_MOCKS) return mock.createScorePart(scoreId, body);
  return unwrap(
    api.POST('/scores/{scoreId}/score-parts', {
      params: {path: {scoreId}},
      body,
    }),
  );
}

/** The first version of a new score: no base version (E-18). */
export function createFirstVersion(
  scoreId: string,
): Promise<S['ScoreVersion']> {
  if (USE_MOCKS) return mock.createFirstVersion(scoreId);
  return unwrap(
    api.POST('/scores/{scoreId}/score-versions', {
      params: {path: {scoreId}},
      body: {},
    }),
  );
}

export function requestUploadUrls(
  versionId: string,
  items: S['ScoreFileUploadUrlRequestItem'][],
): Promise<S['ScoreFileUploadUrl'][]> {
  if (USE_MOCKS) return mock.requestUploadUrls(versionId, items);
  return unwrap(
    api.POST('/score-versions/{versionId}/score-files/upload-urls', {
      params: {path: {versionId}},
      body: items,
    }),
  );
}

/**
 * PUT one file to its presigned S3 URL. Uses plain fetch: the API client would add the
 * Authorization header, which S3 rejects on a presigned request.
 */
export async function putToStorage(
  uploadUrl: string,
  file: PickedFile,
): Promise<void> {
  if (USE_MOCKS) return mock.putToStorage(uploadUrl, file.uri);
  const blob = await (await fetch(file.uri)).blob();
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {'Content-Type': file.contentType},
    body: blob,
  });
  if (!response.ok) throw new UploadError(response.status);
}

export class UploadError extends Error {
  constructor(readonly status: number) {
    super(`upload failed: ${status}`);
  }
}

export function registerFiles(
  versionId: string,
  items: S['ScoreFileCreateRequestItem'][],
): Promise<S['ScoreFile'][]> {
  if (USE_MOCKS) return mock.registerFiles(versionId, items);
  return unwrap(
    api.POST('/score-versions/{versionId}/score-files', {
      params: {path: {versionId}},
      body: items,
    }),
  );
}

/** The recognition job the server queued when the files were registered. */
export async function findRecognitionJob(
  versionId: string,
): Promise<S['ProcessingJob'] | null> {
  if (USE_MOCKS) return mock.findRecognitionJob(versionId);
  const page = await unwrap(
    api.GET('/score-versions/{versionId}/processing-jobs', {
      params: {path: {versionId}, query: {page: 0, size: 20}},
    }),
  );
  return page.content.find(job => job.jobType === 'RECOGNITION') ?? null;
}

export function getProcessingJob(jobId: string): Promise<S['ProcessingJob']> {
  if (USE_MOCKS) return mock.getProcessingJob(jobId);
  return unwrap(api.GET('/processing-jobs/{jobId}', {params: {path: {jobId}}}));
}
