/**
 * Group management actions (ORG-003). Each one is confirmed in a dialog and sent right away;
 * nothing is staged on screen.
 */
import {
  addMember,
  assignLeader,
  deleteGroup,
  groupErrorMessage,
  moveMember,
  removeMember,
} from '@/data/groups';

export type GroupAction =
  | {
      kind: 'add';
      groupId: string;
      groupName: string;
      users: {userId: string; userName: string}[];
    }
  | {
      kind: 'remove';
      groupName: string;
      membershipId: string;
      userName: string;
    }
  | {
      kind: 'move';
      membershipId: string;
      userName: string;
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
      /** The current leader, who becomes a member. */
      formerLeaderName: string | null;
      /** I am that leader, so I may lose the right to manage this group. */
      formerLeaderIsMe: boolean;
    }
  | {kind: 'deleteGroup'; groupId: string; groupName: string};

export type ConfirmText = {
  title: string;
  body: string;
  confirmLabel: string;
  destructive: boolean;
};

function names(users: {userName: string}[]): string {
  return users.length === 1
    ? `${users[0].userName}님`
    : `${users[0].userName}님 외 ${users.length - 1}명`;
}

/** What the confirmation dialog asks before the action is sent. */
export function confirmTextOf(action: GroupAction): ConfirmText {
  switch (action.kind) {
    case 'add':
      return {
        title: `${names(action.users)}을 ${action.groupName}에 추가할까요?`,
        body: `추가하면 바로 ${action.groupName}의 악보와 공지를 볼 수 있어요.`,
        confirmLabel: '추가',
        destructive: false,
      };
    case 'remove':
      return {
        title: `${action.userName}님을 ${action.groupName}에서 제외할까요?`,
        body: '제외하면 이 그룹의 악보와 공지를 더 볼 수 없어요. 연습 기록은 남아요.',
        confirmLabel: '제외',
        destructive: true,
      };
    case 'move':
      return {
        title: `${action.userName}님을 ${action.toName}(으)로 옮길까요?`,
        body: `${action.fromName}에서 빠지고 ${action.toName}의 단원이 돼요.`,
        confirmLabel: '옮기기',
        destructive: false,
      };
    case 'leader':
      return {
        title: `${action.userName}님을 ${action.groupName} 관리자로 지정할까요?`,
        body: action.formerLeaderIsMe
          ? '나는 단원이 돼요. 상위 그룹의 관리자가 아니면 이 그룹을 더 관리할 수 없어요.'
          : action.formerLeaderName
            ? `지금 관리자인 ${action.formerLeaderName}님은 단원이 돼요.`
            : '관리자는 이 그룹의 인원과 하위 그룹을 관리할 수 있어요.',
        confirmLabel: '관리자로 지정',
        destructive: false,
      };
    case 'deleteGroup':
      return {
        title: `${action.groupName}을(를) 삭제할까요?`,
        body: '삭제하면 되돌릴 수 없어요. 하위 그룹이 있거나 다른 구성원이 있으면 삭제할 수 없어요.',
        confirmLabel: '그룹 삭제',
        destructive: true,
      };
  }
}

/** The notice shown after the action went through. */
export function doneTextOf(action: GroupAction): string {
  switch (action.kind) {
    case 'add':
      return `${names(action.users)}을 ${action.groupName}에 추가했어요.`;
    case 'remove':
      return `${action.userName}님을 ${action.groupName}에서 제외했어요.`;
    case 'move':
      return `${action.userName}님을 ${action.toName}(으)로 옮겼어요.`;
    case 'leader':
      return `${action.userName}님을 ${action.groupName} 관리자로 지정했어요.`;
    case 'deleteGroup':
      return `${action.groupName}을(를) 삭제했어요.`;
  }
}

export type AddFailure = {userName: string; message: string};

/**
 * Sends the action. Adding several people is one call each: when only some fail, the rest
 * stay added and the failures are returned; when all fail, the first error is thrown.
 */
export async function runAction(action: GroupAction): Promise<AddFailure[]> {
  switch (action.kind) {
    case 'add': {
      const failures: AddFailure[] = [];
      let firstError: unknown;
      for (const user of action.users) {
        try {
          await addMember(action.groupId, user.userId);
        } catch (error) {
          firstError ??= error;
          failures.push({
            userName: user.userName,
            message: groupErrorMessage(error),
          });
        }
      }
      if (failures.length === action.users.length) throw firstError;
      return failures;
    }
    case 'remove':
      await removeMember(action.membershipId);
      return [];
    case 'move':
      await moveMember(action.membershipId, action.toGroupId);
      return [];
    case 'leader':
      await assignLeader(action.groupId, action.membershipId);
      return [];
    case 'deleteGroup':
      await deleteGroup(action.groupId);
      return [];
  }
}
