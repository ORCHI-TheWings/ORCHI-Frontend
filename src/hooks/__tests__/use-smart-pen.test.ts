import {act, renderHook} from '@testing-library/react-native';

import type {EditBuffer} from '@/hooks/use-edit-buffer';
import {useSmartPen} from '@/hooks/use-smart-pen';
import type {Measure} from '@/score/notation';
import {interpretInk, type PenReading} from '@/score/pen/interpret';

jest.mock('@/score/pen/interpret', () => ({interpretInk: jest.fn()}));

const reads = (reading: PenReading) =>
  jest.mocked(interpretInk).mockReturnValue(reading);

const measure: Measure = {
  measureId: 'm5',
  versionId: 'v1',
  scorePartId: 'part1',
  stableKey: 'k5',
  displayNumber: '5',
  playOrder: 5,
  isExcluded: false,
  sourcePosition: null,
};

const STROKES: [number, number][][] = [
  [
    [0.1, 0.1],
    [0.2, 0.1],
  ],
  [
    [0.1, 0.12],
    [0.2, 0.12],
  ],
];

async function setup(saves = true) {
  const editor = {
    addElement: jest.fn(async () => saves),
    setExcluded: jest.fn(async () => saves),
    removeMany: jest.fn(async () => saves),
    addAnnotations: jest.fn(async () => saves),
    elements: [],
  };
  const onHandwritingSaved = jest.fn();
  const hook = await renderHook(() =>
    useSmartPen({
      editor: editor as unknown as EditBuffer,
      sheetOf: () => ({at: {fileOrder: 0, page: 0}, width: 600, rows: []}),
      symbols: {},
      scorePartId: 'p1',
      onHandwritingSaved,
    }),
  );
  return {editor, onHandwritingSaved, hook};
}

describe('useSmartPen', () => {
  it('shows a symbol reading and saves nothing until it is accepted', async () => {
    reads({kind: 'symbol', measure, symbol: 'mf', beatOffset: 2, duration: 0});
    const {editor, hook} = await setup();
    await act(async () => hook.result.current.onInk(0, STROKES));

    expect(hook.result.current.proposal).toMatchObject({
      question: '5마디 3박에 mf로 읽었어요.',
      accept: '기호로 넣기',
    });
    expect(hook.result.current.heldStrokes(0)).toEqual(STROKES);
    expect(hook.result.current.waiting).toBe(true);
    expect(editor.addElement).not.toHaveBeenCalled();

    await act(async () => hook.result.current.accept());
    expect(editor.addElement).toHaveBeenCalledWith('5마디 mf 추가', 'm5', {
      beatOffset: 2,
      duration: 0,
      valuePayload: {symbol: 'mf'},
      sourcePosition: {},
    });
    expect(hook.result.current.proposal).toBeNull();
    expect(hook.result.current.heldStrokes(0)).toEqual([]);
  });

  it('brings back an excluded measure crossed out again', async () => {
    reads({kind: 'include', measure});
    const {editor, hook} = await setup();
    await act(async () => hook.result.current.onInk(0, STROKES));
    expect(hook.result.current.proposal?.accept).toBe('다시 포함');
    await act(async () => hook.result.current.accept());

    expect(editor.setExcluded).toHaveBeenCalledWith(
      '5마디 제외 취소',
      'm5',
      false,
    );
    expect(hook.result.current.proposal).toBeNull();
  });

  it('keeps the proposal and the strokes when accepting fails', async () => {
    reads({kind: 'exclude', measure});
    const {editor, hook} = await setup(false);
    await act(async () => hook.result.current.onInk(0, STROKES));
    await act(async () => hook.result.current.accept());

    expect(editor.setExcluded).toHaveBeenCalledWith('5마디 제외', 'm5', true);
    expect(hook.result.current.proposal).not.toBeNull();
    expect(hook.result.current.heldStrokes(0)).toEqual(STROKES);
  });

  it('saves the strokes as handwriting instead when the user says so', async () => {
    reads({
      kind: 'symbol',
      measure,
      symbol: 'crescendo',
      beatOffset: 1,
      duration: 2,
    });
    const {editor, onHandwritingSaved, hook} = await setup();
    await act(async () => hook.result.current.onInk(0, STROKES));
    expect(hook.result.current.proposal?.question).toBe(
      '5마디 2박부터 4박까지 크레센도로 읽었어요.',
    );
    await act(async () => hook.result.current.keepAsHandwriting());

    expect(editor.addElement).not.toHaveBeenCalled();
    expect(editor.addAnnotations).toHaveBeenCalledTimes(1);
    const [, bodies] = editor.addAnnotations.mock.calls[0] as unknown as [
      string,
      {annotationType: string; sourcePosition: {points: unknown}}[],
    ];
    expect(bodies.map(b => b.annotationType)).toEqual(['STROKE', 'STROKE']);
    expect(bodies.map(b => b.sourcePosition.points)).toEqual(STROKES);
    expect(onHandwritingSaved).toHaveBeenCalledTimes(1);
    expect(hook.result.current.waiting).toBe(false);
  });

  it('throws the strokes away on discard', async () => {
    reads({kind: 'erase', elements: []});
    const {editor, hook} = await setup();
    await act(async () => hook.result.current.onInk(0, STROKES));
    await act(async () => hook.result.current.discard());

    expect(hook.result.current.proposal).toBeNull();
    expect(hook.result.current.heldStrokes(0)).toEqual([]);
    expect(editor.removeMany).not.toHaveBeenCalled();
    expect(editor.addAnnotations).not.toHaveBeenCalled();
  });

  it('saves unread strokes as handwriting at once', async () => {
    reads({kind: 'ink', reason: 'unread'});
    const {editor, onHandwritingSaved, hook} = await setup();
    await act(async () => hook.result.current.onInk(0, STROKES));

    expect(hook.result.current.proposal).toBeNull();
    expect(editor.addAnnotations).toHaveBeenCalledTimes(1);
    expect(onHandwritingSaved).toHaveBeenCalledTimes(1);
    expect(hook.result.current.notice).toBe(
      '기호로 읽지 못해 필기로 남겼어요.',
    );
    expect(hook.result.current.waiting).toBe(false);
  });

  it('holds unread strokes when the save does not go through, for a retry', async () => {
    reads({kind: 'ink', reason: 'unread'});
    const {editor, onHandwritingSaved, hook} = await setup(false);
    await act(async () => hook.result.current.onInk(0, STROKES));

    expect(hook.result.current.canRetrySave).toBe(true);
    expect(hook.result.current.heldStrokes(0)).toEqual(STROKES);
    expect(hook.result.current.waiting).toBe(true);
    expect(onHandwritingSaved).not.toHaveBeenCalled();

    editor.addAnnotations.mockResolvedValue(true);
    await act(async () => hook.result.current.retrySave());
    expect(editor.addAnnotations).toHaveBeenCalledTimes(2);
    expect(hook.result.current.canRetrySave).toBe(false);
    expect(hook.result.current.heldStrokes(0)).toEqual([]);
    expect(onHandwritingSaved).toHaveBeenCalledTimes(1);
  });
});
