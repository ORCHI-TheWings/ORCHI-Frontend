import {groupChanges} from '@/components/editor/save-dialog';

describe('groupChanges', () => {
  it('counts repeated changes in the order they first happened', () => {
    expect(
      groupChanges([
        '펜 필기 추가',
        '3마디 제외',
        '펜 필기 추가',
        '펜 필기 추가',
      ]),
    ).toEqual(['펜 필기 추가 3건', '3마디 제외']);
  });

  it('leaves single changes as they are', () => {
    expect(groupChanges(['메모 옮기기'])).toEqual(['메모 옮기기']);
    expect(groupChanges([])).toEqual([]);
  });
});
