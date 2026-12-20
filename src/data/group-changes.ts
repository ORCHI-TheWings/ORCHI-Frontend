/**
 * Group management changes are staged on screen and sent together on 저장. Each change is
 * one API call; failures are reported per change and stay staged so they can be retried.
 */
import {
  addMember,
  assignLeader,
  createSubGroup,
  deleteGroup,
  groupErrorMessage,
  moveMember,
  removeMember,
  renameGroup,
} from '@/data/groups';

type Base = {id: string};

export type GroupChange = Base &
  (
    | {kind: 'rename'; groupId: string; before: string; name: string}
    | {
        kind: 'createSub';
        parentId: string;
        parentName: string;
        name: string;
        leaderUserId: string;
        leaderName: string;
      }
    | {kind: 'deleteGroup'; groupId: string; groupName: string}
    | {
        kind: 'add';
        groupId: string;
        groupName: string;
        userId: string;
        userName: string;
      }
    | {
        kind: 'remove';
        groupId: string;
        groupName: string;
        membershipId: string;
        userName: string;
      }
    | {
        kind: 'move';
        membershipId: string;
        userName: string;
        fromGroupId: string;
        fromName: string;
        toGroupId: string;
        toName: string;
      }
    | {
        kind: 'leader';
        groupId: string;
        groupName: string;
        membershipId: string;
        userName: string;
      }
  );

export type GroupChangeInput = GroupChange extends infer C
  ? C extends GroupChange
    ? Omit<C, 'id'>
    : never
  : never;

export function describeChange(change: GroupChange): string {
  switch (change.kind) {
    case 'rename':
      return `이름 바꾸기 · ${change.before} → ${change.name}`;
    case 'createSub':
      return `하위 그룹 만들기 · ${change.parentName} 아래 ${change.name} (관리자 ${change.leaderName})`;
    case 'deleteGroup':
      return `그룹 삭제 · ${change.groupName}`;
    case 'add':
      return `추가 · ${change.userName} → ${change.groupName}`;
    case 'remove':
      return `제외 · ${change.userName} (${change.groupName})`;
    case 'move':
      return `옮기기 · ${change.userName}: ${change.fromName} → ${change.toName}`;
    case 'leader':
      return `관리자 지정 · ${change.groupName}: ${change.userName}`;
  }
}

/** The membership a change is about, so one member has at most one pending change. */
function membershipOf(change: GroupChangeInput): string | null {
  return change.kind === 'remove' ||
    change.kind === 'move' ||
    change.kind === 'leader'
    ? change.membershipId
    : null;
}

let nextId = 0;

/**
 * Adds a change to the staged list. The same change again undoes it; a newer change to the
 * same group name, leader or member replaces the older one.
 */
export function stageChange(
  changes: GroupChange[],
  input: GroupChangeInput,
): GroupChange[] {
  const same = (c: GroupChange): boolean => {
    switch (input.kind) {
      case 'rename':
        return c.kind === 'rename' && c.groupId === input.groupId;
      case 'deleteGroup':
        return c.kind === 'deleteGroup' && c.groupId === input.groupId;
      case 'add':
        return (
          c.kind === 'add' &&
          c.groupId === input.groupId &&
          c.userId === input.userId
        );
      case 'leader':
        return c.kind === 'leader' && c.groupId === input.groupId;
      case 'createSub':
        return false;
      default: {
        const membershipId = membershipOf(input);
        return membershipId !== null && membershipOf(c) === membershipId;
      }
    }
  };
  const existing = changes.find(same);
  const rest = changes.filter(c => {
    if (same(c)) return false;
    // A member gets one pending change: removing replaces a move, and so on.
    const membershipId = membershipOf(input);
    return !(membershipId && membershipOf(c) === membershipId);
  });

  const isToggle =
    existing &&
    (input.kind === 'deleteGroup' ||
      input.kind === 'add' ||
      (input.kind === 'remove' && existing.kind === 'remove') ||
      (input.kind === 'leader' &&
        existing.kind === 'leader' &&
        existing.membershipId === input.membershipId));
  if (isToggle) return rest;
  if (input.kind === 'rename' && input.name === input.before) return rest;
  if (input.kind === 'move' && input.toGroupId === input.fromGroupId) {
    return rest;
  }
  nextId += 1;
  return [...rest, {...input, id: `change-${nextId}`} as GroupChange];
}

const ORDER: Record<GroupChange['kind'], number> = {
  rename: 0,
  createSub: 1,
  add: 2,
  move: 3,
  leader: 4,
  remove: 5,
  deleteGroup: 6,
};

function run(change: GroupChange): Promise<unknown> {
  switch (change.kind) {
    case 'rename':
      return renameGroup(change.groupId, change.name);
    case 'createSub':
      return createSubGroup(change.parentId, change.name, change.leaderUserId);
    case 'deleteGroup':
      return deleteGroup(change.groupId);
    case 'add':
      return addMember(change.groupId, change.userId);
    case 'remove':
      return removeMember(change.membershipId);
    case 'move':
      return moveMember(change.membershipId, change.toGroupId);
    case 'leader':
      return assignLeader(change.groupId, change.membershipId);
  }
}

export type ChangeFailure = {change: GroupChange; message: string};

/**
 * Sends the changes one by one: names and new groups first, then members, then deletes
 * (deepest group first, so a parent is deleted after its subgroups). Continues past failures.
 */
export async function applyChanges(
  changes: GroupChange[],
  depthOf: (groupId: string) => number,
): Promise<{saved: number; failures: ChangeFailure[]}> {
  const ordered = [...changes].sort((a, b) => {
    if (a.kind === 'deleteGroup' && b.kind === 'deleteGroup') {
      return depthOf(b.groupId) - depthOf(a.groupId);
    }
    return ORDER[a.kind] - ORDER[b.kind];
  });
  const failures: ChangeFailure[] = [];
  let saved = 0;
  for (const change of ordered) {
    try {
      await run(change);
      saved += 1;
    } catch (error) {
      failures.push({change, message: groupErrorMessage(error)});
    }
  }
  return {saved, failures};
}
