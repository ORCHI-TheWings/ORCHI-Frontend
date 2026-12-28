import {useCallback, useMemo, useRef, useState} from 'react';

import type {Schemas} from '@/api/client';

type Annotation = Schemas['Annotation'];
type Element = Schemas['MusicElement'];
type Measure = Schemas['Measure'];
/** A shared note to add (save-edits `annotations.create[]`). */
export type NoteBody = Schemas['SharedAnnotationAddition'];
/** A symbol to add to a measure (save-edits `musicElements.create[]`, without the measure). */
export type ElementBody = Omit<Schemas['MusicElementAddition'], 'measureId'>;
/** A note correction (save-edits `musicElements.update[]`, without the element). */
export type ElementPatch = Omit<Schemas['MusicElementCorrection'], 'elementId'>;
/** The edits of one save, without `baseVersionStatus` and `changeSummary`. */
export type SaveEdits = {
  measures: Schemas['MeasureEdit'][];
  musicElements: {
    create: Schemas['MusicElementAddition'][];
    update: Schemas['MusicElementCorrection'][];
    delete: string[];
  };
  annotations: {
    create: Schemas['SharedAnnotationAddition'][];
    delete: string[];
  };
};

type Snapshot = {
  measures: Measure[];
  elements: Element[];
  annotations: Annotation[];
};

/*
 * Edits stay on the device until 저장 (api-spec v1.3 E-23): each change only updates the
 * lists here, and undo/redo replay them locally. Items added here get a `local:` id; the
 * server gives real ids when the edits are saved. The log of changes (`EditLog`) is plain
 * data, so it can be kept on the device and replayed after the app restarts.
 */
type Op =
  | {kind: 'addAnnotation'; label: string; annotation: Annotation}
  | {kind: 'addElement'; label: string; element: Element}
  | {kind: 'setExcluded'; label: string; measureId: string; excluded: boolean}
  | {kind: 'removeAnnotation'; label: string; annotation: Annotation}
  | {kind: 'removeElement'; label: string; element: Element}
  | {kind: 'correctElement'; label: string; before: Element; after: Element}
  | {kind: 'batch'; label: string; ops: Op[]};

/** The changes made and undone, in order: enough to rebuild the edits. */
export type EditLog = {history: Op[]; redo: Op[]};

const LOCAL = 'local:';
export const isLocalId = (id: string) => id.startsWith(LOCAL);

function applyOp(state: Snapshot, op: Op, undo: boolean): Snapshot {
  switch (op.kind) {
    case 'addAnnotation':
    case 'removeAnnotation': {
      const adding = (op.kind === 'addAnnotation') !== undo;
      const id = op.annotation.annotationId;
      const rest = state.annotations.filter(a => a.annotationId !== id);
      return {
        ...state,
        annotations: adding ? [...rest, op.annotation] : rest,
      };
    }
    case 'addElement':
    case 'removeElement': {
      const adding = (op.kind === 'addElement') !== undo;
      const id = op.element.elementId;
      const rest = state.elements.filter(e => e.elementId !== id);
      return {...state, elements: adding ? [...rest, op.element] : rest};
    }
    case 'setExcluded': {
      const excluded = op.excluded !== undo;
      return {
        ...state,
        measures: state.measures.map(m =>
          m.measureId === op.measureId ? {...m, isExcluded: excluded} : m,
        ),
      };
    }
    case 'correctElement': {
      const next = undo ? op.before : op.after;
      return {
        ...state,
        elements: state.elements.map(e =>
          e.elementId === next.elementId ? next : e,
        ),
      };
    }
    case 'batch': {
      const ops = undo ? [...op.ops].reverse() : op.ops;
      return ops.reduce((s, child) => applyOp(s, child, undo), state);
    }
  }
}

const sameElement = (a: Element, b: Element) =>
  a.recognitionStatus === b.recognitionStatus &&
  a.beatOffset === b.beatOffset &&
  a.duration === b.duration &&
  JSON.stringify(a.valuePayload) === JSON.stringify(b.valuePayload);

/**
 * What changed between `initial` and `current`, as save-edits sends it: undone edits and
 * edits that cancel out (a symbol added and erased again) are not sent (api-spec §5.8).
 */
export function buildSaveEdits(
  initial: Snapshot,
  current: Snapshot,
): SaveEdits {
  const initialMeasures = new Map(initial.measures.map(m => [m.measureId, m]));
  const initialElements = new Map(initial.elements.map(e => [e.elementId, e]));
  const currentElementIds = new Set(current.elements.map(e => e.elementId));
  const currentNoteIds = new Set(current.annotations.map(a => a.annotationId));
  return {
    measures: current.measures
      .filter(
        m => initialMeasures.get(m.measureId)?.isExcluded !== m.isExcluded,
      )
      .map(m => ({measureId: m.measureId, isExcluded: m.isExcluded})),
    musicElements: {
      create: current.elements
        .filter(e => isLocalId(e.elementId))
        .map(e => ({
          measureId: e.measureId,
          beatOffset: e.beatOffset,
          duration: e.duration,
          valuePayload: e.valuePayload,
          sourcePosition: e.sourcePosition,
        })),
      update: current.elements
        .filter(e => {
          const before = initialElements.get(e.elementId);
          return before !== undefined && !sameElement(before, e);
        })
        .map(e => ({
          elementId: e.elementId,
          valuePayload: e.valuePayload,
          beatOffset: e.beatOffset,
          duration: e.duration,
        })),
      delete: initial.elements
        .filter(e => !currentElementIds.has(e.elementId))
        .map(e => e.elementId),
    },
    annotations: {
      create: current.annotations
        .filter(a => isLocalId(a.annotationId))
        .map(a => ({
          measureId: a.measureId,
          sourcePosition: a.sourcePosition,
          annotationType: a.annotationType,
          contentPayload: a.contentPayload,
        })),
      delete: initial.annotations
        .filter(a => !currentNoteIds.has(a.annotationId))
        .map(a => a.annotationId),
    },
  };
}

export function editCount(edits: SaveEdits): number {
  return (
    edits.measures.length +
    edits.musicElements.create.length +
    edits.musicElements.update.length +
    edits.musicElements.delete.length +
    edits.annotations.create.length +
    edits.annotations.delete.length
  );
}

/**
 * The editor's lists and its unsaved edits for one score version. Parts are loaded one at a
 * time with `loadPart`; edits of every loaded part are kept until they are saved.
 */
export function useEditBuffer({
  versionId,
  userId,
  annotations,
}: {
  versionId: string;
  userId: string;
  /** The version's shared notes (the editor does not show private notes). */
  annotations: Annotation[];
}) {
  const [base, setBase] = useState<Snapshot>(() => ({
    measures: [],
    elements: [],
    annotations,
  }));
  const [state, setState] = useState<Snapshot>(base);
  const loaded = useRef(new Set<string>());
  const [loadedParts, setLoadedParts] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [history, setHistory] = useState<Op[]>([]);
  const [redoStack, setRedoStack] = useState<Op[]>([]);
  const nextId = useRef(0);
  const localId = () => `${LOCAL}${(nextId.current += 1)}`;

  /** Adds a part's measures and elements the first time the part is opened. */
  const loadPart = useCallback(
    (partId: string, measures: Measure[], elements: Element[]) => {
      if (loaded.current.has(partId)) return;
      loaded.current.add(partId);
      const add = (s: Snapshot): Snapshot => ({
        ...s,
        measures: [...s.measures, ...measures],
        elements: [...s.elements, ...elements],
      });
      setBase(add);
      setState(add);
      setLoadedParts(new Set(loaded.current));
    },
    [],
  );

  const apply = (op: Op): Promise<boolean> => {
    setState(s => applyOp(s, op, false));
    setHistory(h => [...h, op]);
    setRedoStack([]);
    // Kept async so callers read the same way as when every change went to the server.
    return Promise.resolve(true);
  };

  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setState(s => applyOp(s, last, true));
    setHistory(h => h.slice(0, -1));
    setRedoStack(r => [...r, last]);
  };

  const redo = () => {
    const last = redoStack[redoStack.length - 1];
    if (!last) return;
    setState(s => applyOp(s, last, false));
    setRedoStack(r => r.slice(0, -1));
    setHistory(h => [...h, last]);
  };

  const newNote = (body: NoteBody): Annotation => ({
    annotationId: localId(),
    versionId,
    authorId: userId,
    measureId: body.measureId ?? null,
    sourcePosition: body.sourcePosition,
    annotationType: body.annotationType,
    contentPayload: body.contentPayload,
    visibility: 'SHARED',
    detached: false,
  });

  const corrected = (before: Element, patch: ElementPatch): Element => ({
    ...before,
    valuePayload: patch.valuePayload ?? before.valuePayload,
    beatOffset: patch.beatOffset ?? before.beatOffset,
    duration: patch.duration ?? before.duration,
    recognitionStatus: isLocalId(before.elementId)
      ? before.recognitionStatus
      : 'CORRECTED',
  });

  const edits = useMemo(() => buildSaveEdits(base, state), [base, state]);
  const log = useMemo<EditLog>(
    () => ({history, redo: redoStack}),
    [history, redoStack],
  );

  /**
   * Replays a stored log. Every part the log touches must be loaded first, so that removed
   * and corrected items are found in the lists.
   */
  const restore = (saved: EditLog) => {
    setState(s =>
      saved.history.reduce((acc, op) => applyOp(acc, op, false), s),
    );
    setHistory(saved.history);
    setRedoStack(saved.redo);
    // New items must not reuse a `local:` id from the log.
    const numbers = JSON.stringify(saved).match(/"local:(\d+)"/g) ?? [];
    for (const match of numbers) {
      nextId.current = Math.max(nextId.current, Number(match.slice(7, -1)));
    }
  };

  return {
    measures: state.measures,
    elements: state.elements,
    annotations: state.annotations,
    loadedParts,
    loadPart,
    log,
    restore,
    /** Labels of the edits made, in order (undone ones left out). */
    changes: history.map(op => op.label),
    /** The edits to save; empty when everything was undone. */
    edits,
    hasChanges: editCount(edits) > 0,
    canUndo: history.length > 0,
    canRedo: redoStack.length > 0,
    undo,
    redo,
    addAnnotation: (label: string, body: NoteBody) =>
      apply({kind: 'addAnnotation', label, annotation: newNote(body)}),
    /** Swaps a note for a changed copy (a memo moved or resized), as one undo step. */
    replaceAnnotation: (label: string, before: Annotation, body: NoteBody) => {
      const after = newNote(body);
      void apply({
        kind: 'batch',
        label,
        ops: [
          {kind: 'removeAnnotation', label, annotation: before},
          {kind: 'addAnnotation', label, annotation: after},
        ],
      });
      /** The copy's id, so a selection can follow it. */
      return after.annotationId;
    },
    /** Several notes as one change (one undo step). */
    addAnnotations: (label: string, bodies: NoteBody[]) =>
      apply({
        kind: 'batch',
        label,
        ops: bodies.map((body): Op => ({
          kind: 'addAnnotation',
          label,
          annotation: newNote(body),
        })),
      }),
    addElement: (label: string, measureId: string, body: ElementBody) => {
      const id = localId();
      return apply({
        kind: 'addElement',
        label,
        element: {
          ...body,
          elementId: id,
          measureId,
          stableKey: id,
          elementType: 'SYMBOL',
          recognitionStatus: 'USER_ADDED',
        },
      });
    },
    correctElement: (label: string, before: Element, patch: ElementPatch) =>
      apply({
        kind: 'correctElement',
        label,
        before,
        after: corrected(before, patch),
      }),
    setExcluded: (label: string, measureId: string, excluded: boolean) =>
      apply({kind: 'setExcluded', label, measureId, excluded}),
    /** Accepts notes as recognized (they become CORRECTED), all in one undo step. */
    confirmMany: (label: string, notes: Element[]) =>
      apply({
        kind: 'batch',
        label,
        ops: notes.map((before): Op => ({
          kind: 'correctElement',
          label,
          before,
          after: corrected(before, {}),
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

export type EditBuffer = ReturnType<typeof useEditBuffer>;
