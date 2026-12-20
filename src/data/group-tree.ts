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
  memberCount: number;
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

/**
 * Member count shown next to a group.
 * TODO(needs confirmation: plan.md 5.1 #27): the mockup shows 11명 for 플루트 파트 with 6 and 5
 * in its subgroups, so the count may include subgroups. Direct members only for now.
 */
async function memberCount(groupId: string): Promise<number> {
  const {total} = await listGroupMemberships(groupId).catch(() => ({total: 0}));
  return total;
}

/** A group and every active descendant, depth first, as rows. */
export async function loadSubtree(
  root: S['PartGroup'],
  rootPath: string[],
  manageable: boolean,
): Promise<GroupNode[]> {
  const rows: GroupNode[] = [];
  const visit = async (
    group: S['PartGroup'],
    path: string[],
    depth: number,
  ): Promise<void> => {
    const children =
      depth < MAX_DEPTH
        ? (await listSubGroups(group.groupId).catch(() => [])).filter(
            g => g.groupStatus === 'ACTIVE',
          )
        : [];
    rows.push({
      group,
      path,
      depth,
      memberCount: await memberCount(group.groupId),
      childCount: children.length,
      manageable,
    });
    for (const child of children) {
      await visit(child, [...path, group.name], depth + 1);
    }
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
      memberCount: await memberCount(group.groupId),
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
          memberCount: await memberCount(group.groupId),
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
