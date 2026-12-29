import {act, renderHook, waitFor} from '@testing-library/react-native';
import {useState} from 'react';

import {type PickedFile, recognizeScoreTitle} from '@/data/upload';
import {useTitleFromPage} from '@/hooks/use-title-from-page';

jest.mock('@/data/upload', () => ({
  ...jest.requireActual('@/data/upload'),
  recognizeScoreTitle: jest.fn(),
}));

const recognize = recognizeScoreTitle as jest.MockedFunction<
  typeof recognizeScoreTitle
>;

const photo = (uri: string, contentType = 'image/jpeg'): PickedFile => ({
  uri,
  name: 'page.jpg',
  contentType,
  byteSize: 1000,
});

/** The hook with a real 곡명 field, as the upload screen has. */
function setup(initial: {page?: PickedFile; title?: string; groupId?: string}) {
  return renderHook(
    ({page, groupId}: {page?: PickedFile; groupId?: string}) => {
      const [title, setTitle] = useState(initial.title ?? '');
      const read = useTitleFromPage({groupId, page, title, setTitle});
      return {title, setTitle, ...read};
    },
    {initialProps: {page: initial.page, groupId: initial.groupId ?? 'g1'}},
  );
}

beforeEach(() => recognize.mockReset());

it('fills an empty 곡명 with the title read from the first page', async () => {
  let answer!: (title: string | null) => void;
  recognize.mockReturnValue(new Promise(resolve => (answer = resolve)));
  const {result} = await setup({page: photo('a.jpg')});
  expect(result.current.reading).toBe(true);
  await act(async () => answer('봄날의 기억'));
  await waitFor(() => expect(result.current.title).toBe('봄날의 기억'));
  expect(result.current.reading).toBe(false);
  expect(result.current.fromPage).toBe(true);
  expect(recognize).toHaveBeenCalledWith('g1', photo('a.jpg'));
});

it('keeps what the user typed', async () => {
  recognize.mockResolvedValue('봄날의 기억');
  const {result} = await setup({page: photo('a.jpg'), title: '운명'});
  await waitFor(() => expect(result.current.reading).toBe(false));
  expect(result.current.title).toBe('운명');
  expect(result.current.fromPage).toBe(false);
});

it('replaces a title it filled when another first page is read', async () => {
  recognize.mockResolvedValueOnce('봄날의 기억').mockResolvedValueOnce('운명');
  const {result, rerender} = await setup({page: photo('a.jpg')});
  await waitFor(() => expect(result.current.title).toBe('봄날의 기억'));
  await rerender({page: photo('b.jpg'), groupId: 'g1'});
  await waitFor(() => expect(result.current.title).toBe('운명'));
});

it('does not replace a filled title the user edited', async () => {
  recognize.mockResolvedValueOnce('봄날의 기억').mockResolvedValueOnce('운명');
  const {result, rerender} = await setup({page: photo('a.jpg')});
  await waitFor(() => expect(result.current.title).toBe('봄날의 기억'));
  await act(async () => result.current.setTitle('봄날의 기억 2악장'));
  expect(result.current.fromPage).toBe(false);
  await rerender({page: photo('b.jpg'), groupId: 'g1'});
  await waitFor(() => expect(result.current.reading).toBe(false));
  expect(result.current.title).toBe('봄날의 기억 2악장');
});

it('leaves the field as it is when nothing is found or reading fails', async () => {
  recognize.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('503'));
  const {result, rerender} = await setup({page: photo('a.jpg')});
  await waitFor(() => expect(result.current.reading).toBe(false));
  expect(result.current.title).toBe('');
  await rerender({page: photo('b.jpg'), groupId: 'g1'});
  await waitFor(() => expect(result.current.reading).toBe(false));
  expect(result.current.title).toBe('');
});

it('does not read HEIC photos or without a page', async () => {
  const {result, rerender} = await setup({
    page: photo('a.heic', 'image/heic'),
  });
  expect(result.current.reading).toBe(false);
  await rerender({page: undefined, groupId: 'g1'});
  expect(result.current.reading).toBe(false);
  expect(recognize).not.toHaveBeenCalled();
});
