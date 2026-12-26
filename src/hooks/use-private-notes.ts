import {useCallback, useRef, useState} from 'react';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {createAnnotation, deleteAnnotation} from '@/data/editor';

type Annotation = Schemas['Annotation'];
type Body = Omit<Schemas['AnnotationCreateRequest'], 'visibility'>;

/** What could not be saved yet; 다시 저장 runs it again. */
type Failed =
  | {kind: 'add'; tempId: string; body: Body}
  | {kind: 'remove'; annotation: Annotation};

export type PrivateNotesStatus = 'saved' | 'saving' | 'failed';

const LOCAL = 'local-private-';

const describe = (error: unknown) =>
  errorMessage(error, {
    byCode: {
      NOT_ACTIVE:
        '그 사이 악보가 새로 저장돼서 메모를 저장하지 못했어요. 악보를 다시 열어 주세요.',
    },
  });

/**
 * My private notes on the active version (내 메모, api-spec §5.13 E-15). Unlike shared notes
 * they are not part of 저장: each one is saved as soon as it is drawn or erased. A note shows
 * at once and stays if its save fails, so 다시 저장 can try again.
 */
export function usePrivateNotes({
  versionId,
  userId,
  initial,
}: {
  versionId: string;
  userId: string;
  initial: Annotation[];
}) {
  const [notes, setNotes] = useState(initial);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState<Failed[]>([]);
  const [error, setError] = useState<string | null>(null);
  const nextId = useRef(0);
  // Notes erased while their save was still running: deleted once the save comes back.
  const erasedWhileSaving = useRef(new Set<string>());

  const runAdd = useCallback(
    async (tempId: string, body: Body) => {
      setPending(n => n + 1);
      try {
        const saved = await createAnnotation(versionId, {
          ...body,
          visibility: 'PRIVATE',
        });
        if (erasedWhileSaving.current.delete(tempId)) {
          await deleteAnnotation(saved.annotationId).catch(() => {});
          return;
        }
        setNotes(list =>
          list.map(a => (a.annotationId === tempId ? saved : a)),
        );
      } catch (e) {
        if (erasedWhileSaving.current.delete(tempId)) return;
        setFailed(list => [...list, {kind: 'add', tempId, body}]);
        setError(describe(e));
      } finally {
        setPending(n => n - 1);
      }
    },
    [versionId],
  );

  const runRemove = useCallback(async (annotation: Annotation) => {
    setPending(n => n + 1);
    try {
      await deleteAnnotation(annotation.annotationId);
    } catch (e) {
      // Not deleted on the server: show it again.
      setNotes(list => [...list, annotation]);
      setFailed(list => [...list, {kind: 'remove', annotation}]);
      setError(describe(e));
    } finally {
      setPending(n => n - 1);
    }
  }, []);

  const add = useCallback(
    (body: Body) => {
      nextId.current += 1;
      const tempId = `${LOCAL}${nextId.current}`;
      setNotes(list => [
        ...list,
        {
          ...body,
          measureId: body.measureId ?? null,
          annotationId: tempId,
          versionId,
          authorId: userId,
          visibility: 'PRIVATE',
          detached: false,
        },
      ]);
      void runAdd(tempId, body);
    },
    [runAdd, userId, versionId],
  );

  const remove = useCallback(
    (annotation: Annotation) => {
      setNotes(list =>
        list.filter(a => a.annotationId !== annotation.annotationId),
      );
      if (annotation.annotationId.startsWith(LOCAL)) {
        // Not on the server yet. A failed save is simply dropped; a running one is deleted
        // when it comes back.
        const id = annotation.annotationId;
        const wasFailed = failed.some(f => f.kind === 'add' && f.tempId === id);
        if (wasFailed) {
          setFailed(list =>
            list.filter(f => !(f.kind === 'add' && f.tempId === id)),
          );
        } else {
          erasedWhileSaving.current.add(id);
        }
        return;
      }
      void runRemove(annotation);
    },
    [failed, runRemove],
  );

  const retry = useCallback(() => {
    const again = failed;
    setFailed([]);
    setError(null);
    for (const item of again) {
      if (item.kind === 'add') void runAdd(item.tempId, item.body);
      else {
        setNotes(list =>
          list.filter(a => a.annotationId !== item.annotation.annotationId),
        );
        void runRemove(item.annotation);
      }
    }
  }, [failed, runAdd, runRemove]);

  const status: PrivateNotesStatus =
    pending > 0 ? 'saving' : failed.length > 0 ? 'failed' : 'saved';

  return {notes, status, error, add, remove, retry};
}
