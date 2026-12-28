/** Group trees for the group list and member management screens (real API). */
import type {Schemas} from '@/api/client';
import {
  getGroup,
  listGroupMemberships,
  listMyMemberships,
  listSubGroups,
} from '@/data/groups';

type S = Schemas;

export type GroupNode = {
  group: S['PartGroup'];
  /** Names from the root down to the parent, e.g. ["OO 오케스트라", "플루트 파트"]. */
  path: string[];
  depth: number;
  /** Distinct ACTIVE users in the group and its ACTIVE descendants. */
  memberCount: number;
  /** ACTIVE memberships of exactly this group. */
  directMemberCount: number;
  childCount: number;
  /** The signed-in user leads this group or one of its ancestors (MANAGER). */
  manageable: boolean;
  /** The signed-in user's own membership in exactly this group, if any. */
  myMembership?: S['Membership'];
};

const MAX_DEPTH = 5;

/** Cached `getGroup` for one load, so a shared ancestor is fetched once. */
function groupCache() {
  const cache = new Map<string, Promise<S['PartGroup']>>();
  return (groupId: string) => {
    let hit = cache.get(groupId);
    if (!hit) {
      hit = getGroup(groupId);
      cache.set(groupId, hit);
    }
    return hit;
  };
}

/** Ancestor names, root first, not including the group itself. */
async function ancestorNames(
  group: S['PartGroup'],
  get: (groupId: string) => Promise<S['PartGroup']>,
): Promise<string[]> {
  const names: string[] = [];
  let parentId = group.parentGroupId ?? null;
  for (let i = 0; parentId && i < MAX_DEPTH; i++) {
    const parent = await get(parentId).catch(() => null);
    if (!parent) break;
    names.unshift(parent.name);
    parentId = parent.parentGroupId ?? null;
  }
  return names;
}

/** ACTIVE memberships of exactly one group. */
async function activeMemberships(groupId: string): Promise<S['Membership'][]> {
  const {memberships} = await listGroupMemberships(groupId);
  return memberships.filter(m => m.membershipStatus === 'ACTIVE');
}

/**
 * Distinct ACTIVE users in the group and its ACTIVE descendants (`count`), and ACTIVE
 * memberships of the group alone (`direct`). Throws when the group's own members cannot be
 * read. A descendant that cannot be listed or read sets `complete` to false; `count` then
 * holds what was readable.
 */
export async function treeMemberCount(
  groupId: string,
): Promise<{count: number; direct: number; complete: boolean}> {
  const users = new Set<string>();
  let complete = true;
  const visit = async (parentId: string, depth: number): Promise<void> => {
    if (depth >= MAX_DEPTH) return;
    const children = await listSubGroups(parentId).catch(() => null);
    if (!children) {
      complete = false;
      return;
    }
    await Promise.all(
      children
        .filter(g => g.groupStatus === 'ACTIVE')
        .map(async child => {
          const [members] = await Promise.all([
            activeMemberships(child.groupId).catch(() => null),
            visit(child.groupId, depth + 1),
          ]);
          if (members) for (const m of members) users.add(m.userId);
          else complete = false;
        }),
    );
  };
  const [direct] = await Promise.all([
    activeMemberships(groupId),
    visit(groupId, 0),
  ]);
  for (const m of direct) users.add(m.userId);
  return {count: users.size, direct: direct.length, complete};
}

/**
 * Counts for a row outside a managed tree. A member may not be allowed to list subgroups, so
 * when the subtree cannot be read fully the row shows the direct count, as before.
 */
async function rowCounts(
  groupId: string,
): Promise<Pick<GroupNode, 'memberCount' | 'directMemberCount'>> {
  const {count, direct, complete} = await treeMemberCount(groupId).catch(
    () => ({count: 0, direct: 0, complete: true}),
  );
  return {memberCount: complete ? count : direct, directMemberCount: direct};
}

/** A group and every active descendant, depth first, as rows. */
export async function loadSubtree(
  root: S['PartGroup'],
  rootPath: string[],
  manageable: boolean,
): Promise<GroupNode[]> {
  const rows: GroupNode[] = [];
  /**
   * Adds the rows of `group`'s subtree. Returns the distinct users in it, and whether every
   * read in it succeeded.
   */
  const visit = async (
    group: S['PartGroup'],
    path: string[],
    depth: number,
  ): Promise<{users: Set<string>; complete: boolean}> => {
    const [children, members] = await Promise.all([
      depth < MAX_DEPTH
        ? listSubGroups(group.groupId).then(
            list => list.filter(g => g.groupStatus === 'ACTIVE'),
            () => null,
          )
        : [],
      activeMemberships(group.groupId).catch(() => null),
    ]);
    const row: GroupNode = {
      group,
      path,
      depth,
      // Set below, once the subtree is counted; the row is pushed first to keep the order.
      memberCount: 0,
      directMemberCount: members?.length ?? 0,
      childCount: children?.length ?? 0,
      manageable,
    };
    rows.push(row);
    const users = new Set(members?.map(m => m.userId));
    let complete = children !== null && members !== null;
    for (const child of children ?? []) {
      const sub = await visit(child, [...path, group.name], depth + 1);
      for (const userId of sub.users) users.add(userId);
      if (!sub.complete) complete = false;
    }
    // A failed read in the subtree would undercount; show the direct count instead, as the
    // rows outside a managed tree do.
    row.memberCount = complete ? users.size : row.directMemberCount;
    return {users, complete};
  };
  await visit(root, rootPath, 0);
  return rows;
}

export type MyGroups = {
  /** Groups I lead and all their subgroups. */
  managed: GroupNode[];
  /** Groups I belong to as MEMBER, outside the managed trees. */
  joined: GroupNode[];
};

export async function loadMyGroups(userId: string): Promise<MyGroups> {
  const memberships = await listMyMemberships(userId);
  const get = groupCache();
  const leaderIds = memberships
    .filter(m => m.role === 'LEADER')
    .map(m => m.groupId);

  const managed: GroupNode[] = [];
  const seen = new Set<string>();
  for (const groupId of leaderIds) {
    if (seen.has(groupId)) continue;
    const group = await get(groupId);
    if (group.groupStatus !== 'ACTIVE') continue;
    const rows = await loadSubtree(
      group,
      await ancestorNames(group, get),
      true,
    );
    for (const row of rows) {
      if (seen.has(row.group.groupId)) continue;
      seen.add(row.group.groupId);
      managed.push({
        ...row,
        myMembership: memberships.find(m => m.groupId === row.group.groupId),
      });
    }
  }

  const joined: GroupNode[] = [];
  for (const membership of memberships) {
    if (membership.role !== 'MEMBER' || seen.has(membership.groupId)) continue;
    const group = await get(membership.groupId).catch(() => null);
    if (!group || group.groupStatus !== 'ACTIVE') continue;
    seen.add(group.groupId);
    joined.push({
      group,
      path: await ancestorNames(group, get),
      depth: 0,
      ...(await rowCounts(group.groupId)),
      childCount: 0,
      manageable: false,
      myMembership: membership,
    });
  }
  return {managed, joined};
}

/**
 * The tree shown on the group screen: the highest ancestor of `groupId` (or the group itself)
 * that the user leads, with its subgroups. When the user leads none of them, only the group
 * itself, read-only (members may not list subgroups they don't belong to).
 */
export async function loadManagedTree(
  userId: string,
  groupId: string,
): Promise<{
  root: S['PartGroup'];
  rows: GroupNode[];
  manageable: boolean;
  memberships: S['Membership'][];
}> {
  const memberships = await listMyMemberships(userId);
  const leaderIds = new Set(
    memberships.filter(m => m.role === 'LEADER').map(m => m.groupId),
  );
  const get = groupCache();
  const group = await get(groupId);
  let root: S['PartGroup'] | null = leaderIds.has(group.groupId) ? group : null;
  let cursor = group;
  for (let i = 0; cursor.parentGroupId && i < MAX_DEPTH; i++) {
    const parent = await get(cursor.parentGroupId).catch(() => null);
    if (!parent) break;
    if (leaderIds.has(parent.groupId)) root = parent;
    cursor = parent;
  }
  if (!root) {
    return {
      root: group,
      rows: [
        {
          group,
          path: await ancestorNames(group, get),
          depth: 0,
          ...(await rowCounts(group.groupId)),
          childCount: 0,
          manageable: false,
          myMembership: memberships.find(m => m.groupId === group.groupId),
        },
      ],
      manageable: false,
      memberships,
    };
  }
  const rows = await loadSubtree(root, await ancestorNames(root, get), true);
  return {
    root,
    rows: rows.map(row => ({
      ...row,
      myMembership: memberships.find(m => m.groupId === row.group.groupId),
    })),
    manageable: true,
    memberships,
  };
}

/** Of `groupIds`, those the user leads directly or through an ancestor (MANAGER). */
export async function manageableGroupIds(
  userId: string,
  groupIds: string[],
): Promise<Set<string>> {
  const leaderIds = new Set(
    (await listMyMemberships(userId))
      .filter(m => m.role === 'LEADER' && m.membershipStatus === 'ACTIVE')
      .map(m => m.groupId),
  );
  const manageable = new Set<string>();
  if (leaderIds.size === 0) return manageable;
  const get = groupCache();
  await Promise.all(
    [...new Set(groupIds)].map(async groupId => {
      if (await leadsGroupOrAncestor(groupId, leaderIds, get)) {
        manageable.add(groupId);
      }
    }),
  );
  return manageable;
}

/** `groupId` or one of its ancestors is in `leaderIds`; a failed read counts as no. */
async function leadsGroupOrAncestor(
  groupId: string,
  leaderIds: Set<string>,
  get: (groupId: string) => Promise<S['PartGroup']>,
): Promise<boolean> {
  if (leaderIds.has(groupId)) return true;
  let cursorId = groupId;
  for (let i = 0; i < MAX_DEPTH; i++) {
    const parentId = (await get(cursorId).catch(() => null))?.parentGroupId;
    if (!parentId) return false;
    if (leaderIds.has(parentId)) return true;
    cursorId = parentId;
  }
  return false;
}

/** One card of the group list: an orchestra (top group) and the rows under it. */
export type GroupCard = {
  key: string;
  /** The top group when the user can open it; null when only some of its groups are mine. */
  header: GroupNode | null;
  title: string;
  /** Rows under the header, each with its nesting level below the header (1 = child). */
  rows: {node: GroupNode; level: number}[];
};

/**
 * Groups the list rows into one card per orchestra, keeping their order: a managed tree is
 * one card (its first row is the header), and groups I only belong to are gathered under
 * their top group's name.
 */
export function groupCards({managed, joined}: MyGroups): GroupCard[] {
  const cards: GroupCard[] = [];
  let current: GroupCard | null = null;
  for (const node of managed) {
    if (node.depth === 0 || !current) {
      current = {
        key: node.group.groupId,
        header: node,
        title: node.group.name,
        rows: [],
      };
      cards.push(current);
      continue;
    }
    current.rows.push({node, level: node.depth});
  }
  const byRoot = new Map<string, GroupCard>();
  for (const node of joined) {
    const rootId = node.group.rootGroupId;
    const isRoot = rootId === node.group.groupId;
    let card = byRoot.get(rootId);
    if (!card) {
      card = {
        key: rootId,
        header: null,
        title: isRoot ? node.group.name : (node.path[0] ?? node.group.name),
        rows: [],
      };
      byRoot.set(rootId, card);
      cards.push(card);
    }
    if (isRoot) card.header = node;
    else card.rows.push({node, level: 1});
  }
  return cards;
}

/**
 * For each name in `node.path`, the row of that ancestor when it is in `rows` (the managed
 * tree), else undefined: ancestors above the tree are not managed here.
 */
export function pathRowsOf(
  node: GroupNode,
  rows: GroupNode[],
): (GroupNode | undefined)[] {
  const byId = new Map(rows.map(r => [r.group.groupId, r]));
  const chain: GroupNode[] = [];
  for (
    let parent = byId.get(node.group.parentGroupId ?? '');
    parent;
    parent = byId.get(parent.group.parentGroupId ?? '')
  ) {
    chain.unshift(parent);
  }
  const above = node.path.length - chain.length;
  return node.path.map((_, i) => (i >= above ? chain[i - above] : undefined));
}
