import {act, renderHook, waitFor} from '@testing-library/react-native';

import type {Schemas} from '@/api/client';
import {
  createAnnotation,
  deleteAnnotation,
  updateAnnotation,
} from '@/data/editor';
import {usePrivateNotes} from '@/hooks/use-private-notes';

jest.mock('@/data/editor', () => ({
  createAnnotation: jest.fn(),
  deleteAnnotation: jest.fn(),
  updateAnnotation: jest.fn(),
}));

const create = createAnnotation as jest.MockedFunction<typeof createAnnotation>;
const remove = deleteAnnotation as jest.MockedFunction<typeof deleteAnnotation>;
const update = updateAnnotation as jest.MockedFunction<typeof updateAnnotation>;

const body = {
  measureId: 'm1',
  sourcePosition: {},
  annotationType: 'MEMO' as const,
  contentPayload: {text: '숨'},
};

const saved = (annotationId: string) =>
  ({
    ...body,
    annotationId,
    versionId: 'v1',
    authorId: 'me',
    visibility: 'PRIVATE',
    detached: false,
  }) as Schemas['Annotation'];

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {promise, resolve, reject};
}

const setup = () =>
  renderHook(() =>
    usePrivateNotes({versionId: 'v1', userId: 'me', initial: []}),
  );

beforeEach(() => {
  create.mockReset();
  remove.mockReset();
  update.mockReset();
});

it('shows a note at once and swaps in the saved one', async () => {
  const request = deferred<Schemas['Annotation']>();
  create.mockReturnValue(request.promise);
  const {result} = await setup();

  await act(async () => result.current.add(body));
  expect(result.current.notes).toHaveLength(1);
  expect(result.current.status).toBe('saving');
  expect(create).toHaveBeenCalledWith('v1', {...body, visibility: 'PRIVATE'});

  await act(async () => request.resolve(saved('a1')));
  expect(result.current.notes.map(n => n.annotationId)).toEqual(['a1']);
  expect(result.current.status).toBe('saved');
});

it('keeps a note whose save failed and saves it again on retry', async () => {
  create.mockRejectedValueOnce(new Error('offline'));
  const {result} = await setup();

  await act(async () => result.current.add(body));
  await waitFor(() => expect(result.current.status).toBe('failed'));
  expect(result.current.notes).toHaveLength(1);

  create.mockResolvedValueOnce(saved('a2'));
  await act(async () => result.current.retry());
  await waitFor(() => expect(result.current.status).toBe('saved'));
  expect(result.current.notes.map(n => n.annotationId)).toEqual(['a2']);
});

it('deletes on the server a note erased while it was being saved', async () => {
  const request = deferred<Schemas['Annotation']>();
  create.mockReturnValue(request.promise);
  remove.mockResolvedValue(undefined);
  const {result} = await setup();

  await act(async () => result.current.add(body));
  await act(async () => result.current.remove(result.current.notes[0]));
  expect(result.current.notes).toEqual([]);

  await act(async () => request.resolve(saved('a3')));
  expect(remove).toHaveBeenCalledWith('a3');
  expect(result.current.notes).toEqual([]);
  expect(result.current.status).toBe('saved');
});

it('brings an erased note back when the delete fails', async () => {
  remove.mockRejectedValueOnce(new Error('offline'));
  const note = saved('a4');
  const {result} = await renderHook(() =>
    usePrivateNotes({versionId: 'v1', userId: 'me', initial: [note]}),
  );

  await act(async () => result.current.remove(note));
  await waitFor(() => expect(result.current.status).toBe('failed'));
  expect(result.current.notes).toEqual([note]);
});

it('undo deletes a saved note on the server and redo writes it again', async () => {
  create.mockResolvedValueOnce(saved('a1')).mockResolvedValueOnce(saved('a2'));
  remove.mockResolvedValue(undefined as never);
  const {result} = await setup();

  await act(async () => result.current.add(body));
  await waitFor(() => expect(result.current.notes[0].annotationId).toBe('a1'));
  expect(result.current.canUndo).toBe(true);

  await act(async () => result.current.undo());
  expect(result.current.notes).toHaveLength(0);
  expect(remove).toHaveBeenCalledWith('a1');
  expect(result.current.canRedo).toBe(true);

  await act(async () => result.current.redo());
  await waitFor(() => expect(result.current.notes[0]?.annotationId).toBe('a2'));
  expect(create).toHaveBeenCalledTimes(2);

  // Undo again follows the new id.
  await act(async () => result.current.undo());
  expect(remove).toHaveBeenLastCalledWith('a2');
});

it('undoing an erase writes the erased notes back in one step', async () => {
  create.mockResolvedValue(saved('b9'));
  remove.mockResolvedValue(undefined as never);
  const {result} = await renderHook(() =>
    usePrivateNotes({
      versionId: 'v1',
      userId: 'me',
      initial: [saved('x1'), saved('x2')],
    }),
  );

  await act(async () => result.current.removeMany(result.current.notes));
  expect(result.current.notes).toHaveLength(0);
  await act(async () => result.current.undo());
  expect(result.current.notes).toHaveLength(2);
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
});

it('undoing an erase and then the drawing takes the note away again', async () => {
  create.mockResolvedValueOnce(saved('a1')).mockResolvedValueOnce(saved('a2'));
  remove.mockResolvedValue(undefined);
  const {result} = await setup();

  await act(async () => result.current.add(body));
  await waitFor(() => expect(result.current.notes[0]?.annotationId).toBe('a1'));
  await act(async () => result.current.remove(result.current.notes[0]));
  // Undo the erase: written again, under a new id.
  await act(async () => result.current.undo());
  await waitFor(() => expect(result.current.notes[0]?.annotationId).toBe('a2'));
  // Undo the drawing: the note written again goes too.
  await act(async () => result.current.undo());
  expect(result.current.notes).toHaveLength(0);
  expect(remove).toHaveBeenLastCalledWith('a2');
});

const moved = {...body, measureId: 'm2', sourcePosition: {page: 0, x: 0.5}};

it('moves a saved note with one request, and undo moves it back', async () => {
  create.mockResolvedValue(saved('a1'));
  update.mockImplementation((id, change) =>
    Promise.resolve({...saved(id), ...change} as Schemas['Annotation']),
  );
  const {result} = await setup();
  await act(async () => result.current.add(body));
  await waitFor(() => expect(result.current.notes[0]?.annotationId).toBe('a1'));

  let id: {current: string} | undefined;
  await act(async () => {
    id = result.current.replace(result.current.notes[0], moved);
  });
  expect(id?.current).toBe('a1');
  expect(update).toHaveBeenLastCalledWith('a1', {
    measureId: 'm2',
    sourcePosition: moved.sourcePosition,
  });
  expect(remove).not.toHaveBeenCalled();
  expect(create).toHaveBeenCalledTimes(1);
  expect(result.current.notes[0].measureId).toBe('m2');

  await act(async () => result.current.undo());
  expect(update).toHaveBeenLastCalledWith('a1', {
    measureId: 'm1',
    sourcePosition: {},
  });
  expect(result.current.notes[0].measureId).toBe('m1');
});

it('shows a note where it was when the move fails, and moves it on retry', async () => {
  create.mockResolvedValue(saved('a1'));
  update.mockRejectedValueOnce(new Error('offline'));
  const {result} = await setup();
  await act(async () => result.current.add(body));
  await waitFor(() => expect(result.current.notes[0]?.annotationId).toBe('a1'));

  await act(async () => {
    result.current.replace(result.current.notes[0], moved);
  });
  await waitFor(() => expect(result.current.status).toBe('failed'));
  expect(result.current.notes[0].measureId).toBe('m1');

  update.mockResolvedValue({...saved('a1'), ...moved} as Schemas['Annotation']);
  await act(async () => result.current.retry());
  await waitFor(() => expect(result.current.status).toBe('saved'));
  expect(result.current.notes[0].measureId).toBe('m2');
});
