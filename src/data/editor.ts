/** Score editing and publishing (mock or API, see src/data/scores.ts). */
import {api, type Schemas} from '@/api/client';
import {ApiError, unwrap} from '@/api/errors';
import {isDemoSession} from '@/auth/demo';
import {USE_MOCKS} from '@/config';
import {manageableGroupIds, treeMemberCount} from '@/data/group-tree';
import {getGroup} from '@/data/groups';
import {groupNameOf} from '@/data/home';
import {getActiveVersion, listVersions} from '@/data/scores';
import * as mock from '@/mocks/api';

type S = Schemas;

/**
 * The version the editor opens: the uploaded first version while it was never saved
 * (`DRAFT`), otherwise the active one. Edits are saved onto it with save-edits (api-spec
 * v1.3 E-23); there are no other drafts on the server.
 */
export async function findEditableVersion(
  scoreId: string,
): Promise<S['ScoreVersion']> {
  const versions = await listVersions(scoreId);
  return (
    versions.find(v => v.versionStatus === 'DRAFT') ??
    versions.find(v => v.versionStatus === 'ACTIVE') ??
    (await getActiveVersion(scoreId))
  );
}

/**
 * Saves the edits and publishes them at once (api-spec §5.8 편집 저장). The response is the
 * version that is active now; its measures, elements and notes have new ids.
 */
export function saveEdits(
  versionId: string,
  body: S['ScoreEditSaveRequest'],
): Promise<S['ScoreVersion']> {
  if (USE_MOCKS) return mock.saveScoreEdits(versionId, body);
  return unwrap(
    api.POST('/score-versions/{versionId}/save-edits', {
      params: {path: {versionId}},
      body,
    }),
  );
}

/** Who saved first, from a `409 STALE_BASE_VERSION` (both may be missing). */
export type StaleSave = {
  publishedBy: string | null;
  publishedAt: string | null;
};

export function staleSaveOf(error: unknown): StaleSave | null {
  if (!(error instanceof ApiError) || error.code !== 'STALE_BASE_VERSION') {
    return null;
  }
  const text = (value: unknown) => (typeof value === 'string' ? value : null);
  return {
    publishedBy: text(error.problem?.publishedBy),
    publishedAt: text(error.problem?.publishedAt),
  };
}

/** Throws away the uploaded first version that was never saved (api-spec §5.8 폐기). */
export function discardDraft(versionId: string): Promise<S['ScoreVersion']> {
  if (USE_MOCKS) return mock.discardScoreVersion(versionId);
  return unwrap(
    api.POST('/score-versions/{versionId}/discard', {
      params: {path: {versionId}},
    }),
  );
}

/** Name and kind of the score's group, for the save dialog. */
export async function scoreGroupOf(
  groupId: string,
): Promise<{name: string; kind: S['PartGroup']['kind']}> {
  const name = await groupNameOf(groupId).catch(() => '그룹');
  const kind = await getGroup(groupId)
    .then(group => group.kind)
    // A mock score group the group API does not know: treat it as an ensemble.
    .catch(() => 'ENSEMBLE' as const);
  return {name, kind};
}

export function listAnnotations(versionId: string): Promise<S['Annotation'][]> {
  if (USE_MOCKS) return mock.listAnnotations(versionId);
  return unwrap(
    api.GET('/score-versions/{versionId}/annotations', {
      params: {path: {versionId}},
    }),
  );
}

/** Private notes only; shared notes are saved with save-edits (api-spec §5.13). */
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

/** Moves or resizes a private note in one request (api-spec §5.13 N4). */
export function updateAnnotation(
  annotationId: string,
  body: S['AnnotationUpdateRequest'],
): Promise<S['Annotation']> {
  if (USE_MOCKS) return mock.updateAnnotation(annotationId, body);
  return unwrap(
    api.PATCH('/annotations/{annotationId}', {
      params: {path: {annotationId}},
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

/**
 * Distinct members of the group and its subgroups, for the publish dialog. Throws when a
 * subgroup cannot be read, so the dialog shows no number rather than a wrong one.
 */
export async function groupMemberCount(groupId: string): Promise<number> {
  // Demo session: the mock groups know the members of groups the demo user manages; other
  // mock score groups fall back to fixed counts.
  if (isDemoSession()) {
    const count = await completeTreeCount(groupId);
    if (count > 0) return count;
  }
  if (USE_MOCKS) return mock.groupMemberCount(groupId);
  return completeTreeCount(groupId);
}

async function completeTreeCount(groupId: string): Promise<number> {
  const {count, complete} = await treeMemberCount(groupId);
  if (!complete) throw new Error('Some subgroups could not be read.');
  return count;
}

/**
 * Of the score groups `groupIds`, those whose scores the user may edit (MANAGER: LEADER of
 * the group or of an ancestor). Mock scores with a real login carry mock group ids the group
 * API cannot resolve, so all of them count, as before.
 */
export async function manageableScoreGroups(
  userId: string,
  groupIds: string[],
): Promise<Set<string>> {
  if (USE_MOCKS && !isDemoSession()) return new Set(groupIds);
  return manageableGroupIds(userId, groupIds);
}
