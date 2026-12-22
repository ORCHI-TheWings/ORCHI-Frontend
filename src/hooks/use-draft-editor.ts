import {useCallback, useRef, useState} from 'react';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {
  correctMusicElement,
  createAnnotation,
  createSymbolElement,
  deleteAnnotation,
  deleteMusicElement,
  excludeMeasure,
  includeMeasure,
} from '@/data/editor';

type Annotation = Schemas['Annotation'];
type AnnotationBody = Schemas['AnnotationCreateRequest'];
type Element = Schemas['MusicElement'];
type ElementBody = Schemas['MusicElementCreateRequest'];
type ElementPatch = Schemas['MusicElementUpdateRequest'];
type Measure = Schemas['Measure'];

/*
 * Every API call saves right away, and there is no batch save or undo endpoint
 * (plan.md 5.1 #21). Undo/redo here replays inverse calls, and the change list (#23) is
 * kept only for this editing session.
 * TODO(needs confirmation: plan.md 5.1 #21 #23): draft save/undo and change history API.
 */
type Op =
  | {kind: 'addAnnotation'; label: string; body: AnnotationBody; id: string}
  | {
      kind: 'addElement';
      label: string;
      measureId: string;
      body: ElementBody;
      id: string;
    }
  | {kind: 'setExcluded'; label: string; measureId: string; excluded: boolean}
  | {kind: 'removeAnnotation'; label: string; annotation: Annotation}
  | {kind: 'removeElement'; label: string; element: Element}
  | {
      kind: 'correctElement';
      label: string;
      /** The element before the correction, for undo. */
      before: Element;
      patch: ElementPatch;
    }
  | {kind: 'batch'; label: string; ops: Op[]};

/** A batch that stopped partway: `done` holds the steps that reached the server. */
class PartialBatchError extends Error {
  constructor(
    readonly done: Extract<Op, {kind: 'batch'}>,
    readonly cause: unknown,
  ) {
    super('Batch stopped partway');
  }
}

export function useDraftEditor(initial: {
  versionId: string;
  measures: Measure[];
  elements: Element[];
  annotations: Annotation[];
}) {
  const {versionId} = initial;
  const [measures, setMeasures] = useState(initial.measures);
  const [elements, setElements] = useState(initial.elements);
  const [annotations, setAnnotations] = useState(initial.annotations);
  const [history, setHistory] = useState<Op[]>([]);
  const [redoStack, setRedoStack] = useState<Op[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** When the last change reached the server (every change saves on its own). */
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const busyRef = useRef(false);

  const replaceElement = (element: Element) =>
    setElements(list =>
      list.map(e => (e.elementId === element.elementId ? element : e)),
    );

  const setExcludedLocal = (measureId: string, excluded: boolean) =>
    setMeasures(list =>
      list.map(m =>
        m.measureId === measureId ? {...m, isExcluded: excluded} : m,
      ),
    );

  /** Performs an op against the API and returns the op as it is now (new ids). */
  const perform = useCallback(
    (op: Op): Promise<Op> => {
      const performOne = async (op: Op): Promise<Op> => {
        switch (op.kind) {
          case 'addAnnotation': {
            const created = await createAnnotation(versionId, op.body);
            setAnnotations(list => [...list, created]);
            return {...op, id: created.annotationId};
          }
          case 'addElement': {
            const created = await createSymbolElement(op.measureId, op.body);
            setElements(list => [...list, created]);
            return {...op, id: created.elementId};
          }
          case 'setExcluded': {
            if (op.excluded) await excludeMeasure(op.measureId);
            else await includeMeasure(op.measureId);
            setExcludedLocal(op.measureId, op.excluded);
            return op;
          }
          case 'removeAnnotation': {
            await deleteAnnotation(op.annotation.annotationId);
            setAnnotations(list =>
              list.filter(a => a.annotationId !== op.annotation.annotationId),
            );
            return op;
          }
          case 'removeElement': {
            await deleteMusicElement(op.element.elementId);
            setElements(list =>
              list.filter(e => e.elementId !== op.element.elementId),
            );
            return op;
          }
          case 'correctElement': {
            replaceElement(
              await correctMusicElement(op.before.elementId, op.patch),
            );
            return op;
          }
          case 'batch': {
            const done: Op[] = [];
            try {
              for (const child of op.ops) done.push(await performOne(child));
            } catch (error) {
              // The steps before the failure did reach the server: hand them back so they
              // stay in the change list and can be undone.
              throw new PartialBatchError({...op, ops: done}, error);
            }
            return {...op, ops: done};
          }
        }
      };
      return performOne(op);
    },
    [versionId],
  );

  /** Performs the inverse of an op. Returns the op to push on the redo stack. */
  const revert = useCallback(
    (op: Op): Promise<Op> => {
      const revertOne = async (op: Op): Promise<Op> => {
        switch (op.kind) {
          case 'addAnnotation':
            await deleteAnnotation(op.id);
            setAnnotations(list => list.filter(a => a.annotationId !== op.id));
            return op;
          case 'addElement':
            await deleteMusicElement(op.id);
            setElements(list => list.filter(e => e.elementId !== op.id));
            return op;
          case 'setExcluded':
            if (op.excluded) await includeMeasure(op.measureId);
            else await excludeMeasure(op.measureId);
            setExcludedLocal(op.measureId, !op.excluded);
            return op;
          case 'removeAnnotation': {
            const {annotation} = op;
            const created = await createAnnotation(versionId, {
              measureId: annotation.measureId,
              sourcePosition: annotation.sourcePosition,
              annotationType: annotation.annotationType,
              contentPayload: annotation.contentPayload,
              visibility: annotation.visibility,
            });
            setAnnotations(list => [...list, created]);
            return {...op, annotation: created};
          }
          case 'removeElement': {
            const {element} = op;
            const created = await createSymbolElement(element.measureId, {
              elementType: 'SYMBOL',
              beatOffset: element.beatOffset,
              duration: element.duration,
              valuePayload: element.valuePayload,
              sourcePosition: element.sourcePosition,
            });
            setElements(list => [...list, created]);
            return {...op, element: created};
          }
          case 'correctElement': {
            const {before} = op;
            replaceElement(
              await correctMusicElement(before.elementId, {
                valuePayload: before.valuePayload,
                beatOffset: before.beatOffset,
                duration: before.duration,
              }),
            );
            return op;
          }
          case 'batch': {
            const undone: Op[] = [];
            for (const child of [...op.ops].reverse())
              undone.unshift(await revertOne(child));
            return {...op, ops: undone};
          }
        }
      };
      return revertOne(op);
    },
    [versionId],
  );

  /** Resolves to whether the task ran and was saved: false while another one is running or on an error. */
  const run = useCallback(async (task: () => Promise<void>) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await task();
      setSavedAt(new Date());
      return true;
    } catch (e) {
      setError(errorMessage(e instanceof PartialBatchError ? e.cause : e));
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const apply = useCallback(
    (op: Op) =>
      run(async () => {
        try {
          const done = await perform(op);
          setHistory(h => [...h, done]);
          setRedoStack([]);
        } catch (error) {
          if (error instanceof PartialBatchError && error.done.ops.length > 0) {
            setHistory(h => [...h, error.done]);
            setRedoStack([]);
            setSavedAt(new Date());
          }
          throw error;
        }
      }),
    [perform, run],
  );

  const undo = useCallback(
    () =>
      run(async () => {
        const last = history[history.length - 1];
        if (!last) return;
        const reverted = await revert(last);
        setHistory(h => h.slice(0, -1));
        setRedoStack(r => [...r, reverted]);
      }),
    [history, revert, run],
  );

  const redo = useCallback(
    () =>
      run(async () => {
        const last = redoStack[redoStack.length - 1];
        if (!last) return;
        const done = await perform(last);
        setRedoStack(r => r.slice(0, -1));
        setHistory(h => [...h, done]);
      }),
    [perform, redoStack, run],
  );

  return {
    measures,
    elements,
    annotations,
    changes: history.map(op => op.label),
    canUndo: history.length > 0,
    canRedo: redoStack.length > 0,
    busy,
    error,
    savedAt,
    undo,
    redo,
    addAnnotation: (label: string, body: AnnotationBody) =>
      apply({kind: 'addAnnotation', label, body, id: ''}),
    /** Several annotations as one change (one undo step). */
    addAnnotations: (label: string, bodies: AnnotationBody[]) =>
      apply({
        kind: 'batch',
        label,
        ops: bodies.map((body): Op => ({
          kind: 'addAnnotation',
          label,
          body,
          id: '',
        })),
      }),
    addElement: (label: string, measureId: string, body: ElementBody) =>
      apply({kind: 'addElement', label, measureId, body, id: ''}),
    correctElement: (label: string, before: Element, patch: ElementPatch) =>
      apply({kind: 'correctElement', label, before, patch}),
    setExcluded: (label: string, measureId: string, excluded: boolean) =>
      apply({kind: 'setExcluded', label, measureId, excluded}),
    /**
     * Accepts notes as recognized (they become CORRECTED), all in one undo step. Undo sends
     * the same values again, so the notes stay checked: only the recognizer marks UNCERTAIN.
     */
    confirmMany: (label: string, notes: Element[]) =>
      apply({
        kind: 'batch',
        label,
        ops: notes.map((before): Op => ({
          kind: 'correctElement',
          label,
          before,
          patch: {valuePayload: before.valuePayload, duration: before.duration},
        })),
      }),
    removeMany: (
      label: string,
      items: {annotations: Annotation[]; elements: Element[]},
    ) =>
      apply({
        kind: 'batch',
        label,
        ops: [
          ...items.annotations.map((annotation): Op => ({
            kind: 'removeAnnotation',
            label,
            annotation,
          })),
          ...items.elements.map((element): Op => ({
            kind: 'removeElement',
            label,
            element,
          })),
        ],
      }),
  };
}
