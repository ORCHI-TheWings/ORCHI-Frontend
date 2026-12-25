import {act, renderHook} from '@testing-library/react-native';

import type {Schemas} from '@/api/client';
import {ApiError} from '@/api/errors';
import {staleSaveOf} from '@/data/editor';
import {editCount, useEditBuffer} from '@/hooks/use-edit-buffer';

const measure = (measureId: string, scorePartId = 'p1') =>
  ({
    measureId,
    scorePartId,
    versionId: 'v1',
    stableKey: measureId,
    displayNumber: measureId,
    playOrder: 1,
    isExcluded: false,
  }) as Schemas['Measure'];

const note = (elementId: string, measureId = 'm1') =>
  ({
    elementId,
    measureId,
    elementType: 'NOTE',
    recognitionStatus: 'UNCERTAIN',
    valuePayload: {pitch: 'C4'},
    beatOffset: 0,
    duration: 1,
  }) as unknown as Schemas['MusicElement'];

const sharedNote = (annotationId: string) =>
  ({
    annotationId,
    versionId: 'v1',
    authorId: 'me',
    measureId: 'm1',
    sourcePosition: {},
    annotationType: 'MEMO',
    contentPayload: {text: '여리게'},
    visibility: 'SHARED',
    detached: false,
  }) as Schemas['Annotation'];

const symbol = {
  beatOffset: 0,
  duration: 4,
  valuePayload: {symbol: 'p'},
  sourcePosition: {},
};

async function setup(annotations: Schemas['Annotation'][] = []) {
  const hook = await renderHook(() =>
    useEditBuffer({versionId: 'v1', userId: 'me', annotations}),
  );
  await act(async () =>
    hook.result.current.loadPart('p1', [measure('m1')], [note('a'), note('b')]),
  );
  return hook;
}

describe('useEditBuffer', () => {
  it('sends nothing for an edit that was undone', async () => {
    const {result} = await setup();
    await act(async () => {
      await result.current.addElement('p 추가', 'm1', symbol);
    });
    expect(result.current.edits.musicElements.create).toHaveLength(1);
    expect(result.current.hasChanges).toBe(true);

    await act(async () => result.current.undo());
    expect(result.current.hasChanges).toBe(false);
    expect(result.current.changes).toEqual([]);
  });

  it('sends nothing for a symbol added and erased again', async () => {
    const {result} = await setup();
    await act(async () => {
      await result.current.addElement('p 추가', 'm1', symbol);
    });
    const added = result.current.elements.find(e => e.elementType === 'SYMBOL');
    await act(async () => {
      await result.current.removeMany('지우기', {
        annotations: [],
        elements: added ? [added] : [],
      });
    });
    expect(editCount(result.current.edits)).toBe(0);
  });

  it('sends one update with the last values for a note corrected twice', async () => {
    const {result} = await setup();
    const before = result.current.elements[0];
    await act(async () => {
      await result.current.correctElement('고침', before, {duration: 2});
    });
    const once = result.current.elements[0];
    await act(async () => {
      await result.current.correctElement('고침', once, {duration: 0.5});
    });
    expect(result.current.edits.musicElements.update).toEqual([
      {
        elementId: 'a',
        valuePayload: {pitch: 'C4'},
        beatOffset: 0,
        duration: 0.5,
      },
    ]);
  });

  it('sends notes confirmed as they are, so the server marks them checked', async () => {
    const {result} = await setup();
    await act(async () => {
      await result.current.confirmMany('확인', result.current.elements);
    });
    expect(
      result.current.elements.every(e => e.recognitionStatus === 'CORRECTED'),
    ).toBe(true);
    expect(
      result.current.edits.musicElements.update.map(u => u.elementId),
    ).toEqual(['a', 'b']);
  });

  it('sends no measure edit after excluding and including again', async () => {
    const {result} = await setup();
    await act(async () => {
      await result.current.setExcluded('제외', 'm1', true);
    });
    expect(result.current.edits.measures).toEqual([
      {measureId: 'm1', isExcluded: true},
    ]);
    await act(async () => {
      await result.current.setExcluded('다시 포함', 'm1', false);
    });
    expect(result.current.edits.measures).toEqual([]);
  });

  it('sends new shared notes and the ids of erased ones', async () => {
    const {result} = await setup([sharedNote('n1')]);
    await act(async () => {
      await result.current.addAnnotation('메모', {
        measureId: 'm1',
        sourcePosition: {},
        annotationType: 'MEMO',
        contentPayload: {text: '숨'},
      });
      await result.current.removeMany('지우기', {
        annotations: [sharedNote('n1')],
        elements: [],
      });
    });
    expect(result.current.edits.annotations).toEqual({
      create: [
        {
          measureId: 'm1',
          sourcePosition: {},
          annotationType: 'MEMO',
          contentPayload: {text: '숨'},
        },
      ],
      delete: ['n1'],
    });
  });

  it('keeps the edits of a part when another part is opened', async () => {
    const {result} = await setup();
    await act(async () => {
      await result.current.setExcluded('제외', 'm1', true);
    });
    await act(async () => {
      result.current.loadPart('p2', [measure('m2', 'p2')], [note('c', 'm2')]);
      // Opening a part again does not load it twice.
      result.current.loadPart('p1', [measure('m1')], [note('a'), note('b')]);
    });
    expect(result.current.measures.map(m => m.measureId)).toEqual(['m1', 'm2']);
    expect(result.current.elements).toHaveLength(3);
    expect(result.current.edits.measures).toEqual([
      {measureId: 'm1', isExcluded: true},
    ]);
  });
});

describe('useEditBuffer.restore', () => {
  it('rebuilds the edits from a stored log and keeps new ids apart', async () => {
    const first = await setup([sharedNote('n1')]);
    await act(async () => {
      await first.result.current.addElement('p 추가', 'm1', symbol);
      await first.result.current.setExcluded('제외', 'm1', true);
      await first.result.current.removeMany('지우기', {
        annotations: [sharedNote('n1')],
        elements: [],
      });
    });
    await act(async () => first.result.current.undo());
    // What the device keeps, as JSON, like after the app restarts.
    const log = JSON.parse(JSON.stringify(first.result.current.log));

    const second = await setup([sharedNote('n1')]);
    await act(async () => second.result.current.restore(log));
    expect(second.result.current.edits).toEqual(first.result.current.edits);
    expect(second.result.current.canRedo).toBe(true);

    await act(async () => {
      await second.result.current.addElement('f 추가', 'm1', symbol);
    });
    const ids = second.result.current.elements.map(e => e.elementId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('staleSaveOf', () => {
  it('reads who saved first from a STALE_BASE_VERSION problem', () => {
    const error = new ApiError(409, {
      title: 'Conflict',
      status: 409,
      code: 'STALE_BASE_VERSION',
      publishedBy: 'u2',
      publishedAt: '2026-12-25T09:00:00+09:00',
    });
    expect(staleSaveOf(error)).toEqual({
      publishedBy: 'u2',
      publishedAt: '2026-12-25T09:00:00+09:00',
    });
    expect(
      staleSaveOf(
        new ApiError(409, {title: 'x', status: 409, code: 'NOT_DRAFT'}),
      ),
    ).toBeNull();
  });
});
