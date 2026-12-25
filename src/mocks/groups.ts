/**
 * In-memory groups, memberships, and users for the demo session (src/auth/demo.ts).
 * Mirrors the endpoints that src/data/groups.ts calls. The demo user leads 플루트 파트, which
 * has two subgroups, inside OO 오케스트라.
 */
import type {Schemas} from '@/api/client';
import {ApiError} from '@/api/errors';
import {DEMO_USER} from '@/auth/demo';
import {mockGroups} from '@/mocks/fixtures';
import {uuidv7} from '@/lib/uuid';

type S = Schemas;

const LATENCY_MS = 150;
const delay = <T>(value: T): Promise<T> =>
  new Promise(resolve =>
    setTimeout(
      () =>
        resolve(
          value === undefined
            ? value
            : (JSON.parse(JSON.stringify(value)) as T),
        ),
      LATENCY_MS,
    ),
  );
const fail = (status: number, code?: string, detail?: string) =>
  Promise.reject(new ApiError(status, {status, code, detail}));

const ROOT = mockGroups.orchestra.groupId;
const FLUTE2 = 'mock-group-flute-2';

const groups: S['PartGroup'][] = [
  {
    groupId: ROOT,
    parentGroupId: null,
    rootGroupId: ROOT,
    name: mockGroups.orchestra.name,
    kind: 'ENSEMBLE',
    groupStatus: 'ACTIVE',
  },
  {
    groupId: mockGroups.flutePart.groupId,
    parentGroupId: ROOT,
    rootGroupId: ROOT,
    name: mockGroups.flutePart.name,
    kind: 'ENSEMBLE',
    groupStatus: 'ACTIVE',
  },
  {
    groupId: mockGroups.flute1.groupId,
    parentGroupId: mockGroups.flutePart.groupId,
    rootGroupId: ROOT,
    name: mockGroups.flute1.name,
    kind: 'ENSEMBLE',
    groupStatus: 'ACTIVE',
  },
  {
    groupId: FLUTE2,
    parentGroupId: mockGroups.flutePart.groupId,
    rootGroupId: ROOT,
    name: '플루트 2nd',
    kind: 'ENSEMBLE',
    groupStatus: 'ACTIVE',
  },
];

const users: (S['UserSummary'] & {email: string})[] = [
  {
    userId: DEMO_USER.userId,
    displayName: DEMO_USER.displayName,
    email: DEMO_USER.email ?? '',
  },
  ...[
    ['kim-doyun', '김도윤'],
    ['park-jimin', '박지민'],
    ['lee-seojun', '이서준'],
    ['jung-haeun', '정하은'],
    ['choi-minseo', '최민서'],
    ['han-jiwoo', '한지우'],
    ['oh-yuna', '오유나'],
    ['kang-minho', '강민호'],
    ['yoon-sua', '윤수아'],
    ['lim-junho', '임준호'],
    ['seo-dahye', '서다혜'],
    ['moon-taeyang', '문태양'],
    ['kim-seoyeon', '김서연'],
  ].map(([id, name]) => ({
    userId: `mock-user-${id}`,
    displayName: name,
    email: `${id.replace('-', '.')}@example.com`,
  })),
];

const memberships: S['Membership'][] = [];
function join(userId: string, groupId: string, role: S['MembershipRole']) {
  const group = groups.find(g => g.groupId === groupId);
  if (!group) throw new Error(`unknown mock group ${groupId}`);
  const membership: S['Membership'] = {
    membershipId: uuidv7(),
    userId,
    groupId,
    rootGroupId: group.rootGroupId,
    role,
    membershipStatus: 'ACTIVE',
  };
  memberships.push(membership);
  return membership;
}
join(DEMO_USER.userId, mockGroups.flutePart.groupId, 'LEADER');
join('mock-user-oh-yuna', mockGroups.flutePart.groupId, 'MEMBER');
join('mock-user-kang-minho', mockGroups.flutePart.groupId, 'MEMBER');
for (const id of [
  'kim-doyun',
  'park-jimin',
  'lee-seojun',
  'jung-haeun',
  'choi-minseo',
  'han-jiwoo',
]) {
  join(`mock-user-${id}`, mockGroups.flute1.groupId, 'MEMBER');
}
for (const id of ['yoon-sua', 'lim-junho', 'seo-dahye', 'moon-taeyang']) {
  join(`mock-user-${id}`, FLUTE2, 'MEMBER');
}
join('mock-user-kim-seoyeon', FLUTE2, 'MEMBER');
// 김서연 starts outside the tree so the demo can add her by email.
memberships.pop();

const active = (m: S['Membership']) => m.membershipStatus === 'ACTIVE';

export function listMyMemberships(userId: string): Promise<S['Membership'][]> {
  return delay(memberships.filter(m => m.userId === userId && active(m)));
}

export function getGroup(groupId: string): Promise<S['PartGroup']> {
  const group = groups.find(g => g.groupId === groupId);
  return group ? delay(group) : fail(404);
}

export function listSubGroups(groupId: string): Promise<S['PartGroup'][]> {
  return delay(
    groups.filter(
      g => g.parentGroupId === groupId && g.groupStatus === 'ACTIVE',
    ),
  );
}

export function listGroupMemberships(
  groupId: string,
): Promise<S['Membership'][]> {
  return delay(memberships.filter(m => m.groupId === groupId && active(m)));
}

export function getUserSummary(userId: string): Promise<S['UserSummary']> {
  const user = users.find(u => u.userId === userId);
  return user
    ? delay({userId: user.userId, displayName: user.displayName})
    : fail(404);
}

export function searchUsersByEmail(email: string): Promise<S['UserSummary'][]> {
  const wanted = email.trim().toLowerCase();
  return delay(
    users
      .filter(u => u.email.toLowerCase() === wanted)
      .map(u => ({userId: u.userId, displayName: u.displayName})),
  );
}

export function addMember(
  groupId: string,
  userId: string,
): Promise<S['Membership']> {
  const group = groups.find(g => g.groupId === groupId);
  if (!group) return fail(404);
  const inTree = memberships.some(
    m =>
      m.userId === userId && m.rootGroupId === group.rootGroupId && active(m),
  );
  if (inTree) return fail(409, 'ALREADY_MEMBER');
  return delay(join(userId, groupId, 'MEMBER'));
}

export function removeMember(membershipId: string): Promise<S['Membership']> {
  const membership = memberships.find(m => m.membershipId === membershipId);
  if (!membership) return fail(404);
  if (membership.role === 'LEADER')
    return fail(409, 'LEADER_SUCCESSOR_REQUIRED');
  membership.membershipStatus = 'WITHDRAWN';
  return delay(membership);
}

export function createGroup(
  name: string,
  kind: S['PartGroup']['kind'] = 'ENSEMBLE',
): Promise<S['PartGroup']> {
  const groupId = `mock-group-${uuidv7()}`;
  const group: S['PartGroup'] = {
    groupId,
    parentGroupId: null,
    rootGroupId: groupId,
    name,
    kind,
    groupStatus: 'ACTIVE',
  };
  groups.push(group);
  join(DEMO_USER.userId, groupId, 'LEADER');
  return delay(group);
}

/** A leader who is already in the same tree is moved into the new group (api-spec §5.2 G4). */
export function createSubGroup(
  parentGroupId: string,
  name: string,
  leaderUserId: string,
): Promise<S['PartGroup']> {
  const parent = groups.find(g => g.groupId === parentGroupId);
  if (!parent) return fail(404);
  const existing = memberships.find(
    m =>
      m.userId === leaderUserId &&
      m.rootGroupId === parent.rootGroupId &&
      active(m),
  );
  // Moving a leader would leave their group without one (api-spec §5.3 move).
  if (existing?.role === 'LEADER')
    return fail(409, 'LEADER_SUCCESSOR_REQUIRED');
  const group: S['PartGroup'] = {
    groupId: `mock-group-${uuidv7()}`,
    parentGroupId,
    rootGroupId: parent.rootGroupId,
    name,
    kind: 'ENSEMBLE',
    groupStatus: 'ACTIVE',
  };
  groups.push(group);
  if (existing) {
    Object.assign(existing, {groupId: group.groupId, role: 'LEADER'});
  } else {
    join(leaderUserId, group.groupId, 'LEADER');
  }
  return delay(group);
}

export function renameGroup(
  groupId: string,
  name: string,
): Promise<S['PartGroup']> {
  const group = groups.find(g => g.groupId === groupId);
  if (!group) return fail(404);
  group.name = name;
  return delay(group);
}

export function deleteGroup(groupId: string): Promise<S['PartGroup']> {
  const group = groups.find(g => g.groupId === groupId);
  if (!group || group.groupStatus !== 'ACTIVE') return fail(404);
  if (
    groups.some(g => g.parentGroupId === groupId && g.groupStatus === 'ACTIVE')
  ) {
    return fail(409, 'GROUP_HAS_SUBGROUPS');
  }
  const members = memberships.filter(m => m.groupId === groupId && active(m));
  if (members.length >= 2) return fail(409, 'GROUP_HAS_OTHER_MEMBERS');
  group.groupStatus = 'DISCARDED';
  for (const m of members) m.membershipStatus = 'WITHDRAWN';
  return delay(group);
}

export function assignLeader(
  groupId: string,
  membershipId: string,
): Promise<S['Membership']> {
  const target = memberships.find(
    m => m.membershipId === membershipId && m.groupId === groupId && active(m),
  );
  if (!target) return fail(400, 'INVALID_REFERENCE');
  for (const m of memberships) {
    if (m.groupId === groupId && active(m) && m.role === 'LEADER') {
      Object.assign(m, {role: 'MEMBER'});
    }
  }
  Object.assign(target, {role: 'LEADER'});
  return delay(target);
}

export function moveMember(
  membershipId: string,
  targetGroupId: string,
): Promise<S['Membership']> {
  const membership = memberships.find(
    m => m.membershipId === membershipId && active(m),
  );
  const target = groups.find(g => g.groupId === targetGroupId);
  if (!membership || !target) return fail(404);
  if (target.rootGroupId !== membership.rootGroupId) {
    return fail(400, 'INVALID_REFERENCE');
  }
  if (membership.role === 'LEADER') {
    return fail(409, 'LEADER_SUCCESSOR_REQUIRED');
  }
  Object.assign(membership, {groupId: targetGroupId});
  return delay(membership);
}

export function leaveGroup(membershipId: string): Promise<S['Membership']> {
  const membership = memberships.find(
    m => m.membershipId === membershipId && active(m),
  );
  if (!membership) return fail(404);
  const others = memberships.filter(
    m => m.groupId === membership.groupId && active(m),
  );
  if (others.length === 1) return fail(409, 'USE_DELETE_GROUP');
  if (membership.role === 'LEADER') {
    return fail(409, 'LEADER_SUCCESSOR_REQUIRED');
  }
  membership.membershipStatus = 'WITHDRAWN';
  return delay(membership);
}
