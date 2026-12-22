import {isOwnSoloGroup} from '@/data/editor';
import {getGroup, listGroupMemberships} from '@/data/groups';

jest.mock('@/data/groups', () => ({
  getGroup: jest.fn(),
  listGroupMemberships: jest.fn(),
}));
jest.mock('@/data/group-tree', () => ({
  manageableGroupIds: jest.fn(),
  treeMemberCount: jest.fn(),
}));

const group = getGroup as jest.Mock;
const members = listGroupMemberships as jest.Mock;

const onlyMember = (userId: string) =>
  members.mockResolvedValue({memberships: [{userId}], total: 1});

describe('isOwnSoloGroup', () => {
  beforeEach(() => jest.resetAllMocks());

  it('is solo for my own top-level group with only me', async () => {
    group.mockResolvedValue({groupId: 'g', parentGroupId: null});
    onlyMember('me');
    expect(await isOwnSoloGroup('g', 'me', 1)).toBe(true);
  });

  it('is not solo for a one-member subgroup', async () => {
    group.mockResolvedValue({groupId: 'g', parentGroupId: 'root'});
    onlyMember('me');
    expect(await isOwnSoloGroup('g', 'me', 1)).toBe(false);
  });

  it('is not solo when the only member is someone else', async () => {
    group.mockResolvedValue({groupId: 'g', parentGroupId: null});
    onlyMember('other');
    expect(await isOwnSoloGroup('g', 'me', 1)).toBe(false);
  });

  it('is not solo with more members or when the group cannot be read', async () => {
    expect(await isOwnSoloGroup('g', 'me', 3)).toBe(false);
    group.mockRejectedValue(new Error('404'));
    expect(await isOwnSoloGroup('g', 'me', 1)).toBe(false);
  });
});
