/**
 * Groups and memberships. The real API, also when EXPO_PUBLIC_USE_MOCKS=true; only the demo
 * session (src/auth/demo.ts) reads the in-memory mocks.
 */
import {api, type Schemas} from '@/api/client';
import {unwrap} from '@/api/errors';
import {isDemoSession} from '@/auth/demo';
import * as mock from '@/mocks/groups';

type S = Schemas;

// TODO(needs confirmation: api-spec §1.1 pagination): only the first 100 rows are read.
const PAGE = {page: 0, size: 100};

export async function listMyMemberships(
  userId: string,
): Promise<S['Membership'][]> {
  if (isDemoSession()) return mock.listMyMemberships(userId);
  const page = await unwrap(
    api.GET('/users/{userId}/memberships', {
      params: {path: {userId}, query: PAGE},
    }),
  );
  return page.content.filter(m => m.membershipStatus === 'ACTIVE');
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
  const page = await unwrap(
    api.GET('/part-groups/{groupId}/memberships', {
      params: {path: {groupId}, query: PAGE},
    }),
  );
  // TODO(needs confirmation: api-spec §5.3): whether the list includes WITHDRAWN rows is not
  // stated; only ACTIVE members are shown and counted.
  const memberships = page.content.filter(m => m.membershipStatus === 'ACTIVE');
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

export function createGroup(name: string): Promise<S['PartGroup']> {
  if (isDemoSession()) return mock.createGroup(name);
  return unwrap(api.POST('/part-groups', {body: {name}}));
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
