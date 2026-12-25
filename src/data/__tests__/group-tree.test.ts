import type {Schemas} from '@/api/client';
import {
  loadSubtree,
  manageableGroupIds,
  treeMemberCount,
} from '@/data/group-tree';
import {
  getGroup,
  listGroupMemberships,
  listMyMemberships,
  listSubGroups,
} from '@/data/groups';

jest.mock('@/data/groups', () => ({
  getGroup: jest.fn(),
  listGroupMemberships: jest.fn(),
  listMyMemberships: jest.fn(),
  listSubGroups: jest.fn(),
}));

type PartGroup = Schemas['PartGroup'];
type Membership = Schemas['Membership'];

const mockGetGroup = getGroup as jest.MockedFunction<typeof getGroup>;
const mockListGroupMemberships = listGroupMemberships as jest.MockedFunction<
  typeof listGroupMemberships
>;
const mockListMyMemberships = listMyMemberships as jest.MockedFunction<
  typeof listMyMemberships
>;
const mockListSubGroups = listSubGroups as jest.MockedFunction<
  typeof listSubGroups
>;

function makeGroup(
  groupId: string,
  parentGroupId: string | null,
  rootGroupId: string,
  name: string,
  groupStatus: PartGroup['groupStatus'] = 'ACTIVE',
): PartGroup {
  return {
    groupId,
    parentGroupId,
    rootGroupId,
    name,
    kind: 'ENSEMBLE',
    groupStatus,
  };
}

function makeMembership(
  membershipId: string,
  userId: string,
  groupId: string,
  rootGroupId: string,
  role: Membership['role'] = 'MEMBER',
  membershipStatus: Membership['membershipStatus'] = 'ACTIVE',
): Membership {
  return {membershipId, userId, groupId, rootGroupId, role, membershipStatus};
}

function setupFakes({
  groups = {},
  subGroups = {},
  membershipsByGroup = {},
  myMemberships = [],
}: {
  groups?: Record<string, PartGroup>;
  subGroups?: Record<string, PartGroup[]>;
  membershipsByGroup?: Record<string, Membership[]>;
  myMemberships?: Membership[];
}) {
  mockGetGroup.mockImplementation(async id => {
    const group = groups[id];
    if (!group) throw new Error(`Group not found: ${id}`);
    return group;
  });
  mockListSubGroups.mockImplementation(async id => subGroups[id] ?? []);
  mockListGroupMemberships.mockImplementation(async id => {
    const memberships = membershipsByGroup[id] ?? [];
    return {memberships, total: memberships.length};
  });
  mockListMyMemberships.mockResolvedValue(myMemberships);
}

beforeEach(() => {
  jest.resetAllMocks();
});

describe('treeMemberCount', () => {
  it('counts distinct active users across root and subgroups with overlap', async () => {
    const subA = makeGroup('sub-a', 'root', 'root', '플루트 1st');
    const subB = makeGroup('sub-b', 'root', 'root', '플루트 2nd');
    setupFakes({
      subGroups: {root: [subA, subB]},
      membershipsByGroup: {
        root: [makeMembership('m1', 'u1', 'root', 'root', 'LEADER')],
        'sub-a': [
          makeMembership('m2', 'u1', 'sub-a', 'root'),
          makeMembership('m3', 'u2', 'sub-a', 'root'),
          makeMembership('m4', 'u3', 'sub-a', 'root'),
          makeMembership('m5', 'u4', 'sub-a', 'root'),
        ],
        'sub-b': [
          makeMembership('m6', 'u5', 'sub-b', 'root'),
          makeMembership('m7', 'u6', 'sub-b', 'root'),
          makeMembership('m8', 'u7', 'sub-b', 'root'),
          makeMembership('m9', 'u8', 'sub-b', 'root'),
          makeMembership('m10', 'u9', 'sub-b', 'root'),
        ],
      },
    });

    await expect(treeMemberCount('root')).resolves.toEqual({
      count: 9,
      direct: 1,
      complete: true,
    });
  });

  it('excludes inactive subgroups and inactive memberships', async () => {
    const activeSub = makeGroup('sub-a', 'root', 'root', '활성', 'ACTIVE');
    const discardedSub = makeGroup(
      'sub-d',
      'root',
      'root',
      '폐기',
      'DISCARDED',
    );
    setupFakes({
      subGroups: {root: [activeSub, discardedSub]},
      membershipsByGroup: {
        root: [
          makeMembership('m1', 'u1', 'root', 'root', 'LEADER', 'ACTIVE'),
          makeMembership('m2', 'u2', 'root', 'root', 'MEMBER', 'WITHDRAWN'),
        ],
        'sub-a': [
          makeMembership('m3', 'u3', 'sub-a', 'root', 'MEMBER', 'ACTIVE'),
          makeMembership('m4', 'u4', 'sub-a', 'root', 'MEMBER', 'WITHDRAWN'),
        ],
        'sub-d': [
          makeMembership('m5', 'u5', 'sub-d', 'root', 'MEMBER', 'ACTIVE'),
        ],
      },
    });

    await expect(treeMemberCount('root')).resolves.toEqual({
      count: 2,
      direct: 1,
      complete: true,
    });
  });

  it('returns direct count and complete false when root listSubGroups rejects', async () => {
    setupFakes({
      membershipsByGroup: {
        root: [
          makeMembership('m1', 'u1', 'root', 'root'),
          makeMembership('m2', 'u2', 'root', 'root'),
        ],
      },
    });
    mockListSubGroups.mockRejectedValue(new Error('forbidden'));

    await expect(treeMemberCount('root')).resolves.toEqual({
      count: 2,
      direct: 2,
      complete: false,
    });
  });

  it('rejects when root membership listing fails', async () => {
    setupFakes({});
    mockListGroupMemberships.mockRejectedValue(new Error('network error'));

    await expect(treeMemberCount('root')).rejects.toThrow('network error');
  });

  it('returns partial readable count and complete false on descendant failure', async () => {
    const subA = makeGroup('sub-a', 'root', 'root', 'A');
    const subB = makeGroup('sub-b', 'root', 'root', 'B');
    setupFakes({
      subGroups: {root: [subA, subB]},
      membershipsByGroup: {
        root: [makeMembership('m1', 'u1', 'root', 'root')],
        'sub-b': [makeMembership('m2', 'u2', 'sub-b', 'root')],
      },
    });
    mockListGroupMemberships.mockImplementation(async id => {
      if (id === 'sub-a') throw new Error('sub-a failed');
      const memberships =
        id === 'root'
          ? [makeMembership('m1', 'u1', 'root', 'root')]
          : [makeMembership('m2', 'u2', 'sub-b', 'root')];
      return {memberships, total: memberships.length};
    });

    await expect(treeMemberCount('root')).resolves.toEqual({
      count: 2,
      direct: 1,
      complete: false,
    });
  });

  it('returns readable count and complete false when descendant listSubGroups fails', async () => {
    const subA = makeGroup('sub-a', 'root', 'root', 'A');
    setupFakes({
      membershipsByGroup: {
        root: [makeMembership('m1', 'u1', 'root', 'root')],
        'sub-a': [makeMembership('m2', 'u2', 'sub-a', 'root')],
      },
    });
    mockListSubGroups.mockImplementation(async id => {
      if (id === 'root') return [subA];
      throw new Error('sub-a listSubGroups failed');
    });

    await expect(treeMemberCount('root')).resolves.toEqual({
      count: 2,
      direct: 1,
      complete: false,
    });
  });
});

describe('loadSubtree', () => {
  it('returns inclusive and direct counts at every level including grandchild and fetches memberships once per node', async () => {
    const root = makeGroup('root', null, 'root', '오케스트라');
    const child1 = makeGroup('c1', 'root', 'root', '목관');
    const grandchild1 = makeGroup('gc1', 'c1', 'root', '플루트');
    const child2 = makeGroup('c2', 'root', 'root', '현악');

    setupFakes({
      subGroups: {
        root: [child1, child2],
        c1: [grandchild1],
        gc1: [],
        c2: [],
      },
      membershipsByGroup: {
        root: [makeMembership('m1', 'u1', 'root', 'root', 'LEADER')],
        c1: [
          makeMembership('m2', 'u1', 'c1', 'root'),
          makeMembership('m3', 'u2', 'c1', 'root'),
        ],
        gc1: [
          makeMembership('m4', 'u2', 'gc1', 'root'),
          makeMembership('m5', 'u3', 'gc1', 'root'),
          makeMembership('m6', 'u4', 'gc1', 'root'),
        ],
        c2: [makeMembership('m7', 'u5', 'c2', 'root')],
      },
    });

    const rows = await loadSubtree(root, [], true);

    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({
      group: root,
      path: [],
      depth: 0,
      memberCount: 5,
      directMemberCount: 1,
      childCount: 2,
      manageable: true,
    });
    expect(rows[1]).toMatchObject({
      group: child1,
      path: ['오케스트라'],
      depth: 1,
      memberCount: 4,
      directMemberCount: 2,
      childCount: 1,
      manageable: true,
    });
    expect(rows[2]).toMatchObject({
      group: grandchild1,
      path: ['오케스트라', '목관'],
      depth: 2,
      memberCount: 3,
      directMemberCount: 3,
      childCount: 0,
      manageable: true,
    });
    expect(rows[3]).toMatchObject({
      group: child2,
      path: ['오케스트라'],
      depth: 1,
      memberCount: 1,
      directMemberCount: 1,
      childCount: 0,
      manageable: true,
    });
    expect(mockListGroupMemberships).toHaveBeenCalledTimes(4);
  });

  it('falls back to direct count for grandchild and ancestors on grandchild membership rejection while keeping sibling subtree inclusive', async () => {
    const root = makeGroup('root', null, 'root', '오케스트라');
    const child1 = makeGroup('c1', 'root', 'root', '목관');
    const grandchild1 = makeGroup('gc1', 'c1', 'root', '플루트');
    const child2 = makeGroup('c2', 'root', 'root', '현악');
    const grandchild2 = makeGroup('gc2', 'c2', 'root', '바이올린');

    setupFakes({
      subGroups: {
        root: [child1, child2],
        c1: [grandchild1],
        gc1: [],
        c2: [grandchild2],
        gc2: [],
      },
      membershipsByGroup: {
        root: [makeMembership('m1', 'u1', 'root', 'root', 'LEADER')],
        c1: [makeMembership('m2', 'u2', 'c1', 'root')],
        c2: [makeMembership('m3', 'u3', 'c2', 'root')],
        gc2: [makeMembership('m4', 'u4', 'gc2', 'root')],
      },
    });
    mockListGroupMemberships.mockImplementation(async id => {
      if (id === 'gc1') throw new Error('gc1 membership forbidden');
      const map: Record<string, Membership[]> = {
        root: [makeMembership('m1', 'u1', 'root', 'root', 'LEADER')],
        c1: [makeMembership('m2', 'u2', 'c1', 'root')],
        c2: [makeMembership('m3', 'u3', 'c2', 'root')],
        gc2: [makeMembership('m4', 'u4', 'gc2', 'root')],
      };
      const memberships = map[id] ?? [];
      return {memberships, total: memberships.length};
    });

    const rows = await loadSubtree(root, [], true);

    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({
      group: root,
      memberCount: 1,
      directMemberCount: 1,
      childCount: 2,
    });
    expect(rows[1]).toMatchObject({
      group: child1,
      memberCount: 1,
      directMemberCount: 1,
      childCount: 1,
    });
    expect(rows[2]).toMatchObject({
      group: grandchild1,
      memberCount: 0,
      directMemberCount: 0,
      childCount: 0,
    });
    expect(rows[3]).toMatchObject({
      group: child2,
      memberCount: 2,
      directMemberCount: 1,
      childCount: 1,
    });
    expect(rows[4]).toMatchObject({
      group: grandchild2,
      memberCount: 1,
      directMemberCount: 1,
      childCount: 0,
    });
  });

  it('propagates incomplete state through ancestors on child listSubGroups rejection while keeping sibling subtree inclusive', async () => {
    const root = makeGroup('root', null, 'root', '오케스트라');
    const child1 = makeGroup('c1', 'root', 'root', '목관');
    const child2 = makeGroup('c2', 'root', 'root', '현악');
    const grandchild2 = makeGroup('gc2', 'c2', 'root', '바이올린');

    setupFakes({
      membershipsByGroup: {
        root: [makeMembership('m1', 'u1', 'root', 'root', 'LEADER')],
        c1: [makeMembership('m2', 'u2', 'c1', 'root')],
        c2: [makeMembership('m3', 'u3', 'c2', 'root')],
        gc2: [makeMembership('m4', 'u4', 'gc2', 'root')],
      },
    });
    mockListSubGroups.mockImplementation(async id => {
      if (id === 'root') return [child1, child2];
      if (id === 'c1') throw new Error('c1 listSubGroups forbidden');
      if (id === 'c2') return [grandchild2];
      return [];
    });

    const rows = await loadSubtree(root, [], true);

    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({
      group: root,
      memberCount: 1,
      directMemberCount: 1,
      childCount: 2,
    });
    expect(rows[1]).toMatchObject({
      group: child1,
      memberCount: 1,
      directMemberCount: 1,
      childCount: 0,
    });
    expect(rows[2]).toMatchObject({
      group: child2,
      memberCount: 2,
      directMemberCount: 1,
      childCount: 1,
    });
    expect(rows[3]).toMatchObject({
      group: grandchild2,
      memberCount: 1,
      directMemberCount: 1,
      childCount: 0,
    });
  });

  it('keeps inclusive counts across all levels when the entire subtree is readable', async () => {
    const root = makeGroup('root', null, 'root', '오케스트라');
    const child1 = makeGroup('c1', 'root', 'root', '목관');
    const grandchild1 = makeGroup('gc1', 'c1', 'root', '플루트');
    const child2 = makeGroup('c2', 'root', 'root', '현악');
    const grandchild2 = makeGroup('gc2', 'c2', 'root', '바이올린');

    setupFakes({
      subGroups: {
        root: [child1, child2],
        c1: [grandchild1],
        gc1: [],
        c2: [grandchild2],
        gc2: [],
      },
      membershipsByGroup: {
        root: [makeMembership('m1', 'u1', 'root', 'root', 'LEADER')],
        c1: [
          makeMembership('m2', 'u1', 'c1', 'root'),
          makeMembership('m3', 'u2', 'c1', 'root'),
        ],
        gc1: [
          makeMembership('m4', 'u2', 'gc1', 'root'),
          makeMembership('m5', 'u3', 'gc1', 'root'),
        ],
        c2: [makeMembership('m6', 'u4', 'c2', 'root')],
        gc2: [makeMembership('m7', 'u5', 'gc2', 'root')],
      },
    });

    const rows = await loadSubtree(root, [], true);

    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({
      group: root,
      memberCount: 5,
      directMemberCount: 1,
      childCount: 2,
    });
    expect(rows[1]).toMatchObject({
      group: child1,
      memberCount: 3,
      directMemberCount: 2,
      childCount: 1,
    });
    expect(rows[2]).toMatchObject({
      group: grandchild1,
      memberCount: 2,
      directMemberCount: 2,
      childCount: 0,
    });
    expect(rows[3]).toMatchObject({
      group: child2,
      memberCount: 2,
      directMemberCount: 1,
      childCount: 1,
    });
    expect(rows[4]).toMatchObject({
      group: grandchild2,
      memberCount: 1,
      directMemberCount: 1,
      childCount: 0,
    });
  });
});

describe('manageableGroupIds', () => {
  it('returns empty and never calls getGroup when user has no leader memberships', async () => {
    setupFakes({
      myMemberships: [
        makeMembership('m1', 'u1', 'g1', 'g1', 'MEMBER', 'ACTIVE'),
        makeMembership('m2', 'u1', 'g2', 'g1', 'LEADER', 'WITHDRAWN'),
      ],
    });

    const result = await manageableGroupIds('u1', ['g1', 'g2']);

    expect(Array.from(result)).toEqual([]);
    expect(mockListMyMemberships).toHaveBeenCalledTimes(1);
    expect(mockGetGroup).not.toHaveBeenCalled();
  });

  it('returns empty for MEMBER of the same group', async () => {
    setupFakes({
      groups: {g1: makeGroup('g1', null, 'g1', '오케스트라')},
      myMemberships: [makeMembership('m1', 'u1', 'g1', 'g1', 'MEMBER')],
    });

    const result = await manageableGroupIds('u1', ['g1']);

    expect(Array.from(result)).toEqual([]);
    expect(mockGetGroup).not.toHaveBeenCalled();
  });

  it('qualifies LEADER of the same group', async () => {
    setupFakes({
      groups: {g1: makeGroup('g1', null, 'g1', '오케스트라')},
      myMemberships: [makeMembership('m1', 'u1', 'g1', 'g1', 'LEADER')],
    });

    const result = await manageableGroupIds('u1', ['g1']);

    expect(Array.from(result)).toEqual(['g1']);
    expect(mockListMyMemberships).toHaveBeenCalledTimes(1);
  });

  it('qualifies LEADER of a grandparent group', async () => {
    const grandparent = makeGroup('gp', null, 'gp', '오케스트라');
    const parent = makeGroup('p', 'gp', 'gp', '목관');
    const child = makeGroup('c', 'p', 'gp', '플루트');
    setupFakes({
      groups: {gp: grandparent, p: parent, c: child},
      myMemberships: [makeMembership('m1', 'u1', 'gp', 'gp', 'LEADER')],
    });

    const result = await manageableGroupIds('u1', ['c']);

    expect(Array.from(result)).toEqual(['c']);
    expect(mockListMyMemberships).toHaveBeenCalledTimes(1);
  });

  it('returns empty for LEADER of a sibling group', async () => {
    const parent = makeGroup('p', null, 'p', '목관');
    const sibling = makeGroup('s', 'p', 'p', '클라리넷');
    const target = makeGroup('t', 'p', 'p', '플루트');
    setupFakes({
      groups: {p: parent, s: sibling, t: target},
      myMemberships: [makeMembership('m1', 'u1', 's', 'p', 'LEADER')],
    });

    const result = await manageableGroupIds('u1', ['t']);

    expect(Array.from(result)).toEqual([]);
  });

  it('returns empty when parent getGroup rejects', async () => {
    const grandparent = makeGroup('gp', null, 'gp', '오케스트라');
    const child = makeGroup('c', 'missing-parent', 'gp', '플루트');
    setupFakes({
      groups: {gp: grandparent, c: child},
      myMemberships: [makeMembership('m1', 'u1', 'gp', 'gp', 'LEADER')],
    });

    const result = await manageableGroupIds('u1', ['c']);

    expect(Array.from(result)).toEqual([]);
  });
});
