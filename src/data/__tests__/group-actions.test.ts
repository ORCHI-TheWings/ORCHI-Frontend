import {ApiError} from '@/api/errors';
import {confirmTextOf, runAction} from '@/data/group-actions';
import {addMember} from '@/data/groups';

jest.mock('@/data/groups', () => ({
  addMember: jest.fn(),
  groupErrorMessage: (e: unknown) => (e instanceof Error ? e.message : '오류'),
}));

const add = addMember as jest.Mock;

const users = [
  {userId: 'u1', userName: '김도윤'},
  {userId: 'u2', userName: '이서연'},
];

describe('confirmTextOf', () => {
  it('names one person or the first and a count', () => {
    expect(
      confirmTextOf({kind: 'add', groupId: 'g', groupName: '플루트', users})
        .title,
    ).toBe('김도윤님 외 1명을 플루트에 추가할까요?');
    expect(
      confirmTextOf({
        kind: 'leader',
        groupId: 'g',
        groupName: '플루트',
        membershipId: 'm',
        userName: '이서연',
        formerLeaderName: '김도윤',
        formerLeaderIsMe: false,
      }).body,
    ).toBe('지금 관리자인 김도윤님은 단원이 돼요.');
  });
});

describe('runAction add', () => {
  beforeEach(() => add.mockReset());

  it('keeps the people who were added and returns the ones who were not', async () => {
    add.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('이미 소속'));
    await expect(
      runAction({kind: 'add', groupId: 'g', groupName: '플루트', users}),
    ).resolves.toEqual([{userName: '이서연', message: '이미 소속'}]);
    expect(add).toHaveBeenCalledTimes(2);
  });

  it('throws when nobody could be added, so the dialog shows why', async () => {
    const error = new ApiError(409, {title: 'x'});
    add.mockRejectedValue(error);
    await expect(
      runAction({kind: 'add', groupId: 'g', groupName: '플루트', users}),
    ).rejects.toBe(error);
  });
});
