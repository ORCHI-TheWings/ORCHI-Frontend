import {act, renderHook, waitFor} from '@testing-library/react-native';

import type {Schemas} from '@/api/client';
import {createAnnotation, deleteAnnotation} from '@/data/editor';
import {usePrivateNotes} from '@/hooks/use-private-notes';

jest.mock('@/data/editor', () => ({
  createAnnotation: jest.fn(),
  deleteAnnotation: jest.fn(),
}));

const create = createAnnotation as jest.MockedFunction<typeof createAnnotation>;
const remove = deleteAnnotation as jest.MockedFunction<typeof deleteAnnotation>;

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
