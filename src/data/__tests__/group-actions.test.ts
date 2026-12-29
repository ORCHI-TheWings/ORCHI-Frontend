import {bringIntoGroup, confirmTextOf} from '@/data/group-actions';
import {addMember, moveMember} from '@/data/groups';

jest.mock('@/data/groups', () => ({
  addMember: jest.fn(),
  moveMember: jest.fn(),
  groupErrorMessage: (e: unknown) => (e instanceof Error ? e.message : '오류'),
}));

const add = addMember as jest.Mock;
const move = moveMember as jest.Mock;

describe('confirmTextOf', () => {
  it('says what happens to the former leader', () => {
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

describe('bringIntoGroup', () => {
  beforeEach(() => {
    add.mockReset();
    move.mockReset();
  });

  const picks = [
    {kind: 'move' as const, userId: 'u1', name: '강민호', membershipId: 'm1'},
    {
      kind: 'add' as const,
      userId: 'u2',
      name: '김서연',
      email: 'kim@example.com',
    },
    {kind: 'move' as const, userId: 'u3', name: '오유나', membershipId: 'm3'},
  ];

  it('moves people of the tree and adds people from outside it', async () => {
    move.mockResolvedValue({});
    add.mockResolvedValue({});
    await expect(bringIntoGroup('g1', picks)).resolves.toEqual({
      sent: 3,
      failed: [],
    });
    expect(move).toHaveBeenCalledWith('m1', 'g1');
    expect(move).toHaveBeenCalledWith('m3', 'g1');
    expect(add).toHaveBeenCalledWith('g1', 'u2');
  });

  it('goes on past a failure and returns who did not make it', async () => {
    move
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('관리자는 옮길 수 없어요'));
    add.mockResolvedValue({});
    const result = await bringIntoGroup('g1', picks);
    expect(result.sent).toBe(2);
    expect(result.failed).toEqual([
      {pick: picks[2], message: '관리자는 옮길 수 없어요'},
    ]);
  });
});
