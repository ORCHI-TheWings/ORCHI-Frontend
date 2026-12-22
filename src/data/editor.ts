/** Score editing and publishing (mock or API, see src/data/scores.ts). */
import {api, type Schemas} from '@/api/client';
import {ApiError, unwrap} from '@/api/errors';
import {isDemoSession} from '@/auth/demo';
import {USE_MOCKS} from '@/config';
import {manageableGroupIds, treeMemberCount} from '@/data/group-tree';
import {getGroup, listGroupMemberships} from '@/data/groups';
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

/** What the editor opens on: a draft of mine, nothing yet, or someone else's draft. */
export type EditorEntry =
  | {kind: 'draft'; draft: S['ScoreVersion']}
  | {kind: 'start'; active: S['ScoreVersion']}
  | {kind: 'othersDraft'; draft: S['ScoreVersion']};

/**
 * Finds the draft to edit without creating one: opening the editor only to look must not
 * leave a draft behind. A score can have one open draft (api-spec §5.8 V2); another user's
 * draft cannot be edited (its changes are AUTHOR-only), so it is reported, not opened.
 * A score uploaded but never published has its first version as the draft.
 */
export async function findDraft(
  scoreId: string,
  userId: string,
): Promise<EditorEntry> {
  const versions = await listVersions(scoreId);
  const draft = versions.find(v => v.versionStatus === 'DRAFT');
  if (draft) {
    return draft.createdBy && draft.createdBy !== userId
      ? {kind: 'othersDraft', draft}
      : {kind: 'draft', draft};
  }
  const active =
    versions.find(v => v.versionStatus === 'ACTIVE') ??
    (await getActiveVersion(scoreId));
  return {kind: 'start', active};
}

/** Starts a draft from the active version (the user pressed 편집 시작). */
export async function startDraft(
  scoreId: string,
  activeVersionId: string,
): Promise<void> {
  try {
    await createDraft(scoreId, activeVersionId);
  } catch (error) {
    // Someone opened one meanwhile: the editor reloads and shows whose it is.
    if (!(error instanceof ApiError && error.code === 'DRAFT_ALREADY_OPEN')) {
      throw error;
    }
  }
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

/** Corrects a recognized note or rest (READ-008). The server marks it CORRECTED. */
export function correctMusicElement(
  elementId: string,
  body: S['MusicElementUpdateRequest'],
): Promise<S['MusicElement']> {
  if (USE_MOCKS) return mock.correctMusicElement(elementId, body);
  return unwrap(
    api.PATCH('/music-elements/{elementId}', {
      params: {path: {elementId}},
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

/**
 * The score's group is the user's own solo group: a top-level group whose only member is
 * the user. Only then is publishing "applying to my score" with no announcement. A
 * one-member subgroup still gets an announcement: a conductor above it publishes to that
 * member. Anything that cannot be read counts as not solo, so the announcement stays.
 */
export async function isOwnSoloGroup(
  groupId: string,
  userId: string,
  memberCount: number | null,
): Promise<boolean> {
  if (memberCount !== 1) return false;
  try {
    const group = await getGroup(groupId);
    if (group.parentGroupId) return false;
    const {memberships} = await listGroupMemberships(groupId);
    return memberships.length === 1 && memberships[0].userId === userId;
  } catch {
    return false;
  }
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
