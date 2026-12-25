import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  clearEditDraft,
  readEditDraft,
  writeEditDraft,
  type EditDraft,
} from '@/data/edit-draft';

jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories cannot use import
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const draft: EditDraft = {
  versionId: 'v1',
  savedAt: '2026-12-26T10:00:00+09:00',
  history: [
    {kind: 'setExcluded', label: '1마디 제외', measureId: 'm1', excluded: true},
  ],
  redo: [],
};

describe('edit draft storage', () => {
  beforeEach(() => AsyncStorage.clear());

  it('keeps the edits per user and score', async () => {
    await writeEditDraft('u1', 's1', draft);
    expect(await readEditDraft('u1', 's1')).toEqual(draft);
    expect(await readEditDraft('u2', 's1')).toBeNull();
    expect(await readEditDraft('u1', 's2')).toBeNull();

    await clearEditDraft('u1', 's1');
    expect(await readEditDraft('u1', 's1')).toBeNull();
  });

  it('ignores a stored value it cannot read', async () => {
    await AsyncStorage.setItem('orchi.editDraft.v1.u1.s1', '{"versionId": 3');
    expect(await readEditDraft('u1', 's1')).toBeNull();
    await AsyncStorage.setItem(
      'orchi.editDraft.v1.u1.s1',
      '{"versionId":"v1"}',
    );
    expect(await readEditDraft('u1', 's1')).toBeNull();
  });
});
