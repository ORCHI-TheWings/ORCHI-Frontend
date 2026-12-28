import AsyncStorage from '@react-native-async-storage/async-storage';
import {renderHook, waitFor} from '@testing-library/react-native';

import {writeEditDraft, type EditDraft} from '@/data/edit-draft';
import {useEditDraft} from '@/hooks/use-edit-draft';

jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories cannot use import
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const history: EditDraft['history'] = [
  {kind: 'setExcluded', label: '1마디 제외', measureId: 'm1', excluded: true},
];
const open = (versionStatus: string) =>
  renderHook(() =>
    useEditDraft({
      userId: 'u1',
      scoreId: 's1',
      versionId: 'v1',
      versionStatus,
      log: {history: [], redo: []},
    }),
  );

describe('useEditDraft', () => {
  beforeEach(() => AsyncStorage.clear());

  it('offers edits made on the same version in the same state', async () => {
    await writeEditDraft('u1', 's1', {
      versionId: 'v1',
      versionStatus: 'DRAFT',
      savedAt: '2026-12-28T10:00:00+09:00',
      history,
      redo: [],
    });
    const {result} = await open('DRAFT');
    await waitFor(() => expect(result.current.checking).toBe(false));
    expect(result.current.offer?.history).toEqual(history);
    expect(result.current.outdated).toBeNull();
  });

  it('only drops edits on a first version saved since (same id, now ACTIVE)', async () => {
    await writeEditDraft('u1', 's1', {
      versionId: 'v1',
      versionStatus: 'DRAFT',
      savedAt: '2026-12-28T10:00:00+09:00',
      history,
      redo: [],
    });
    const {result} = await open('ACTIVE');
    await waitFor(() => expect(result.current.checking).toBe(false));
    expect(result.current.offer).toBeNull();
    expect(result.current.outdated?.history).toEqual(history);
  });
});
