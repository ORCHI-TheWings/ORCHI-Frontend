import {stageChange, type GroupChange} from '@/data/group-changes';

jest.mock('@/data/groups', () => ({}));

const remove = {
  kind: 'remove',
  groupId: 'g1',
  groupName: '플루트 1st',
  membershipId: 'm1',
  userName: '김도윤',
} as const;
const move = {
  kind: 'move',
  membershipId: 'm1',
  userName: '김도윤',
  fromGroupId: 'g1',
  fromName: '플루트 1st',
  toGroupId: 'g2',
  toName: '플루트 2nd',
} as const;

describe('stageChange', () => {
  it('toggles the same removal off', () => {
    const once = stageChange([], remove);
    expect(once).toHaveLength(1);
    expect(stageChange(once, remove)).toHaveLength(0);
  });

  it('keeps one pending change per member', () => {
    const staged = stageChange(stageChange([], remove), move);
    expect(staged.map(c => c.kind)).toEqual(['move']);
  });

  it('replaces a rename and drops it when the name is unchanged', () => {
    const rename = (name: string) =>
      ({kind: 'rename', groupId: 'g1', before: '플루트', name}) as const;
    let staged: GroupChange[] = stageChange([], rename('목관'));
    staged = stageChange(staged, rename('목관 파트'));
    expect(staged).toHaveLength(1);
    expect(staged[0]).toMatchObject({name: '목관 파트'});
    expect(stageChange(staged, rename('플루트'))).toHaveLength(0);
  });

  it('ignores a move back to the same group', () => {
    expect(stageChange([], {...move, toGroupId: 'g1'})).toHaveLength(0);
  });
});
