import {api, type Schemas} from '@/api/client';
import {isDemoSession} from '@/auth/demo';
import {listGroupMemberships, listMyMemberships} from '@/data/groups';

jest.mock('@/api/client', () => ({
  api: {
    GET: jest.fn(),
  },
}));

jest.mock('@/auth/demo', () => ({
  ...jest.requireActual('@/auth/demo'),
  isDemoSession: jest.fn(() => false),
}));

type Membership = Schemas['Membership'];
type MembershipPage = Schemas['MembershipPage'];

const mockApiGet = api.GET as jest.Mock;
const mockIsDemoSession = isDemoSession as jest.MockedFunction<
  typeof isDemoSession
>;

function makeMembership(
  index: number,
  {
    groupId = 'g1',
    rootGroupId = 'root',
    role = 'MEMBER',
    membershipStatus = 'ACTIVE',
  }: {
    groupId?: string;
    rootGroupId?: string;
    role?: Membership['role'];
    membershipStatus?: Membership['membershipStatus'];
  } = {},
): Membership {
  return {
    membershipId: `m-${index}`,
    userId: `u-${index}`,
    groupId,
    rootGroupId,
    role,
    membershipStatus,
  };
}

function makePageResponse(
  content: Membership[],
  number: number,
  size: number,
  totalElements: number,
  totalPages: number,
): {data: MembershipPage; response: Response} {
  return {
    data: {
      content,
      page: {number, size, totalElements, totalPages},
    },
    response: {ok: true, status: 200} as Response,
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  mockIsDemoSession.mockReturnValue(false);
});

describe('listGroupMemberships', () => {
  it('paginates 230 memberships over 3 pages, filters to ACTIVE in order, and makes no extra request', async () => {
    const allMemberships = Array.from({length: 230}, (_, index) =>
      makeMembership(index, {
        groupId: 'g1',
        rootGroupId: 'root',
        role: index === 0 ? 'LEADER' : 'MEMBER',
        membershipStatus: index % 7 === 3 ? 'WITHDRAWN' : 'ACTIVE',
      }),
    );
    const pages = [
      allMemberships.slice(0, 100),
      allMemberships.slice(100, 200),
      allMemberships.slice(200, 230),
    ];

    mockApiGet.mockImplementation(async (_path, options) => {
      const page = options?.params?.query?.page;
      return makePageResponse(pages[page] ?? [], page, 100, 230, 3);
    });

    const result = await listGroupMemberships('g1');
    const expectedActive = allMemberships.filter(
      m => m.membershipStatus === 'ACTIVE',
    );

    expect(result.memberships).toEqual(expectedActive);
    expect(result.total).toBe(expectedActive.length);
    expect(mockApiGet).toHaveBeenCalledTimes(3);
    expect(mockApiGet).toHaveBeenNthCalledWith(
      1,
      '/part-groups/{groupId}/memberships',
      {params: {path: {groupId: 'g1'}, query: {page: 0, size: 100}}},
    );
    expect(mockApiGet).toHaveBeenNthCalledWith(
      2,
      '/part-groups/{groupId}/memberships',
      {params: {path: {groupId: 'g1'}, query: {page: 1, size: 100}}},
    );
    expect(mockApiGet).toHaveBeenNthCalledWith(
      3,
      '/part-groups/{groupId}/memberships',
      {params: {path: {groupId: 'g1'}, query: {page: 2, size: 100}}},
    );
  });

  it('makes a single request for a single-page response', async () => {
    const active = makeMembership(0, {
      groupId: 'g1',
      membershipStatus: 'ACTIVE',
    });
    const withdrawn = makeMembership(1, {
      groupId: 'g1',
      membershipStatus: 'WITHDRAWN',
    });

    mockApiGet.mockResolvedValueOnce(
      makePageResponse([active, withdrawn], 0, 100, 2, 1),
    );

    const result = await listGroupMemberships('g1');

    expect(result).toEqual({memberships: [active], total: 1});
    expect(mockApiGet).toHaveBeenCalledTimes(1);
    expect(mockApiGet).toHaveBeenCalledWith(
      '/part-groups/{groupId}/memberships',
      {params: {path: {groupId: 'g1'}, query: {page: 0, size: 100}}},
    );
  });
});

describe('listMyMemberships', () => {
  it('paginates across two pages, filters to ACTIVE in order, and makes no extra request', async () => {
    const allMemberships = Array.from({length: 120}, (_, index) =>
      makeMembership(index, {
        groupId: `g-${index}`,
        rootGroupId: 'root',
        role: index % 5 === 0 ? 'LEADER' : 'MEMBER',
        membershipStatus: index % 4 === 1 ? 'WITHDRAWN' : 'ACTIVE',
      }),
    );
    const pages = [
      allMemberships.slice(0, 100),
      allMemberships.slice(100, 120),
    ];

    mockApiGet.mockImplementation(async (_path, options) => {
      const page = options?.params?.query?.page;
      return makePageResponse(pages[page] ?? [], page, 100, 120, 2);
    });

    const result = await listMyMemberships('u1');
    const expectedActive = allMemberships.filter(
      m => m.membershipStatus === 'ACTIVE',
    );

    expect(result).toEqual(expectedActive);
    expect(mockApiGet).toHaveBeenCalledTimes(2);
    expect(mockApiGet).toHaveBeenNthCalledWith(
      1,
      '/users/{userId}/memberships',
      {params: {path: {userId: 'u1'}, query: {page: 0, size: 100}}},
    );
    expect(mockApiGet).toHaveBeenNthCalledWith(
      2,
      '/users/{userId}/memberships',
      {params: {path: {userId: 'u1'}, query: {page: 1, size: 100}}},
    );
  });

  it('makes a single request for a single-page response', async () => {
    const active = makeMembership(0, {
      groupId: 'g1',
      membershipStatus: 'ACTIVE',
    });
    const withdrawn = makeMembership(1, {
      groupId: 'g2',
      membershipStatus: 'WITHDRAWN',
    });

    mockApiGet.mockResolvedValueOnce(
      makePageResponse([active, withdrawn], 0, 100, 2, 1),
    );

    const result = await listMyMemberships('u1');

    expect(result).toEqual([active]);
    expect(mockApiGet).toHaveBeenCalledTimes(1);
    expect(mockApiGet).toHaveBeenCalledWith('/users/{userId}/memberships', {
      params: {path: {userId: 'u1'}, query: {page: 0, size: 100}},
    });
  });
});
