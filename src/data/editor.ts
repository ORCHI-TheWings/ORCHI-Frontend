/** Score editing and publishing (mock or API, see src/data/scores.ts). */
import {api, type Schemas} from '@/api/client';
import {ApiError, unwrap} from '@/api/errors';
import {isDemoSession} from '@/auth/demo';
import {USE_MOCKS} from '@/config';
import {listGroupMemberships} from '@/data/groups';
import {getActiveVersion, listVersions} from '@/data/scores';
import * as mock from '@/mocks/api';

type S = Schemas;

/** Opens a draft based on the active version. */
export function createDraft(
  scoreId: string,
  baseVersionId: string,
): Promise<S['ScoreVersion']> {
  if (USE_MOCKS) return mock.createScoreVersion(scoreId, {baseVersionId});
  return unwrap(
    api.POST('/scores/{scoreId}/score-versions', {
      params: {path: {scoreId}},
      body: {baseVersionId},
    }),
  );
}

/**
 * The draft the editor works on. A score uploaded but never published has no active version:
 * its first version is the draft, opened as it is.
 */
export async function openDraft(scoreId: string): Promise<S['ScoreVersion']> {
  const active = await getActiveVersion(scoreId).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });
  if (active) {
    try {
      return await createDraft(scoreId, active.versionId);
    } catch (error) {
      // A draft is already open (api-spec §5.8 V2): keep working on it.
      if (!(error instanceof ApiError && error.code === 'DRAFT_ALREADY_OPEN')) {
        throw error;
      }
    }
  }
  const draft = (await listVersions(scoreId)).find(
    v => v.versionStatus === 'DRAFT',
  );
  if (!draft) throw new ApiError(404, {title: 'Not Found', status: 404});
  return draft;
}

export function updateChangeSummary(
  versionId: string,
  changeSummary: string,
): Promise<S['ScoreVersion']> {
  if (USE_MOCKS) return mock.updateScoreVersion(versionId, {changeSummary});
  return unwrap(
    api.PATCH('/score-versions/{versionId}', {
      params: {path: {versionId}},
      body: {changeSummary},
    }),
  );
}

/** Throws a draft away (api-spec §5.8 폐기): author, or a leader above the author. */
export function discardDraft(versionId: string): Promise<S['ScoreVersion']> {
  if (USE_MOCKS) return mock.discardScoreVersion(versionId);
  return unwrap(
    api.POST('/score-versions/{versionId}/discard', {
      params: {path: {versionId}},
    }),
  );
}

export function publishVersion(versionId: string): Promise<S['ScoreVersion']> {
  if (USE_MOCKS) return mock.publishScoreVersion(versionId);
  return unwrap(
    api.POST('/score-versions/{versionId}/publish', {
      params: {path: {versionId}},
    }),
  );
}

export function excludeMeasure(measureId: string): Promise<S['Measure']> {
  if (USE_MOCKS) return mock.excludeMeasure(measureId);
  return unwrap(
    api.POST('/measures/{measureId}/exclude', {params: {path: {measureId}}}),
  );
}

export function includeMeasure(measureId: string): Promise<S['Measure']> {
  if (USE_MOCKS) return mock.includeMeasure(measureId);
  return unwrap(
    api.POST('/measures/{measureId}/include', {params: {path: {measureId}}}),
  );
}

export function createSymbolElement(
  measureId: string,
  body: S['MusicElementCreateRequest'],
): Promise<S['MusicElement']> {
  if (USE_MOCKS) return mock.createSymbolElement(measureId, body);
  return unwrap(
    api.POST('/measures/{measureId}/music-elements', {
      params: {path: {measureId}},
      body,
    }),
  );
}

export async function deleteMusicElement(elementId: string): Promise<void> {
  if (USE_MOCKS) return mock.deleteMusicElement(elementId);
  await unwrap(
    api.DELETE('/music-elements/{elementId}', {params: {path: {elementId}}}),
  );
}

export function listAnnotations(versionId: string): Promise<S['Annotation'][]> {
  if (USE_MOCKS) return mock.listAnnotations(versionId);
  return unwrap(
    api.GET('/score-versions/{versionId}/annotations', {
      params: {path: {versionId}},
    }),
  );
}

export function createAnnotation(
  versionId: string,
  body: S['AnnotationCreateRequest'],
): Promise<S['Annotation']> {
  if (USE_MOCKS) return mock.createAnnotation(versionId, body);
  return unwrap(
    api.POST('/score-versions/{versionId}/annotations', {
      params: {path: {versionId}},
      body,
    }),
  );
}

export async function deleteAnnotation(annotationId: string): Promise<void> {
  if (USE_MOCKS) return mock.deleteAnnotation(annotationId);
  await unwrap(
    api.DELETE('/annotations/{annotationId}', {
      params: {path: {annotationId}},
    }),
  );
}

export function createAnnouncement(
  groupId: string,
  body: string,
): Promise<S['Announcement']> {
  if (USE_MOCKS) return mock.createAnnouncement(groupId, {body});
  return unwrap(
    api.POST('/part-groups/{groupId}/announcements', {
      params: {path: {groupId}},
      body: {body},
    }),
  );
}

export async function groupMemberCount(groupId: string): Promise<number> {
  // Demo session: the mock groups know the members of groups the demo user manages; other
  // mock score groups fall back to fixed counts.
  if (isDemoSession()) {
    const {total} = await listGroupMemberships(groupId);
    if (total > 0) return total;
  }
  if (USE_MOCKS) return mock.groupMemberCount(groupId);
  return (await listGroupMemberships(groupId)).total;
}
