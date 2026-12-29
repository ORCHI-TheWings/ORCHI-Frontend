/**
 * Groups and memberships. The real API, also when EXPO_PUBLIC_USE_MOCKS=true; only the demo
 * session (src/auth/demo.ts) reads the in-memory mocks.
 */
import {api, type Schemas} from '@/api/client';
import {errorMessage, unwrap} from '@/api/errors';
import {isDemoSession} from '@/auth/demo';
import * as mock from '@/mocks/groups';

type S = Schemas;

// Membership lists read every page of this size (api-spec §1.1).
// TODO(needs confirmation: api-spec §1.1 pagination): searchUsersByEmail still reads only its
// first page (20 rows).
const PAGE_SIZE = 100;

type Paged<T> = {content: T[]; page: S['PageMeta']};

/** Every row of a paged list: requests page 0, 1, 2… until the last page (api-spec §1.1). */
async function readAllPages<T>(
  read: (query: {page: number; size: number}) => Promise<Paged<T>>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; ; page++) {
    const result = await read({page, size: PAGE_SIZE});
    rows.push(...result.content);
    if (page + 1 >= result.page.totalPages) return rows;
  }
}

export async function listMyMemberships(
  userId: string,
): Promise<S['Membership'][]> {
  if (isDemoSession()) return mock.listMyMemberships(userId);
  const memberships = await readAllPages(query =>
    unwrap(
      api.GET('/users/{userId}/memberships', {
        params: {path: {userId}, query},
      }),
    ),
  );
  return memberships.filter(m => m.membershipStatus === 'ACTIVE');
}

export function getGroup(groupId: string): Promise<S['PartGroup']> {
  if (isDemoSession()) return mock.getGroup(groupId);
  return unwrap(api.GET('/part-groups/{groupId}', {params: {path: {groupId}}}));
}

export function listSubGroups(groupId: string): Promise<S['PartGroup'][]> {
  if (isDemoSession()) return mock.listSubGroups(groupId);
  return unwrap(
    api.GET('/part-groups/{groupId}/part-groups', {params: {path: {groupId}}}),
  );
}

export async function listGroupMemberships(
  groupId: string,
): Promise<{memberships: S['Membership'][]; total: number}> {
  if (isDemoSession()) {
    const memberships = await mock.listGroupMemberships(groupId);
    return {memberships, total: memberships.length};
  }
  const all = await readAllPages(query =>
    unwrap(
      api.GET('/part-groups/{groupId}/memberships', {
        params: {path: {groupId}, query},
      }),
    ),
  );
  // TODO(needs confirmation: api-spec §5.3): whether the list includes WITHDRAWN rows is not
  // stated; only ACTIVE members are shown and counted.
  const memberships = all.filter(m => m.membershipStatus === 'ACTIVE');
  return {memberships, total: memberships.length};
}

/** Display name of any user (others get only userId and displayName). */
export async function getUserSummary(
  userId: string,
): Promise<S['UserSummary']> {
  if (isDemoSession()) return mock.getUserSummary(userId);
  const user = await unwrap(
    api.GET('/users/{userId}', {params: {path: {userId}}}),
  );
  return {userId: user.userId, displayName: user.displayName};
}

/** Exact email match only (api-spec §5.1 U1). Requires an active LEADER membership. */
export async function searchUsersByEmail(
  email: string,
): Promise<S['UserSummary'][]> {
  if (isDemoSession()) return mock.searchUsersByEmail(email);
  const page = await unwrap(
    api.GET('/users', {params: {query: {email, page: 0, size: 20}}}),
  );
  return page.content;
}

export function addMember(
  groupId: string,
  userId: string,
): Promise<S['Membership']> {
  if (isDemoSession()) return mock.addMember(groupId, userId);
  return unwrap(
    api.POST('/part-groups/{groupId}/memberships', {
      params: {path: {groupId}},
      body: {userId},
    }),
  );
}

export function removeMember(membershipId: string): Promise<S['Membership']> {
  if (isDemoSession()) return mock.removeMember(membershipId);
  return unwrap(
    api.POST('/memberships/{membershipId}/remove', {
      params: {path: {membershipId}},
    }),
  );
}

/**
 * A new top-level group. `PERSONAL` is the one-person practice room of a new account (api-spec
 * §5.2 E-22); groups made on the group tab are ensembles.
 */
export function createGroup(
  name: string,
  kind: S['PartGroup']['kind'] = 'ENSEMBLE',
): Promise<S['PartGroup']> {
  if (isDemoSession()) return mock.createGroup(name, kind);
  return unwrap(api.POST('/part-groups', {body: {name, kind}}));
}

export function createSubGroup(
  parentGroupId: string,
  name: string,
  leaderUserId: string,
): Promise<S['PartGroup']> {
  if (isDemoSession()) {
    return mock.createSubGroup(parentGroupId, name, leaderUserId);
  }
  return unwrap(
    api.POST('/part-groups/{groupId}/part-groups', {
      params: {path: {groupId: parentGroupId}},
      body: {name, leaderUserId},
    }),
  );
}

/** "OO 오케스트라 · 플루트 1st" for the home header. */
export async function membershipLabel(userId: string): Promise<string | null> {
  const memberships = await listMyMemberships(userId);
  // TODO(needs confirmation: plan.md 5.1 #4): with several memberships it is not decided
  // which one the header shows; the first one is used.
  const first = memberships[0];
  if (!first) return null;
  const group = await getGroup(first.groupId);
  if (first.rootGroupId === first.groupId) return group.name;
  const root = await getGroup(first.rootGroupId).catch(() => null);
  return root ? `${root.name} · ${group.name}` : group.name;
}

/** Rename (api-spec §5.2 수정, name only). */
export function renameGroup(
  groupId: string,
  name: string,
): Promise<S['PartGroup']> {
  if (isDemoSession()) return mock.renameGroup(groupId, name);
  return unwrap(
    api.PATCH('/part-groups/{groupId}', {
      params: {path: {groupId}},
      body: {name},
    }),
  );
}

/**
 * Deletes a group. Refused with 409 GROUP_HAS_SUBGROUPS, GROUP_HAS_OTHER_MEMBERS (two or more
 * members) or FOREIGN_DRAFT_OPEN.
 */
export function deleteGroup(groupId: string): Promise<unknown> {
  if (isDemoSession()) return mock.deleteGroup(groupId);
  return unwrap(
    api.POST('/part-groups/{groupId}/delete-group', {
      params: {path: {groupId}},
    }),
  );
}

/** Makes an active member of the group its LEADER; the former leader becomes MEMBER. */
export function assignLeader(
  groupId: string,
  membershipId: string,
): Promise<unknown> {
  if (isDemoSession()) return mock.assignLeader(groupId, membershipId);
  return unwrap(
    api.POST('/part-groups/{groupId}/assign-leader', {
      params: {path: {groupId}},
      body: {membershipId},
    }),
  );
}

/** Moves a member to another group of the same tree. */
export function moveMember(
  membershipId: string,
  targetGroupId: string,
): Promise<unknown> {
  if (isDemoSession()) return mock.moveMember(membershipId, targetGroupId);
  return unwrap(
    api.POST('/memberships/{membershipId}/move', {
      params: {path: {membershipId}},
      body: {targetGroupId},
    }),
  );
}

/** Leaves a group (own membership). */
export function leaveGroup(membershipId: string): Promise<unknown> {
  if (isDemoSession()) return mock.leaveGroup(membershipId);
  return unwrap(
    api.POST('/memberships/{membershipId}/leave', {
      params: {path: {membershipId}},
    }),
  );
}

/** Why the server refused a group or membership change, in the user's words. */
export function groupErrorMessage(error: unknown): string {
  return errorMessage(error, {
    byCode: {
      GROUP_HAS_SUBGROUPS:
        '하위 그룹이 있어 삭제할 수 없어요. 하위 그룹을 먼저 삭제해 주세요.',
      GROUP_HAS_OTHER_MEMBERS:
        '다른 구성원이 있어 삭제할 수 없어요. 구성원을 먼저 옮기거나 제외해 주세요.',
      FOREIGN_DRAFT_OPEN:
        '다른 사람이 올리고 아직 저장하지 않은 악보가 있어 삭제할 수 없어요.',
      LEADER_SUCCESSOR_REQUIRED:
        '관리자는 다른 관리자를 정한 뒤에 나가거나 옮기거나 제외할 수 있어요.',
      USE_DELETE_GROUP:
        '혼자 있는 그룹은 나갈 수 없어요. 그룹을 삭제해 주세요.',
      LEADER_HAS_OPEN_DRAFT:
        '지금 관리자가 올리고 아직 저장하지 않은 악보가 있어요. 그 악보를 저장하거나 버린 뒤에 바꿀 수 있어요.',
      INVALID_REFERENCE: '같은 최상위 그룹 안에서만 옮길 수 있어요.',
      // TODO(needs confirmation: api-spec §5.3 소속 생성): the spec names no 409 code here; the
      // backend answers ALREADY_MEMBER when the user is already in the same tree.
      ALREADY_MEMBER:
        '이미 이 악단의 다른 그룹에 있는 사람이에요. 같은 악단 안에서는 옮기기로 데려와 주세요.',
    },
    byStatus: {
      403: '이 그룹을 관리할 권한이 없어요.',
      404: '그룹이나 구성원을 찾을 수 없어요. 이미 바뀌었을 수 있어요.',
    },
  });
}

export type MemberRow = {membership: S['Membership']; name: string};

/**
 * Display names for a group's members.
 * TODO(needs confirmation: api-spec §5.3): memberships carry no name, so each member is read with
 * GET /users/{userId} (N+1).
 */
export async function loadMembers(groupId: string): Promise<MemberRow[]> {
  const {memberships} = await listGroupMemberships(groupId);
  const rows = await Promise.all(
    memberships.map(async membership => {
      const user = await getUserSummary(membership.userId).catch(() => null);
      return {membership, name: user?.displayName ?? '이름 없음'};
    }),
  );
  // Leader first, then by name.
  return rows.sort(
    (a, b) =>
      Number(b.membership.role === 'LEADER') -
        Number(a.membership.role === 'LEADER') ||
      a.name.localeCompare(b.name, 'ko'),
  );
}
