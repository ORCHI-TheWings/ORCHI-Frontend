import {useCallback, useEffect, useRef, useState} from 'react';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {
  createAnnotation,
  deleteAnnotation,
  updateAnnotation,
} from '@/data/editor';

type Annotation = Schemas['Annotation'];
type Body = Omit<Schemas['AnnotationCreateRequest'], 'visibility'>;

/** What could not be saved yet; 다시 저장 runs it again. */
type Failed =
  | {kind: 'add'; tempId: string; body: Body}
  | {kind: 'remove'; annotation: Annotation}
  | {kind: 'move'; id: string; body: Body; before: Body};

/**
 * One note in the undo history. Its id changes when a save comes back (temporary id → server
 * id) and when undo or redo writes it again, so it is kept in a box that follows it.
 */
type Entry = {id: {current: string}; body: Body};
/** A note moved or resized in place (PATCH): the same note before and after. */
type Move = {entry: Entry; before: Body; after: Body};
/**
 * One undo step: notes written and erased together (a rub erases several at once), or moved.
 * An entry's body is the note as it is now, so writing it again puts it back where it was.
 */
type Step = {added: Entry[]; removed: Entry[]; moved?: Move[]};

const bodyOf = (a: Annotation): Body => ({
  measureId: a.measureId,
  sourcePosition: a.sourcePosition,
  annotationType: a.annotationType,
  contentPayload: a.contentPayload,
});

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
 * at once and stays if its save fails, so 다시 저장 can try again. Undo and redo work too:
 * undoing a note deletes it on the server, redoing writes it again.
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
  const [undoSteps, setUndoSteps] = useState<Step[]>([]);
  const [redoSteps, setRedoSteps] = useState<Step[]>([]);
  // The notes as last rendered, for undo and redo (called from event handlers).
  const notesRef = useRef(notes);
  useEffect(() => {
    notesRef.current = notes;
  });

  const runAdd = useCallback(
    async (tempId: string, body: Body, entry?: Entry) => {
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
        if (entry && entry.id.current === tempId) {
          entry.id.current = saved.annotationId;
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

  /** Shows a note at its new place and saves the place (one request: nothing is lost). */
  const runMove = useCallback(async (id: string, body: Body, before: Body) => {
    const placed = (b: Body) => (a: Annotation) =>
      a.annotationId === id
        ? {
            ...a,
            measureId: b.measureId ?? null,
            sourcePosition: b.sourcePosition,
          }
        : a;
    setNotes(list => list.map(placed(body)));
    setPending(n => n + 1);
    try {
      await updateAnnotation(id, {
        measureId: body.measureId ?? null,
        sourcePosition: body.sourcePosition,
      });
    } catch (e) {
      // Not moved on the server: show it where it still is.
      setNotes(list => list.map(placed(before)));
      setFailed(list => [...list, {kind: 'move', id, body, before}]);
      setError(describe(e));
    } finally {
      setPending(n => n - 1);
    }
  }, []);

  /** Shows a note and saves it; `entry` follows its id for undo. */
  const write = useCallback(
    (body: Body, entry?: Entry) => {
      nextId.current += 1;
      const tempId = `${LOCAL}${nextId.current}`;
      if (entry) entry.id.current = tempId;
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
      void runAdd(tempId, body, entry);
    },
    [runAdd, userId, versionId],
  );

  const erase = useCallback(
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

  const record = (step: Step) => {
    setUndoSteps(list => [...list, step]);
    setRedoSteps([]);
  };

  const add = (body: Body) => {
    const entry: Entry = {id: {current: ''}, body};
    write(body, entry);
    record({added: [entry], removed: []});
  };

  /**
   * The entry already following a note, so that every step naming it sees the id it gets when
   * written again (undo of an erase saves it under a new id).
   */
  const entryOf = (annotation: Annotation): Entry => {
    const found = [...undoSteps, ...redoSteps]
      .flatMap(step => [
        ...step.added,
        ...step.removed,
        ...(step.moved ?? []).map(m => m.entry),
      ])
      .find(entry => entry.id.current === annotation.annotationId);
    if (!found) {
      return {id: {current: annotation.annotationId}, body: bodyOf(annotation)};
    }
    found.body = bodyOf(annotation);
    return found;
  };

  /** Erases notes as one undo step. */
  const removeMany = (annotations: Annotation[]) => {
    if (annotations.length === 0) return;
    const removed = annotations.map(entryOf);
    annotations.forEach(erase);
    record({added: [], removed});
  };
  const remove = (annotation: Annotation) => removeMany([annotation]);

  /**
   * Moves or resizes a note. A saved note is changed in place with one request; one still
   * being saved has no server id yet, so it is swapped for a copy (deleted and written again).
   * Returns the box that follows the note's id, so a selection can follow it too.
   */
  const replace = (annotation: Annotation, body: Body) => {
    const entry = entryOf(annotation);
    if (!annotation.annotationId.startsWith(LOCAL)) {
      const before = entry.body;
      entry.body = body;
      void runMove(annotation.annotationId, body, before);
      record({added: [], removed: [], moved: [{entry, before, after: body}]});
      return entry.id;
    }
    const added: Entry = {id: {current: ''}, body};
    erase(annotation);
    write(body, added);
    record({added: [added], removed: [entry]});
    return added.id;
  };

  /** Takes back the notes a step wrote and writes again the ones it erased. */
  const apply = (step: Step, direction: 'undo' | 'redo') => {
    const [takeBack, putBack] =
      direction === 'undo'
        ? [step.added, step.removed]
        : [step.removed, step.added];
    for (const entry of takeBack) {
      const note = notesRef.current.find(
        a => a.annotationId === entry.id.current,
      );
      if (note) erase(note);
    }
    for (const entry of putBack) write(entry.body, entry);
    for (const {entry, before, after} of step.moved ?? []) {
      const [from, to] =
        direction === 'undo' ? [after, before] : [before, after];
      entry.body = to;
      void runMove(entry.id.current, to, from);
    }
  };

  const undo = () => {
    const step = undoSteps.at(-1);
    if (!step) return;
    apply(step, 'undo');
    setUndoSteps(list => list.slice(0, -1));
    setRedoSteps(list => [...list, step]);
  };

  const redo = () => {
    const step = redoSteps.at(-1);
    if (!step) return;
    apply(step, 'redo');
    setRedoSteps(list => list.slice(0, -1));
    setUndoSteps(list => [...list, step]);
  };

  const retry = useCallback(() => {
    const again = failed;
    setFailed([]);
    setError(null);
    for (const item of again) {
      if (item.kind === 'add') void runAdd(item.tempId, item.body);
      else if (item.kind === 'move') {
        void runMove(item.id, item.body, item.before);
      } else {
        setNotes(list =>
          list.filter(a => a.annotationId !== item.annotation.annotationId),
        );
        void runRemove(item.annotation);
      }
    }
  }, [failed, runAdd, runMove, runRemove]);

  const status: PrivateNotesStatus =
    pending > 0 ? 'saving' : failed.length > 0 ? 'failed' : 'saved';

  return {
    notes,
    status,
    error,
    add,
    remove,
    removeMany,
    replace,
    retry,
    undo,
    redo,
    canUndo: undoSteps.length > 0,
    canRedo: redoSteps.length > 0,
  };
}
