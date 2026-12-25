import {listPlayedSessions} from '@/data/practice';
import {loadPracticeList} from '@/data/practice-list';
import {getVersion, loadPartNotation} from '@/data/scores';

jest.mock('@/data/practice', () => ({listPlayedSessions: jest.fn()}));
jest.mock('@/data/scores', () => ({
  getVersion: jest.fn(),
  getScore: jest.fn((scoreId: string) =>
    Promise.resolve({scoreId, title: scoreId}),
  ),
  getActiveVersion: jest.fn(() => Promise.resolve(null)),
  getScorePart: jest.fn(() => Promise.resolve({partName: '플루트'})),
  loadPartNotation: jest.fn(() => Promise.resolve({measures: []})),
  practiceBlockedReason: jest.fn(() => null),
}));

const session = (i: number) => ({
  sessionId: `s${i}`,
  versionId: `v${i}`,
  scorePartId: 'p',
  rangeSnapshot: {},
  accompanimentSnapshot: {},
  bpm: 80,
  startedAt: `2026-12-${String(10 + i).padStart(2, '0')}T00:00:00Z`,
});

beforeEach(() => {
  jest.clearAllMocks();
  (listPlayedSessions as jest.Mock).mockResolvedValue(
    [1, 2, 3, 4, 5, 6, 7].map(session),
  );
  (getVersion as jest.Mock).mockImplementation((versionId: string) =>
    versionId === 'v6'
      ? Promise.reject(new Error('404'))
      : Promise.resolve({versionId, scoreId: `score-${versionId}`}),
  );
});

describe('loadPracticeList', () => {
  it('reads only the newest settings up to the limit', async () => {
    const items = await loadPracticeList('me', 3);
    expect(items.map(i => i.session.sessionId)).toEqual(['s7', 's5']);
    expect(getVersion).toHaveBeenCalledTimes(3);
  });

  it('fails only when no setting can be read', async () => {
    (getVersion as jest.Mock).mockRejectedValue(new Error('down'));
    await expect(loadPracticeList('me', 5)).rejects.toThrow('down');
  });

  it('shows the saved measure numbers without loading the notation', async () => {
    (listPlayedSessions as jest.Mock).mockResolvedValue([
      {
        ...session(1),
        rangeSnapshot: {
          mode: 'MEASURES',
          startMeasureId: 'a',
          endMeasureId: 'b',
          startDisplayNumber: '9',
          endDisplayNumber: '48',
        },
      },
    ]);
    const [item] = await loadPracticeList('me', 3);
    expect(item.rangeLabel).toBe('9–48마디');
    expect(item.setupParams).toMatchObject({start: '9', end: '48'});
    expect(loadPartNotation).not.toHaveBeenCalled();
  });

  it('loads the notation for sessions without saved numbers', async () => {
    (listPlayedSessions as jest.Mock).mockResolvedValue([
      {
        ...session(1),
        rangeSnapshot: {
          mode: 'MEASURES',
          startMeasureId: 'a',
          endMeasureId: 'b',
        },
      },
    ]);
    (loadPartNotation as jest.Mock).mockResolvedValueOnce({
      measures: [
        {measureId: 'a', displayNumber: '1'},
        {measureId: 'b', displayNumber: '8'},
      ],
    });
    const [item] = await loadPracticeList('me', 3);
    expect(item.rangeLabel).toBe('1–8마디');
    expect(loadPartNotation).toHaveBeenCalledTimes(1);
  });
});
