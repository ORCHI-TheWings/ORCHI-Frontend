import {act, renderHook} from '@testing-library/react-native';

import type {Schemas} from '@/api/client';
import {correctMusicElement} from '@/data/editor';
import {useDraftEditor} from '@/hooks/use-draft-editor';

jest.mock('@/data/editor', () => ({
  correctMusicElement: jest.fn(),
  createAnnotation: jest.fn(),
  createSymbolElement: jest.fn(),
  deleteAnnotation: jest.fn(),
  deleteMusicElement: jest.fn(),
  excludeMeasure: jest.fn(),
  includeMeasure: jest.fn(),
}));

const note = (elementId: string) =>
  ({
    elementId,
    measureId: 'm1',
    elementType: 'NOTE',
    recognitionStatus: 'UNCERTAIN',
    valuePayload: {pitch: 'C4'},
    duration: 1,
  }) as unknown as Schemas['MusicElement'];

describe('useDraftEditor.confirmMany', () => {
  it('keeps the notes confirmed before a failure and reports the failure', async () => {
    const notes = [note('a'), note('b'), note('c')];
    jest
      .mocked(correctMusicElement)
      .mockImplementationOnce(async () => ({
        ...notes[0],
        recognitionStatus: 'CORRECTED',
      }))
      .mockRejectedValueOnce(new Error('network'));

    const {result} = await renderHook(() =>
      useDraftEditor({
        versionId: 'v1',
        measures: [],
        elements: notes,
        annotations: [],
      }),
    );

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.confirmMany('3개 확인', notes);
    });

    expect(ok).toBe(false);
    expect(result.current.error).toBeTruthy();
    // The one that reached the server is listed and can be undone.
    expect(result.current.changes).toHaveLength(1);
    expect(
      result.current.elements.find(e => e.elementId === 'a')?.recognitionStatus,
    ).toBe('CORRECTED');
    expect(
      result.current.elements.find(e => e.elementId === 'b')?.recognitionStatus,
    ).toBe('UNCERTAIN');
  });
});
