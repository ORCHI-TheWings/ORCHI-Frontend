import {render, screen} from '@testing-library/react-native';

import {PublishDialog} from '@/components/editor/publish-dialog';

jest.mock('@/data/editor', () => ({
  createAnnouncement: jest.fn(),
  publishVersion: jest.fn(),
  updateChangeSummary: jest.fn(),
}));
jest.mock('@/data/scores', () => ({
  getVersion: jest.fn(() => Promise.resolve({readiness: 'READY'})),
  VERSION_NOT_READY_MESSAGE: '',
}));

const open = async (memberCount: number | null, solo = false) =>
  await render(
    <PublishDialog
      visible
      onClose={() => {}}
      versionId="v"
      groupId="g"
      groupName="플루트 1st"
      memberCount={memberCount}
      solo={solo}
      changes={['3마디 p 추가']}
      onPublished={() => {}}
    />,
  );

describe('PublishDialog', () => {
  it('shows a group publish with its target and announcement', async () => {
    await open(6);
    expect(await screen.findByText('변경사항 배포')).toBeTruthy();
    expect(screen.getByText('플루트 1st (6명)')).toBeTruthy();
    expect(screen.getByText('배포하기')).toBeTruthy();
  });

  it('shows "적용" with no target or announcement when I am the only member', async () => {
    await open(1, true);
    expect(await screen.findByText('편집한 내용 적용')).toBeTruthy();
    expect(
      screen.getByText('편집한 내용을 내 악보에 적용할까요?'),
    ).toBeTruthy();
    expect(screen.getByText('적용하기')).toBeTruthy();
    expect(screen.queryByText('배포 대상')).toBeNull();
    expect(
      screen.queryByText('연습 중인 단원에게는 연습 종료 후 적용됩니다'),
    ).toBeNull();
  });

  it('announces to a one-member subgroup published from above', async () => {
    await open(1, false);
    expect(await screen.findByText('변경사항 배포')).toBeTruthy();
    expect(screen.getByText('플루트 1st (1명)')).toBeTruthy();
    expect(screen.getByText('배포하기')).toBeTruthy();
  });
});
