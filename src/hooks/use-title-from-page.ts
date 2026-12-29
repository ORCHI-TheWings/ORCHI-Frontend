import {useEffect, useRef, useState} from 'react';

import {
  type PickedFile,
  recognizeScoreTitle,
  TITLE_IMAGE_TYPES,
} from '@/data/upload';

/**
 * Fills 곡명 from the first page picked for a new score (issue #42, api-spec §5.6 제목 인식).
 * The page is read again when it or the group changes. A title is put in only while the
 * field is empty or still holds the last title read, so what the user typed is never
 * replaced. Any failure leaves the field as it is and does not hold up the upload (spec).
 */
export function useTitleFromPage({
  groupId,
  page,
  title,
  setTitle,
}: {
  groupId: string | undefined;
  /** The first page; PDF and HEIC are not read (the title reader takes JPEG and PNG). */
  page: PickedFile | undefined;
  title: string;
  setTitle: (title: string) => void;
}) {
  const readable =
    page !== undefined &&
    (TITLE_IMAGE_TYPES as readonly string[]).includes(page.contentType);
  const key = groupId && readable ? `${groupId}|${page.uri}` : null;

  // The answer for the last page read, so `reading` lasts until this page's comes back.
  const [doneKey, setDoneKey] = useState<string | null>(null);
  // The title last put in the field, to tell it from one the user typed.
  const [filled, setFilled] = useState<string | null>(null);

  // The latest values, for the answer that comes back later.
  const latest = useRef({groupId, page, title, filled, setTitle});
  useEffect(() => {
    latest.current = {groupId, page, title, filled, setTitle};
  });

  useEffect(() => {
    const {groupId: group, page: file} = latest.current;
    if (!key || !group || !file) return;
    let cancelled = false;
    recognizeScoreTitle(group, file)
      .catch(() => null)
      .then(read => {
        if (cancelled) return;
        setDoneKey(key);
        const now = latest.current;
        const untouched = now.title.trim() === '' || now.title === now.filled;
        if (read && untouched) {
          setFilled(read);
          now.setTitle(read);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return {
    /** Reading the page now. */
    reading: key !== null && doneKey !== key,
    /** The field holds the title read from the page (not changed since). */
    fromPage: filled !== null && title === filled,
  };
}
