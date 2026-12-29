import {router, useLocalSearchParams, usePreventRemove} from 'expo-router';
import {useEffect, useMemo, useRef, useState, type ComponentRef} from 'react';
import {
  Animated,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {MemoInput} from '@/components/editor/memo-input';
import {MemoEditBox} from '@/components/editor/memo-edit-box';
import {TextBoxDraw} from '@/components/editor/text-box-draw';
import {MemoLayer, memoBoxOf} from '@/components/score/memo-layer';
import {
  OriginalMarks,
  type UncertainRing,
} from '@/components/score/original-marks';
import {
  DEFAULT_SHEET_ASPECT,
  OriginalSheet,
  type SheetSize,
} from '@/components/score/original-sheet';
import {ScoreSubBar} from '@/components/score/score-sub-bar';
import {SystemPressArea} from '@/components/score/score-marks';
import {MEMO_LINE, MEMO_MIN_GAPS, type MemoBox} from '@/score/memo-box';
import {
  NoteModeSwitch,
  type NoteMode,
} from '@/components/editor/note-mode-switch';
import {RecognitionCheckBar} from '@/components/editor/recognition-check-bar';
import {SaveDialog} from '@/components/editor/save-dialog';
import {
  PencilOnlyBadge,
  PencilOnlyToast,
  PencilOnlyToggle,
} from '@/components/editor/pencil-only-toggle';
import {
  PageEraser,
  StrokeLayer,
  strokeNear,
  strokesNear,
  type DrawTool,
} from '@/components/editor/stroke-layer';
import {colorName, ToolOptions} from '@/components/editor/tool-options';
import {UncertainMarkLayer} from '@/components/editor/uncertain-mark-layer';
import {
  dockInset,
  ToolDock,
  type DockSide,
  type DockTool,
} from '@/components/editor/tool-dock';
import {
  ScrollPageBadge,
  useScrollPage,
} from '@/components/score/scroll-page-badge';
import {Button} from '@/components/ui/button';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import {Chip, ErrorText, Select} from '@/components/ui/controls';
import {Icon, type IconName} from '@/components/ui/icon';
import {
  Dialog,
  EmptyView,
  ErrorView,
  LoadingView,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Radius, Spacing} from '@/constants/theme';
import {
  discardDraft,
  findEditableVersion,
  groupMemberCount,
  listAnnotations,
  scoreGroupOf,
} from '@/data/editor';
import {
  getScore,
  listScoreFiles,
  listScoreParts,
  loadPartNotation,
  loadPartPages,
} from '@/data/scores';
import {useAsync} from '@/hooks/use-async';
import {type EditBuffer, useEditBuffer} from '@/hooks/use-edit-buffer';
import {useEditDraft} from '@/hooks/use-edit-draft';
import {useFirstTimeHint} from '@/hooks/use-first-time-hint';
import {usePenSettings} from '@/hooks/use-pen-settings';
import {usePrivateNotes} from '@/hooks/use-private-notes';
import {formatDateTime} from '@/lib/format';
import {
  type Memo,
  onPart,
  onSheet,
  readMemo,
  readStroke,
  readSymbol,
  strokeBody,
  type Stroke,
} from '@/score/annotations';
import {notePitch, placedSymbolOf} from '@/score/notation';
import {
  addCustomColor,
  HIGHLIGHTER_WIDTHS,
  PEN_WIDTHS,
  TEXT_SCALES,
  type PenSettings,
} from '@/score/pen-style';
import {
  boxAt,
  elementBox,
  rowLayout,
  screenBoxes,
  staffRows,
  type RowLayout,
} from '@/score/original-geometry';
import {
  measureBoxes,
  measureRanges,
  otherPartsPages,
  sheetsOfPart,
} from '@/score/sheets';
import type {UncertainSpot} from '@/components/editor/uncertain-mark-layer';
import type {PenSymbol} from '@/score/pen/interpret';
import {CorrectionDialog} from '@/components/editor/correction-dialog';
import {SmartPenBar} from '@/components/editor/smart-pen-bar';
import {SmartPenLayer} from '@/components/editor/smart-pen-layer';
import {useSmartPen} from '@/hooks/use-smart-pen';

type PenSlot = 'pen0' | 'pen1' | 'pen2';
const PEN_SLOTS: PenSlot[] = ['pen0', 'pen1', 'pen2'];
const isPenSlot = (tool: unknown): tool is PenSlot =>
  PEN_SLOTS.includes(tool as PenSlot);

/** Tools behind "악보 고치기": they change the recognized score, not draw over it. */
/**
 * Layout A (team decision 2026-12-26): after the note tools only 악상 펜. Marks are written by
 * hand and read by the recognition model, which is quicker than picking stamps; a big X over
 * a measure leaves it out of practice. Uncertain notes are checked from their "?" marks and
 * the check bar.
 */
type Tool = PenSlot | 'highlighter' | 'eraser' | 'text' | 'smartPen';
type DockKey = Tool;

/** Pinch zoom range: half a page up to 4×, like common PDF and note apps. */
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;
const clampZoom = (value: number) =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));

// TODO(needs confirmation: plan.md 5.1 #21): where the tool bar sits is kept only while the
// app runs; there is no settings storage for it yet.
let lastDockSide: DockSide = 'bottom';
// Which tool was last picked, kept the same way while the app runs, so leaving and
// reopening the editor looks as it was left.
let lastPickedTool: Tool = 'pen0';
/** Called only from event handlers. */
const clockNow = () => Date.now();

/**
 * Strokes of a part on the originals. Strokes drawn on the app's own redrawn pages (no file)
 * have no place on them and are not shown.
 */
function partStrokes(
  annotations: Schemas['Annotation'][],
  partId: string,
): Stroke[] {
  return annotations
    .map(readStroke)
    .filter(
      (s): s is Stroke =>
        s !== null && s.fileOrder !== undefined && onPart(s, partId),
    );
}

async function loadEditor(scoreId: string) {
  const [score, parts, version] = await Promise.all([
    getScore(scoreId),
    listScoreParts(scoreId),
    findEditableVersion(scoreId),
  ]);
  const [group, memberCount, annotations, files, partPages] = await Promise.all(
    [
      scoreGroupOf(score.groupId),
      groupMemberCount(score.groupId).catch(() => null),
      listAnnotations(version.versionId),
      // The uploaded pages everything is drawn on.
      listScoreFiles(version.versionId),
      // Pages holding only other parts are left out of a part's pages.
      loadPartPages(version.versionId, parts).catch(() => ({})),
    ],
  );
  return {
    score,
    parts,
    version,
    group,
    memberCount,
    files,
    partPages,
    // Shared notes are edited and saved with save-edits; private notes (내 메모) are the
    // user's own and saved one by one (api-spec §5.13).
    annotations: annotations.filter(a => a.visibility === 'SHARED'),
    privateNotes: annotations.filter(a => a.visibility === 'PRIVATE'),
  };
}

type EditorData = Awaited<ReturnType<typeof loadEditor>>;

export default function ScoreEditorScreen() {
  const {scoreId} = useLocalSearchParams<{scoreId: string}>();
  const base = useAsync(scoreId ? `editor|${scoreId}` : null, () =>
    loadEditor(scoreId ?? ''),
  );
  if (base.loading) return <LoadingView />;
  if (base.error || !base.data) {
    return (
      <ErrorView message={errorMessage(base.error)} onRetry={base.reload} />
    );
  }
  // A new version (after saving, or someone else's save) starts a new session.
  return (
    <EditSession
      key={base.data.version.versionId}
      {...base.data}
      onReload={base.reload}
    />
  );
}

/**
 * One editing session on a version: the unsaved edits of every part opened so far, kept on
 * the device until they are saved (api-spec v1.3 E-23).
 */
function EditSession({onReload, ...data}: EditorData & {onReload: () => void}) {
  const user = useCurrentUser();
  const buffer = useEditBuffer({
    versionId: data.version.versionId,
    userId: user.userId,
    annotations: data.annotations,
  });
  const [partId, setPartId] = useState<string | undefined>();
  const selectedPartId = partId ?? data.parts[0]?.scorePartId;
  // Kept here, not in the part's editor, so switching parts keeps them.
  const [noteMode, setNoteMode] = useState<NoteMode>('part');
  const privateNotes = usePrivateNotes({
    versionId: data.version.versionId,
    userId: user.userId,
    initial: data.privateNotes,
  });
  const notation = useAsync(
    selectedPartId
      ? `editor-notation|${data.version.versionId}|${selectedPartId}`
      : null,
    () => loadPartNotation(data.version.versionId, selectedPartId ?? ''),
  );
  const {loadPart} = buffer;
  useEffect(() => {
    if (selectedPartId && notation.data) {
      loadPart(selectedPartId, notation.data.measures, notation.data.elements);
    }
  }, [loadPart, selectedPartId, notation.data]);

  // Edits are also kept on the device, so closing the app does not lose them.
  const stored = useEditDraft({
    userId: user.userId,
    scoreId: data.score.scoreId,
    versionId: data.version.versionId,
    versionStatus: data.version.versionStatus,
    log: buffer.log,
  });
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const continueStored = async () => {
    const offer = stored.offer;
    if (!offer || restoring) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      // The log may touch any part, so every part is loaded before it is replayed.
      const all = await Promise.all(
        data.parts.map(part =>
          loadPartNotation(data.version.versionId, part.scorePartId),
        ),
      );
      data.parts.forEach((part, i) =>
        loadPart(part.scorePartId, all[i].measures, all[i].elements),
      );
      buffer.restore(offer);
      stored.keep();
    } catch (e) {
      setRestoreError(errorMessage(e));
    } finally {
      setRestoring(false);
    }
  };

  // Leaving with unsaved edits asks first: they live only on this screen (on the web the
  // browser also asks before the page unloads).
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const disablePrevention = usePreventRemove(buffer.hasChanges, ({repeat}) =>
    setPendingLeave(() => repeat),
  );
  const leave = (go: () => void) => {
    disablePrevention();
    go();
  };

  if (notation.error) {
    return (
      <ErrorView
        message={errorMessage(notation.error)}
        onRetry={notation.reload}
      />
    );
  }
  if (
    stored.checking ||
    !selectedPartId ||
    !buffer.loadedParts.has(selectedPartId)
  ) {
    return <LoadingView />;
  }
  return (
    <>
      <Editor
        key={selectedPartId}
        {...data}
        buffer={buffer}
        partId={selectedPartId}
        onPartChange={setPartId}
        onLeave={leave}
        onReload={onReload}
        onFinished={stored.finish}
        noteMode={noteMode}
        onNoteModeChange={setNoteMode}
        myNotes={privateNotes}
      />
      {stored.offer ? (
        <Dialog
          visible
          title="저장하지 않은 편집이 있어요"
          onClose={() => void stored.clear()}
          footer={
            <>
              <Button
                label="버리기"
                variant="danger"
                onPress={() => void stored.clear()}
                disabled={restoring}
              />
              <Button
                label="이어서 편집"
                variant="primary"
                onPress={() => void continueStored()}
                loading={restoring}
              />
            </>
          }
        >
          <AppText>
            {formatDateTime(stored.offer.savedAt)}에 하던 편집{' '}
            {stored.offer.history.length}건이 이 기기에 남아 있어요. 이어서
            할까요?
          </AppText>
          <ErrorText message={restoreError} />
        </Dialog>
      ) : null}
      {stored.outdated ? (
        <Dialog
          visible
          title="이전 편집을 이어갈 수 없어요"
          onClose={() => void stored.clear()}
          footer={
            <Button
              label="확인"
              variant="primary"
              onPress={() => void stored.clear()}
            />
          }
        >
          <AppText>
            {formatDateTime(stored.outdated.savedAt)}에 하던 편집이 이 기기에
            있었지만, 그 사이 이 악보가 새로 저장돼서 이어서 할 수 없어요.
          </AppText>
        </Dialog>
      ) : null}
      {pendingLeave ? (
        <ConfirmDialog
          title="저장하지 않고 나갈까요?"
          body="편집한 내용은 이 기기에 남아 있어서, 다음에 이 악보를 편집할 때 이어서 할 수 있어요. 구성원에게는 저장해야 보여요."
          confirmLabel="나가기"
          onClose={() => setPendingLeave(null)}
          onConfirm={async () => {
            const go = pendingLeave;
            setPendingLeave(null);
            leave(go);
          }}
        />
      ) : null}
    </>
  );
}

function Editor({
  score,
  parts,
  version,
  group,
  memberCount,
  files,
  partPages,
  buffer,
  partId,
  onPartChange,
  onLeave,
  onReload,
  onFinished,
  noteMode,
  onNoteModeChange,
  myNotes,
}: EditorData & {
  buffer: EditBuffer;
  partId: string;
  onPartChange: (id: string) => void;
  /** Navigates away on purpose: unsaved edits are saved or dropped already. */
  onLeave: (go: () => void) => void;
  /** Opens the version that is active now (after a save). */
  onReload: () => void;
  /** The edits were saved or thrown away: stop keeping them on the device. */
  onFinished: () => Promise<void>;
  noteMode: NoteMode;
  onNoteModeChange: (mode: NoteMode) => void;
  myNotes: ReturnType<typeof usePrivateNotes>;
}) {
  const me = useCurrentUser().userId;
  // The eraser removes only my own notes (strokes added in this session are mine too).
  const isMine = (a: Schemas['Annotation']) => !a.authorId || a.authorId === me;
  // This part's view of the edit buffer, which holds every part opened so far.
  const editor = useMemo(() => {
    const measures = buffer.measures.filter(m => m.scorePartId === partId);
    const ids = new Set(measures.map(m => m.measureId));
    return {
      ...buffer,
      measures,
      elements: buffer.elements.filter(e => ids.has(e.measureId)),
    };
  }, [buffer, partId]);
  const [tool, setToolState] = useState<Tool | null>(lastPickedTool);
  const setTool = (next: Tool | null) => {
    if (next) lastPickedTool = next;
    setToolState(next);
  };
  // The options panel beside the tool bar: a pen's colors and sizes, or the fix tools.
  const [panel, setPanel] = useState<DockKey | null>(null);
  const pens = usePenSettings();
  // The how-to text under the 악상 펜 shows only the first time it is picked.
  const smartPenHint = useFirstTimeHint('smartPen', tool === 'smartPen');
  // The editor holds shared notes only; 내 메모 is the other layer (no 필기 보기 menu here).
  const visibleNotes = editor.annotations;
  const pickTool = setTool;
  // The box a memo is being written in (tapped, or dragged with the text tool): an input
  // opens below it. x, y is its top-left corner and h its line height, in page pixels.
  const [memoAt, setMemoAt] = useState<
    ({pageIndex: number; measureId: string} & MemoBox) | null
  >(null);
  // A memo double-tapped with the text tool, to move or resize. Its id follows it, since a
  // moved memo is saved as a new copy.
  const textDragging = useRef(false);
  const lastTextDragAt = useRef(0);
  const [selectedMemo, setSelectedMemo] = useState<{
    pageIndex: number;
    id: {current: string};
  } | null>(null);
  const [canvasWidth, setCanvasWidth] = useState(0);
  const [saveOpen, setSaveOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  // The uploaded first version, never saved yet (api-spec §5.8): only it can be thrown away.
  const firstVersion = version.versionStatus === 'DRAFT';
  // Steps that cancel out (drawn, then erased) leave nothing to send.
  const changes = editor.hasChanges ? editor.changes : [];
  const [dockSide, setDockSide] = useState<DockSide>(lastDockSide);

  const [zoom, setZoom] = useState(1);
  // The measure whose recognized notes are being checked (인식 확인 tool), and the note
  // picked first in it.
  const [correcting, setCorrecting] = useState<string | null>(null);
  const [correctingNote, setCorrectingNote] = useState<string | undefined>();
  const [confirmAllOpen, setConfirmAllOpen] = useState(false);
  // The uncertain note the check bar is on; its index is kept so that, once the note is
  // checked and leaves the list, the bar moves on to the one that took its place.
  const [checking, setChecking] = useState<{
    id: string;
    index: number;
    /** Moved on by itself after a check: scroll to the note, as ‹ › do. */
    advanced?: boolean;
  } | null>(null);
  const [saveReminderOpen, setSaveReminderOpen] = useState(false);
  // Where each page sits, to find the "?" marks and scroll to them.
  const [pageTops, setPageTops] = useState<Record<number, number>>({});
  const [canvasHeight, setCanvasHeight] = useState(0);

  const measureById = useMemo(
    () => new Map(editor.measures.map(m => [m.measureId, m])),
    [editor.measures],
  );
  // The uploaded pages of this part, everything drawn over them (no page is redrawn).
  const sheets = useMemo(
    () =>
      sheetsOfPart(files, editor.measures, otherPartsPages(partPages, partId)),
    [files, editor.measures, partPages, partId],
  );
  const boxes = useMemo(() => measureBoxes(editor.measures), [editor.measures]);
  const ranges = useMemo(() => measureRanges(boxes), [boxes]);
  // Each page's size in its own pixels, known once its image is read.
  const [sheetSizes, setSheetSizes] = useState<Record<string, SheetSize>>({});

  // Uncertain notes stay marked and listed until checked (READ-008), in play order.
  const uncertainQueue = useMemo(() => {
    const order = new Map(editor.measures.map(m => [m.measureId, m.playOrder]));
    return editor.elements
      .filter(e => e.recognitionStatus === 'UNCERTAIN')
      .sort(
        (a, b) =>
          (order.get(a.measureId) ?? 0) - (order.get(b.measureId) ?? 0) ||
          a.beatOffset - b.beatOffset,
      );
  }, [editor.measures, editor.elements]);
  let checkPosition: number | null = null;
  if (checking) {
    const found = uncertainQueue.findIndex(e => e.elementId === checking.id);
    if (found >= 0) {
      checkPosition = found;
    } else if (uncertainQueue.length === 0) {
      setChecking(null);
    } else {
      // The note was checked: go on to the one now at its place.
      const index = Math.min(checking.index, uncertainQueue.length - 1);
      setChecking({id: uncertainQueue[index].elementId, index, advanced: true});
    }
  }
  const checkedNote =
    checkPosition === null ? undefined : uncertainQueue[checkPosition];
  const describeNote = (note: Schemas['MusicElement']) =>
    `${measureById.get(note.measureId)?.displayNumber ?? ''}마디 ${
      notePitch(note) ?? ''
    }`.trim();
  // Uncertain notes in every part opened so far, for the reminder before saving.
  const uncertainEverywhere = buffer.elements.filter(
    e => e.recognitionStatus === 'UNCERTAIN',
  );

  // Marks drawn on the staff: evaluation symbols (elements) always, the rest when shown.
  const {marks, placedMemos} = useMemo(() => {
    const result: Record<string, {symbols: PenSymbol[]; memos: Memo[]}> = {};
    // Memos written where the page was tapped; older ones sit above their measure.
    const placed: Memo[] = [];
    const entry = (measureId: string) =>
      (result[measureId] ??= {symbols: [], memos: []});
    // Memos placed on the app's own drawn pages (no file) are not shown.
    const addMemo = (measureId: string, memo: Memo) => {
      if (memo.at?.fileOrder !== undefined && measureById.has(measureId)) {
        placed.push(memo);
      }
    };
    // Recognized symbols are printed on the page already; only added ones are drawn.
    for (const element of editor.elements) {
      if (element.recognitionStatus !== 'USER_ADDED') continue;
      const placed = placedSymbolOf(element);
      if (placed) entry(element.measureId).symbols.push({...placed, element});
    }
    for (const annotation of visibleNotes) {
      if (!annotation.measureId) continue;
      const symbol = readSymbol(annotation);
      if (symbol) entry(annotation.measureId).symbols.push({symbol});
      const memo = readMemo(annotation);
      if (memo) {
        addMemo(
          annotation.measureId,
          noteMode === 'mine' ? {...memo, faded: true} : memo,
        );
      }
    }
    if (noteMode === 'mine') {
      for (const annotation of myNotes.notes) {
        const memo = annotation.measureId ? readMemo(annotation) : null;
        if (memo && annotation.measureId) addMemo(annotation.measureId, memo);
      }
    }
    return {marks: result, placedMemos: placed};
  }, [editor.elements, visibleNotes, noteMode, myNotes.notes, measureById]);

  // In 내 메모 my private notes are written and shown; shared ones stay visible, faded.
  const mine = noteMode === 'mine';
  const strokes = useMemo(
    () => partStrokes(visibleNotes, partId),
    [visibleNotes, partId],
  );
  const myStrokes = useMemo(
    () => partStrokes(myNotes.notes, partId),
    [myNotes.notes, partId],
  );

  // 100% fits the page to the screen width; pinching re-lays the page out at the new size.
  const inset = dockInset(dockSide);
  const fitWidth = Math.min(
    Math.max(canvasWidth - Spacing.xl * 2 - inset.left - inset.right, 280),
    760,
  );
  const pageWidth = fitWidth * zoom;
  /** Screen pixels per pixel of the page, once its size is known. */
  const scaleOf = (pageIndex: number) => {
    const size = sheetSizes[sheets[pageIndex]?.key ?? ''];
    return size ? pageWidth / size.width : null;
  };
  // The staff lines of each page, in screen pixels.
  const rowsByPage = useMemo(
    () =>
      sheets.map((sheet): RowLayout[] => {
        const size = sheetSizes[sheet.key];
        if (!size) return [];
        return staffRows(
          screenBoxes(boxes, sheet.key, pageWidth / size.width),
        ).map(rowLayout);
      }),
    [sheets, sheetSizes, boxes, pageWidth],
  );
  /** The staff line spacing of a page on screen; memos are sized from it. */
  const gapOf = (pageIndex: number) => {
    const gaps = (rowsByPage[pageIndex] ?? [])
      .map(r => r.gap)
      .sort((a, b) => a - b);
    return gaps[Math.floor(gaps.length / 2)] ?? pageWidth / 140;
  };
  const defaultMemoHeight = (pageIndex: number) =>
    gapOf(pageIndex) * TEXT_SCALES[2] * MEMO_LINE;
  const minMemoHeight = (pageIndex: number) => gapOf(pageIndex) * MEMO_MIN_GAPS;
  /** Uncertain notes on a page: a ring around each, and the "?" to tap. */
  const ringsOf = (pageIndex: number): UncertainRing[] => {
    const sheet = sheets[pageIndex];
    const scale = scaleOf(pageIndex);
    if (!sheet || scale === null) return [];
    const gap = gapOf(pageIndex);
    const rings: UncertainRing[] = [];
    for (const element of uncertainQueue) {
      if (element.elementType !== 'NOTE') continue;
      const at = elementBox(element);
      if (!at || !onSheet(at, sheet)) continue;
      const cx = (at.x + at.width / 2) * scale;
      const cy = (at.y + at.height / 2) * scale;
      // Between the note and its "?".
      rings.push({spot: {element, x: cx + gap, y: cy - gap * 0.6}, cx, cy});
    }
    return rings;
  };
  const spotsOf = (pageIndex: number) => ringsOf(pageIndex).map(r => r.spot);
  /** The measure under a point of a page. */
  const measureIdAt = (pageIndex: number, x: number, y: number) =>
    boxAt(
      (rowsByPage[pageIndex] ?? []).map(r => r.row),
      x,
      y,
    )?.measure.measureId ?? null;

  /** Scrolls so that the note's "?" is in view, a third from the top. */
  const reveal = (note: Schemas['MusicElement']) => {
    const at = elementBox(note);
    const pageIndex = at ? sheets.findIndex(s => onSheet(at, s)) : -1;
    const top = pageTops[pageIndex];
    const spot = spotsOf(pageIndex).find(
      s => s.element.elementId === note.elementId,
    );
    if (top === undefined || !spot) return;
    vScroll.current?.scrollTo({
      y: Math.max(0, Spacing.xl + inset.top + top + spot.y - canvasHeight / 3),
    });
    hScroll.current?.scrollTo({
      x: Math.max(0, Spacing.xl + inset.left + spot.x - canvasWidth / 2),
    });
  };
  // Scrolling is a side effect, so the move made while rendering scrolls after it.
  const revealRef = useRef(reveal);
  useEffect(() => {
    revealRef.current = reveal;
  });
  const advancedTo = checking?.advanced ? checkedNote : undefined;
  const advancedRef = useRef(advancedTo);
  useEffect(() => {
    advancedRef.current = advancedTo;
  });
  // Once per move: keyed by the note, not by its object (which changes with every edit).
  const advancedId = advancedTo?.elementId;
  useEffect(() => {
    if (advancedId && advancedRef.current) {
      revealRef.current(advancedRef.current);
    }
  }, [advancedId]);
  const checkAt = (index: number) => {
    const note = uncertainQueue[index];
    if (!note) return;
    setChecking({id: note.elementId, index});
    reveal(note);
  };
  const onSpotPress = (spot: UncertainSpot) => {
    const index = uncertainQueue.findIndex(
      e => e.elementId === spot.element.elementId,
    );
    if (index >= 0) setChecking({id: spot.element.elementId, index});
  };

  const drawTool: DrawTool | null = isPenSlot(tool)
    ? {
        tool: 'pen',
        color: pens.settings.pens[PEN_SLOTS.indexOf(tool)].color,
        width: PEN_WIDTHS[pens.settings.pens[PEN_SLOTS.indexOf(tool)].size],
      }
    : tool === 'highlighter'
      ? {
          tool: 'highlighter',
          color: pens.settings.highlighter.color,
          width: HIGHLIGHTER_WIDTHS[pens.settings.highlighter.size],
        }
      : null;
  // One finger draws only while strokes can be drawn; with notes hidden it scrolls again.
  const canDraw = drawTool !== null;
  // One finger draws with these tools, so the page does not scroll under it.
  // "2 / 3쪽" while scrolling: the page whose top passed a third of the way down.
  const scrollPage = useScrollPage(
    pageTops,
    sheets.length,
    canvasHeight,
    Spacing.xl + inset.top,
  );
  // Pencil only (note apps): fingers keep scrolling while a pen is picked. A web browser
  // cannot tell a pencil from a mouse well enough, so there the setting does nothing and its
  // switch is not shown (a mouse that could not draw would look broken).
  const pencilCapable = Platform.OS !== 'web';
  const pencilOnly = pencilCapable && pens.settings.pencilOnly === true;
  const [pencilToast, setPencilToast] = useState(false);
  const hidePencilToast = () => setPencilToast(false);
  const onPencil = () => {
    // The first time a pencil is used, turn 펜슬로만 on and say so once; after that the
    // switch decides.
    if (pens.settings.pencilOnly === null) {
      pens.update(prev => ({...prev, pencilOnly: true}));
      setPencilToast(true);
    }
  };
  const inkTool = canDraw || tool === 'smartPen' || tool === 'eraser';
  // On the web a mouse wheel or trackpad scrolls even while a pen is picked.
  const scrollWithFinger = !inkTool || pencilOnly || Platform.OS === 'web';

  // Strokes being rubbed out with the eraser: hidden at once, removed together (one undo
  // step) when it lifts.
  const rubbed = useRef(new Set<string>());
  const [rubbedIds, setRubbedIds] = useState<ReadonlySet<string>>(new Set());
  const lastRubAt = useRef(0);
  const strokesOn = (list: Stroke[], pageIndex: number) => {
    const sheet = sheets[pageIndex];
    return sheet ? list.filter(s => onSheet(s, sheet)) : [];
  };
  const erasable = (pageIndex: number) =>
    strokesOn(mine ? myStrokes : strokes, pageIndex).filter(
      s =>
        (mine || isMine(s.annotation)) &&
        !rubbedIds.has(s.annotation.annotationId),
    );
  const rub = (pageIndex: number, x: number, y: number) => {
    const hits = strokesNear(erasable(pageIndex), x, y, pageWidth).filter(
      s => !rubbed.current.has(s.annotation.annotationId),
    );
    if (hits.length === 0) return;
    for (const hit of hits) rubbed.current.add(hit.annotation.annotationId);
    setRubbedIds(new Set(rubbed.current));
  };
  const finishRub = () => {
    const ids = rubbed.current;
    if (ids.size === 0) return;
    rubbed.current = new Set();
    lastRubAt.current = clockNow();
    setRubbedIds(new Set());
    if (mine) {
      myNotes.removeMany(myNotes.notes.filter(a => ids.has(a.annotationId)));
      return;
    }
    const annotations = editor.annotations.filter(a => ids.has(a.annotationId));
    editor.removeMany(
      annotations.length > 1
        ? `필기 ${annotations.length}개 지우기`
        : '필기 지우기',
      {annotations, elements: []},
    );
  };
  const smartPen = useSmartPen({
    editor,
    sheetOf: pageIndex => {
      const sheet = sheets[pageIndex];
      if (!sheet || scaleOf(pageIndex) === null) return null;
      return {
        at: {fileOrder: sheet.fileOrder, page: sheet.page},
        width: pageWidth,
        rows: rowsByPage[pageIndex] ?? [],
      };
    },
    symbols: marks,
    scorePartId: partId,
  });

  const onMeasurePress = (
    pageIndex: number,
    measureId: string,
    location: {x: number; y: number},
  ) => {
    const measure = measureById.get(measureId);
    if (!measure) return;
    // A tap beside a selected memo lets go of it.
    if (selectedMemo) {
      setSelectedMemo(null);
      return;
    }
    const where = `${measure.displayNumber}마디`;
    // The lift after a rub can also land as a tap; it must not erase more.
    if (tool === 'eraser' && clockNow() - lastRubAt.current < 400) return;
    if (tool === 'eraser' && mine) {
      // Only my private notes: shared ones are changed in 파트 악보.
      const stroke = strokeNear(
        strokesOn(myStrokes, pageIndex),
        location.x,
        location.y,
        pageWidth,
      );
      if (stroke) {
        myNotes.remove(stroke.annotation);
        return;
      }
      // No stroke there: one memo of the measure, the latest first.
      const memo = myNotes.notes
        .filter(a => a.measureId === measureId && a.annotationType === 'MEMO')
        .at(-1);
      if (memo) myNotes.remove(memo);
      return;
    }
    if (tool === 'eraser') {
      const stroke = strokeNear(
        strokesOn(strokes, pageIndex).filter(s => isMine(s.annotation)),
        location.x,
        location.y,
        pageWidth,
      );
      if (stroke) {
        editor.removeMany('필기 지우기', {
          annotations: [stroke.annotation],
          elements: [],
        });
        return;
      }
      // No stroke there: a tap takes off one mark of the measure, the latest first (a memo
      // or symbol has no shape to rub over), never everything in it at once.
      const note = editor.annotations
        .filter(a => a.measureId === measureId && isMine(a) && !readStroke(a))
        .at(-1);
      const symbol = editor.elements
        .filter(
          e =>
            e.measureId === measureId &&
            e.elementType === 'SYMBOL' &&
            e.recognitionStatus === 'USER_ADDED',
        )
        .at(-1);
      if (note || symbol) {
        editor.removeMany(`${where} 지시 하나 지우기`, {
          annotations: note ? [note] : [],
          elements: note ? [] : symbol ? [symbol] : [],
        });
      }
      return;
    }
    if (tool === 'text') {
      // The lift at the end of a dragged box can also land as a tap; the box wins.
      if (textDragging.current || clockNow() - lastTextDragAt.current < 400) {
        return;
      }
      // A tap writes at the default size, the line centered on the tap.
      const h = defaultMemoHeight(pageIndex);
      setMemoAt({
        pageIndex,
        measureId,
        x: location.x,
        y: location.y - h / 2,
        h,
      });
    }
  };

  /** A box dragged with the text tool: its height sets the letter size. */
  const onTextBox = (
    pageIndex: number,
    rect: {x: number; y: number; width: number; height: number},
  ) => {
    textDragging.current = false;
    lastTextDragAt.current = clockNow();
    setSelectedMemo(null);
    const measureId = measureIdAt(
      pageIndex,
      rect.x + rect.width / 2,
      rect.y + rect.height / 2,
    );
    if (!measureId) return;
    const h = Math.max(minMemoHeight(pageIndex), rect.height);
    setMemoAt({pageIndex, measureId, x: rect.x, y: rect.y, h});
  };

  const notesOfMode = mine ? myNotes.notes : editor.annotations;
  const annotationOf = (id: string | undefined) =>
    id ? notesOfMode.find(a => a.annotationId === id) : undefined;
  /** My own memos can be moved; in 내 메모 only my private ones. */
  const canSelectMemo = (memo: Memo) => {
    const annotation = annotationOf(memo.annotationId);
    return Boolean(annotation && (mine || isMine(annotation)));
  };
  /** Where a memo box is on the original page it was written on. */
  const memoPosition = (pageIndex: number, box: MemoBox) => {
    const sheet = sheets[pageIndex];
    return {
      fileOrder: sheet?.fileOrder,
      page: sheet?.page ?? 0,
      x: box.x / pageWidth,
      y: box.y / pageWidth,
      h: box.h / pageWidth,
    };
  };
  const memoBody = (
    annotation: Schemas['Annotation'],
    pageIndex: number,
    box: MemoBox,
  ) => ({
    // The measure under the memo's new place (where its first letter sits): the eraser finds
    // memos by the measure tapped.
    measureId:
      measureIdAt(pageIndex, box.x + box.h / 2, box.y + box.h / 2) ??
      annotation.measureId,
    annotationType: annotation.annotationType,
    contentPayload: annotation.contentPayload,
    sourcePosition: memoPosition(pageIndex, box),
  });
  /** Saves a selected memo's new place or size, as one change. */
  const changeSelectedMemo = (box: MemoBox) => {
    if (!selectedMemo) return;
    const annotation = annotationOf(selectedMemo.id.current);
    if (!annotation) return;
    const body = memoBody(annotation, selectedMemo.pageIndex, box);
    if (mine) {
      setSelectedMemo({...selectedMemo, id: myNotes.replace(annotation, body)});
    } else {
      const id = editor.replaceAnnotation('메모 옮기기', annotation, body);
      setSelectedMemo({...selectedMemo, id: {current: id}});
    }
  };

  const penLabel = (slot: PenSlot) => {
    const index = PEN_SLOTS.indexOf(slot);
    return `펜 ${index + 1}, ${colorName(pens.settings.pens[index].color)}`;
  };
  // The check bar steps aside while a tool panel or memo box is open, and in 내 메모 (it
  // changes the score, which 내 메모 does not).
  const checkBarShown =
    uncertainQueue.length > 0 &&
    !smartPen.proposal &&
    !mine &&
    panel === null &&
    memoAt === null;
  // What floats over the score's bottom edge starts above the tool bar when it is there.
  const floatBase = dockSide === 'bottom' ? inset.bottom : 0;
  const partName =
    parts.find(p => p.scorePartId === partId)?.partName ?? '파트';
  const dockSelected: DockKey | null = tool;
  const dockTools: DockTool<DockKey>[] = [
    ...PEN_SLOTS.map((slot, i) => ({
      key: slot,
      label: penLabel(slot),
      icon: 'pen' as const,
      swatch: {
        kind: 'pen' as const,
        color: pens.settings.pens[i].color,
        width: PEN_WIDTHS[pens.settings.pens[i].size],
      },
    })),
    {
      key: 'highlighter',
      label: `형광펜, ${colorName(pens.settings.highlighter.color)}`,
      swatch: {
        kind: 'highlighter',
        color: pens.settings.highlighter.color,
        width: HIGHLIGHTER_WIDTHS[pens.settings.highlighter.size],
      },
    },
    {key: 'eraser', label: '지우개', icon: 'eraser', hideLabel: true},
    {
      key: 'text',
      label: '글자',
      icon: 'text',
      hideLabel: true,
      endsGroup: true,
    },
    // Changes the score itself (marks, measures), so only in 파트 악보.
    {key: 'smartPen', label: '악상 펜', icon: 'smartPen', caption: '악상 펜'},
  ];

  /**
   * Tapping a pen picks it; tapping it again opens its colors and sizes, as in note apps.
   */
  const onDockSelect = (key: DockKey) => {
    setMemoAt(null);
    if (key === 'eraser' || key === 'smartPen') {
      setPanel(null);
      pickTool(tool === key ? null : key);
      return;
    }
    if (tool === key) {
      setPanel(panel === key ? null : key);
      return;
    }
    setPanel(null);
    pickTool(key);
  };

  const dockPanel =
    panel &&
    (isPenSlot(panel) || panel === 'highlighter' || panel === 'text') ? (
      <ToolOptions
        key={panel}
        kind={isPenSlot(panel) ? 'pen' : panel}
        style={
          isPenSlot(panel)
            ? pens.settings.pens[PEN_SLOTS.indexOf(panel)]
            : pens.settings[panel]
        }
        customColors={pens.settings.customColors}
        footer={
          panel === 'text' || !pencilCapable ? null : (
            <PencilOnlyToggle
              on={pencilOnly}
              onToggle={() =>
                pens.update(prev => ({...prev, pencilOnly: !pencilOnly}))
              }
            />
          )
        }
        onAddColor={color =>
          pens.update(prev => ({
            ...prev,
            customColors: addCustomColor(prev.customColors, color),
          }))
        }
        onChange={style =>
          pens.update(prev => {
            if (!isPenSlot(panel)) return {...prev, [panel]: style};
            const next = [...prev.pens] as PenSettings['pens'];
            next[PEN_SLOTS.indexOf(panel)] = style;
            return {...prev, pens: next};
          })
        }
      />
    ) : null;

  /** 내 메모 has no fix tools: they change the score everyone sees. */
  const changeNoteMode = (next: NoteMode) => {
    if (next === 'mine' && tool === 'smartPen') pickTool('pen0');
    setMemoAt(null);
    onNoteModeChange(next);
  };

  const addMemo = (text: string) => {
    const measure = memoAt ? measureById.get(memoAt.measureId) : undefined;
    if (!measure || !memoAt) return;
    const body = {
      measureId: measure.measureId,
      // Where it was written on the original page, divided by page width like strokes
      // (api-spec §5.13 leaves the shape open).
      sourcePosition: memoPosition(memoAt.pageIndex, memoAt),
      annotationType: 'MEMO' as const,
      contentPayload: {
        text,
        color: pens.settings.text.color,
      },
    };
    // 내 메모 is saved at once; a shared note waits for 저장 with the other edits.
    if (mine) myNotes.add(body);
    else editor.addAnnotation(`${measure.displayNumber}마디 메모 추가`, body);
    setMemoAt(null);
  };

  // Pinch: the page is scaled live with a transform, then laid out again at the new zoom.
  const [pinchScale] = useState(() => new Animated.Value(1));
  const vScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const hScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef({x: 0, y: 0});
  const panStart = useRef({x: 0, y: 0});
  const pinch = usePinchGesture({
    runOnJS: true,
    onUpdate: event => {
      pinchScale.setValue(clampZoom(zoom * event.scale) / zoom);
    },
    onDeactivate: event => {
      setZoom(clampZoom(zoom * event.scale));
    },
    onFinalize: () => pinchScale.setValue(1),
  });
  // While a pen is selected one finger draws, so two fingers move the page.
  const twoFingerPan = usePanGesture({
    runOnJS: true,
    minPointers: 2,
    // With 펜슬로만 one finger already scrolls.
    enabled: inkTool && !pencilOnly,
    onActivate: () => {
      panStart.current = {...offset.current};
    },
    onUpdate: event => {
      hScroll.current?.scrollTo({
        x: Math.max(0, panStart.current.x - event.translationX),
        animated: false,
      });
      vScroll.current?.scrollTo({
        y: Math.max(0, panStart.current.y - event.translationY),
        animated: false,
      });
    },
  });
  const canvasGesture = useSimultaneousGestures(pinch, twoFingerPan);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <IconButton
          name="back"
          label="악보 목록으로"
          onPress={() =>
            // Unsaved edits: the session asks before the screen goes away.
            router.canGoBack() ? router.back() : router.navigate(Routes.scores)
          }
        />
        <AppText style={styles.title} numberOfLines={1}>
          {score.title}
        </AppText>
        {/* Decision #2: no version numbers. */}
        {firstVersion ? <Chip label="첫 저장 전" /> : null}
        <View style={styles.flex} />
        <IconButton
          name="undo"
          label="되돌리기"
          onPress={mine ? myNotes.undo : editor.undo}
          disabled={mine ? !myNotes.canUndo : !editor.canUndo}
        />
        <IconButton
          name="redo"
          label="다시 실행"
          onPress={mine ? myNotes.redo : editor.redo}
          disabled={mine ? !myNotes.canRedo : !editor.canRedo}
        />
        {firstVersion && !mine ? (
          <Button
            label="악보 버리기"
            variant="danger"
            size="sm"
            onPress={() => setDiscardOpen(true)}
          />
        ) : null}
        {/* 내 메모 saves as you write, so its status takes the 저장 button's place. */}
        <View style={styles.saveSlot}>
          {mine ? (
            <MyNotesStatus notes={myNotes} />
          ) : (
            <SaveButton
              count={changes.length}
              // An unchanged score sends no announcement, so it is off then. The uploaded
              // first version is saved as it is too: that is what publishes it (api-spec §5.8).
              disabled={changes.length === 0 && !firstVersion}
              onPress={() =>
                uncertainEverywhere.length > 0
                  ? setSaveReminderOpen(true)
                  : setSaveOpen(true)
              }
            />
          )}
        </View>
      </View>
      <ScoreSubBar>
        <Select
          accessibilityLabel={`파트: ${partName}, 바꾸기`}
          buttonLabel={`${partName} ▾`}
          buttonSize="xs"
          options={parts.map(p => ({
            value: p.scorePartId,
            label: p.partName,
          }))}
          value={partId}
          onChange={onPartChange}
        />
        <View style={styles.flex} />
        <NoteModeSwitch
          value={noteMode}
          onChange={changeNoteMode}
          mineDisabled={firstVersion ? '첫 저장 뒤에 쓸 수 있어요' : undefined}
        />
      </ScoreSubBar>

      <View
        style={[styles.canvas, mine && styles.canvasMine]}
        onLayout={(event: LayoutChangeEvent) => {
          setCanvasWidth(event.nativeEvent.layout.width);
          setCanvasHeight(event.nativeEvent.layout.height);
        }}
      >
        <GestureDetector gesture={canvasGesture}>
          <ScrollView
            ref={vScroll}
            style={styles.flex}
            scrollEnabled={scrollWithFinger}
            scrollEventThrottle={16}
            onScroll={event => {
              offset.current.y = event.nativeEvent.contentOffset.y;
              scrollPage.onScroll(offset.current.y);
            }}
          >
            <ScrollView
              ref={hScroll}
              horizontal
              scrollEnabled={scrollWithFinger}
              scrollEventThrottle={16}
              onScroll={event => {
                offset.current.x = event.nativeEvent.contentOffset.x;
              }}
              contentContainerStyle={[
                styles.canvasContent,
                {
                  minWidth: canvasWidth,
                  paddingLeft: Spacing.xl + inset.left,
                  paddingRight: Spacing.xl + inset.right,
                  paddingTop: Spacing.xl + inset.top,
                  paddingBottom: Spacing.xl + inset.bottom,
                },
              ]}
            >
              <Animated.View
                style={[styles.pages, {transform: [{scale: pinchScale}]}]}
              >
                {canvasWidth > 0 && sheets.length === 0 ? (
                  <EmptyView
                    title="원본 악보가 없어요"
                    // TODO(needs confirmation: ORCHI-Backend page pixel size): PDF pages are
                    // edited once the app knows the pixel size measure positions use.
                    body="올린 사진 위에 필기하고 편집해요."
                  />
                ) : null}
                {canvasWidth > 0
                  ? sheets.map((sheet, pageIndex) => {
                      const size = sheetSizes[sheet.key];
                      const sheetHeight =
                        pageWidth *
                        (size
                          ? size.height / size.width
                          : DEFAULT_SHEET_ASPECT);
                      const gap = gapOf(pageIndex);
                      const pageLabel = `원본 ${pageIndex + 1}쪽`;
                      return (
                        <View
                          key={sheet.key}
                          onLayout={(event: LayoutChangeEvent) => {
                            const {y} = event.nativeEvent.layout;
                            setPageTops(prev =>
                              prev[pageIndex] === y
                                ? prev
                                : {...prev, [pageIndex]: y},
                            );
                          }}
                        >
                          <TextBoxDraw
                            enabled={tool === 'text' && !selectedMemo}
                            onStart={() => {
                              textDragging.current = true;
                            }}
                            pencilOnly={pencilOnly}
                            onPencil={onPencil}
                            onBox={rect => onTextBox(pageIndex, rect)}
                          >
                            <PageEraser
                              enabled={tool === 'eraser'}
                              pencilOnly={pencilOnly}
                              onPencil={onPencil}
                              onRub={(x, y) => rub(pageIndex, x, y)}
                              onEnd={finishRub}
                            >
                              <SystemPressArea
                                label={`${pageLabel}${
                                  ranges[sheet.key]
                                    ? `, ${ranges[sheet.key]}마디`
                                    : ''
                                }`}
                                onPress={(x, y) => {
                                  const measureId = measureIdAt(
                                    pageIndex,
                                    x,
                                    y,
                                  );
                                  if (measureId) {
                                    onMeasurePress(pageIndex, measureId, {
                                      x,
                                      y,
                                    });
                                  }
                                }}
                              >
                                <OriginalSheet
                                  sheet={sheet}
                                  width={pageWidth}
                                  aspect={sheetHeight / pageWidth}
                                  label={pageLabel}
                                  onReload={onReload}
                                  onSize={next =>
                                    setSheetSizes(prev =>
                                      prev[sheet.key]?.width === next.width &&
                                      prev[sheet.key]?.height === next.height
                                        ? prev
                                        : {...prev, [sheet.key]: next},
                                    )
                                  }
                                />
                              </SystemPressArea>
                            </PageEraser>
                          </TextBoxDraw>
                          {size ? (
                            <OriginalMarks
                              width={pageWidth}
                              height={sheetHeight}
                              rows={rowsByPage[pageIndex] ?? []}
                              symbols={Object.fromEntries(
                                Object.entries(marks).map(([id, m]) => [
                                  id,
                                  m.symbols,
                                ]),
                              )}
                              selectedMeasureId={
                                // Not for a memo: its own box shows where it goes.
                                correcting ?? checkedNote?.measureId ?? null
                              }
                              uncertain={ringsOf(pageIndex)}
                            />
                          ) : null}
                          {size ? (
                            <View
                              style={[
                                StyleSheet.absoluteFill,
                                mine && styles.faded,
                              ]}
                              pointerEvents={mine ? 'none' : 'box-none'}
                            >
                              <StrokeLayer
                                width={pageWidth}
                                height={sheetHeight}
                                strokes={strokesOn(strokes, pageIndex).filter(
                                  s =>
                                    !rubbedIds.has(s.annotation.annotationId),
                                )}
                                drawTool={mine ? null : drawTool}
                                pencilOnly={pencilOnly}
                                onPencil={onPencil}
                                onStrokeEnd={(points, drawn) =>
                                  editor.addAnnotation(
                                    drawn.tool === 'pen'
                                      ? '펜 필기 추가'
                                      : '형광펜 표시 추가',
                                    strokeBody(
                                      sheet,
                                      points,
                                      drawn.tool,
                                      {color: drawn.color, width: drawn.width},
                                      partId,
                                    ),
                                  )
                                }
                              />
                            </View>
                          ) : null}
                          {mine && size ? (
                            <StrokeLayer
                              width={pageWidth}
                              height={sheetHeight}
                              strokes={strokesOn(myStrokes, pageIndex).filter(
                                s => !rubbedIds.has(s.annotation.annotationId),
                              )}
                              drawTool={drawTool}
                              pencilOnly={pencilOnly}
                              onPencil={onPencil}
                              onStrokeEnd={(points, drawn) =>
                                // Saved at once, only for me (api-spec §5.13).
                                myNotes.add(
                                  strokeBody(
                                    sheet,
                                    points,
                                    drawn.tool,
                                    {color: drawn.color, width: drawn.width},
                                    partId,
                                  ),
                                )
                              }
                            />
                          ) : null}
                          {size ? (
                            <SmartPenLayer
                              width={pageWidth}
                              height={sheetHeight}
                              active={tool === 'smartPen'}
                              paused={smartPen.waiting}
                              held={smartPen.heldStrokes(pageIndex)}
                              onInk={strokes =>
                                smartPen.onInk(pageIndex, strokes)
                              }
                            />
                          ) : null}
                          <UncertainMarkLayer
                            spots={spotsOf(pageIndex)}
                            onPress={onSpotPress}
                          />
                          <MemoLayer
                            memos={placedMemos.filter(m =>
                              onSheet(m.at, sheet),
                            )}
                            width={pageWidth}
                            gap={gap}
                            // Double-tapping a memo with the text tool selects it.
                            onSelect={
                              tool === 'text'
                                ? memo => {
                                    setMemoAt(null);
                                    setSelectedMemo({
                                      pageIndex,
                                      id: {current: memo.annotationId ?? ''},
                                    });
                                  }
                                : undefined
                            }
                            canSelect={canSelectMemo}
                            hiddenId={selectedMemo?.id.current ?? null}
                          />
                          {selectedMemo?.pageIndex === pageIndex
                            ? (() => {
                                const memo = placedMemos.find(
                                  m =>
                                    m.annotationId === selectedMemo.id.current,
                                );
                                return memo ? (
                                  <MemoEditBox
                                    text={memo.text}
                                    color={memo.color}
                                    box={memoBoxOf(memo, pageWidth, gap)}
                                    minHeight={minMemoHeight(pageIndex)}
                                    onChange={changeSelectedMemo}
                                  />
                                ) : null;
                              })()
                            : null}
                          {memoAt?.pageIndex === pageIndex ? (
                            <View
                              pointerEvents="none"
                              style={[
                                styles.memoBoxPreview,
                                {
                                  left: memoAt.x,
                                  top: memoAt.y,
                                  height: memoAt.h,
                                },
                              ]}
                            />
                          ) : null}
                          {memoAt?.pageIndex === pageIndex ? (
                            <MemoInput
                              key={`${memoAt.measureId}-${memoAt.x}-${memoAt.y}`}
                              x={memoAt.x}
                              // The input opens just below the box.
                              y={memoAt.y + memoAt.h - 10}
                              pageWidth={pageWidth}
                              onSubmit={addMemo}
                              onClose={() => setMemoAt(null)}
                              busy={false}
                            />
                          ) : null}
                        </View>
                      );
                    })
                  : null}
              </Animated.View>
            </ScrollView>
          </ScrollView>
        </GestureDetector>

        <ToolDock
          side={dockSide}
          onSideChange={side => {
            lastDockSide = side;
            setDockSide(side);
          }}
          tools={
            // The same bar in both modes. 악상 펜 changes the score itself, so in 내 메모 it
            // stays in its place, greyed out.
            mine
              ? dockTools.map(item =>
                  item.key === 'smartPen'
                    ? {...item, disabledReason: '파트 악보에서 쓸 수 있어요'}
                    : item,
                )
              : dockTools
          }
          selected={dockSelected}
          onSelect={onDockSelect}
          panel={dockPanel}
          extra={
            // While it is on, the bar says so; tapping opens the pen options with its switch.
            pencilOnly ? (
              <PencilOnlyBadge
                onPress={() => {
                  const slot =
                    isPenSlot(tool) || tool === 'highlighter' ? tool : 'pen0';
                  if (slot !== tool) pickTool(slot);
                  setPanel(slot);
                }}
              />
            ) : null
          }
        />
        {pencilToast ? (
          <PencilOnlyToast
            bottom={floatBase + (checkBarShown ? 88 : Spacing.lg)}
            onDismiss={hidePencilToast}
            onTurnOff={() => {
              setPencilToast(false);
              pens.update(prev => ({...prev, pencilOnly: false}));
            }}
          />
        ) : null}

        {smartPen.proposal ? (
          <SmartPenBar
            message={smartPen.proposal.question}
            acceptLabel={smartPen.proposal.accept}
            keepLabel="필기로 남기기"
            busy={false}
            onAccept={() => void smartPen.accept()}
            onKeep={smartPen.keepAsHandwriting}
            onDiscard={smartPen.discard}
          />
        ) : smartPen.canRetrySave ? (
          <SmartPenBar
            message={smartPen.notice ?? '필기를 저장하고 있어요.'}
            keepLabel="다시 저장"
            busy={false}
            onKeep={smartPen.retrySave}
            onDiscard={smartPen.discard}
          />
        ) : null}

        {checkBarShown ? (
          <RecognitionCheckBar
            total={uncertainQueue.length}
            position={checkPosition}
            where={checkedNote ? describeNote(checkedNote) : ''}
            bottom={Spacing.lg + floatBase}
            onStart={() => checkAt(0)}
            onConfirmAll={() => setConfirmAllOpen(true)}
            onConfirm={() => {
              if (!checkedNote) return;
              void editor.confirmMany(
                `${describeNote(checkedNote)} 인식 확인`,
                [checkedNote],
              );
            }}
            onFix={() => {
              if (!checkedNote) return;
              setCorrectingNote(checkedNote.elementId);
              setCorrecting(checkedNote.measureId);
            }}
            onStep={delta =>
              checkAt(
                ((checkPosition ?? 0) + delta + uncertainQueue.length) %
                  uncertainQueue.length,
              )
            }
            onStop={() => setChecking(null)}
          />
        ) : null}

        {sheets.length > 1 ? (
          <ScrollPageBadge
            page={scrollPage.page}
            pageCount={sheets.length}
            // Above the check bar when it is there.
            bottom={floatBase + (checkBarShown ? 88 : Spacing.lg)}
          />
        ) : null}

        <ZoomBadge
          zoom={zoom}
          pinchScale={pinchScale}
          onReset={() => setZoom(1)}
          raised={dockSide === 'bottom'}
        />
      </View>

      {correcting ? (
        <CorrectionDialog
          key={`${correcting}-${correctingNote ?? ''}`}
          visible
          title={`${measureById.get(correcting)?.displayNumber ?? ''}마디`}
          notes={editor.elements
            .filter(e => e.measureId === correcting && e.elementType === 'NOTE')
            .sort((a, b) => a.beatOffset - b.beatOffset)}
          initialElementId={correctingNote}
          busy={false}
          error={null}
          onApply={(before, patch, label) =>
            void editor.correctElement(label, before, patch)
          }
          onClose={() => {
            setCorrecting(null);
            setCorrectingNote(undefined);
          }}
        />
      ) : null}

      {tool === 'smartPen' && (smartPen.notice || smartPenHint) ? (
        <View style={styles.footer}>
          <AppText variant="caption" accessibilityLiveRegion="polite">
            {smartPen.notice ??
              '보표 바로 아래에 p, mf, sfz 같은 셈여림이나 < > 를 쓰면 읽은 결과를 보여 주고, 확인하면 기호로 넣어요. 넣은 기호는 덮어 그려 지우고, 마디에 크게 X를 쳐 연습에서 제외하고, 제외한 마디에 다시 X를 치면 되돌려요.'}
          </AppText>
        </View>
      ) : null}

      {saveReminderOpen ? (
        <Dialog
          visible
          title={`확인 안 한 음표가 ${uncertainEverywhere.length}개 있어요`}
          onClose={() => setSaveReminderOpen(false)}
          width={440}
          footer={
            <>
              <Button
                label="그래도 저장"
                size="lg"
                onPress={() => {
                  setSaveReminderOpen(false);
                  setSaveOpen(true);
                }}
              />
              <Button
                label="확인하기"
                variant="primary"
                size="lg"
                onPress={() => {
                  setSaveReminderOpen(false);
                  if (uncertainQueue.length > 0) {
                    checkAt(0);
                    return;
                  }
                  // All of them are in another part: open that part.
                  const first = uncertainEverywhere[0];
                  const part = buffer.measures.find(
                    m => m.measureId === first?.measureId,
                  )?.scorePartId;
                  if (part) onPartChange(part);
                }}
              />
            </>
          }
        >
          <AppText>
            인식이 불확실한 음표에 ? 표시가 있어요. 잘못 인식된 음표가 있으면
            연습할 때 판정도 틀릴 수 있어요.
          </AppText>
        </Dialog>
      ) : null}
      {confirmAllOpen ? (
        <ConfirmDialog
          title={`불확실한 음표 ${uncertainQueue.length}개를 모두 맞다고 할까요?`}
          body="인식된 음높이와 길이를 그대로 두고 확인한 것으로 표시해요. 틀린 음표가 있으면 '하나씩 확인'으로 먼저 고쳐 주세요."
          confirmLabel="모두 맞아요"
          onClose={() => setConfirmAllOpen(false)}
          onConfirm={async () => {
            await editor.confirmMany(
              `불확실한 음표 ${uncertainQueue.length}개 인식 확인`,
              editor.elements.filter(e => e.recognitionStatus === 'UNCERTAIN'),
            );
            setConfirmAllOpen(false);
          }}
        />
      ) : null}
      {discardOpen ? (
        <ConfirmDialog
          title="이 악보를 버릴까요?"
          body="아직 한 번도 저장하지 않은 악보예요. 버리면 이 악보는 목록에서 사라지고, 다시 쓰려면 원본을 새로 올려야 해요."
          confirmLabel="악보 버리기"
          destructive
          describeError={error =>
            errorMessage(error, {
              byCode: {NOT_DRAFT: '이미 저장했거나 버린 악보예요.'},
              byStatus: {403: '이 악보를 버릴 권한이 없어요.'},
            })
          }
          onClose={() => setDiscardOpen(false)}
          onConfirm={async () => {
            await discardDraft(version.versionId);
            await onFinished();
            setDiscardOpen(false);
            onLeave(() => router.replace(Routes.scores));
          }}
        />
      ) : null}
      {saveOpen ? (
        <SaveDialog
          visible
          onClose={() => setSaveOpen(false)}
          versionId={version.versionId}
          baseVersionStatus={firstVersion ? 'DRAFT' : 'ACTIVE'}
          groupId={score.groupId}
          group={group}
          memberCount={memberCount}
          changes={changes}
          edits={editor.edits}
          // Saved on the server: drop the device copy now, not when the dialog closes, so
          // the app closing in between cannot offer the same edits again.
          onSaveSucceeded={() => void onFinished()}
          onSaved={next => {
            setSaveOpen(false);
            // Saved on the server: the copy on the device is done with.
            void onFinished().then(() => {
              if (next === 'list') onLeave(() => router.replace(Routes.scores));
              else onReload();
            });
          }}
          onOpenLatest={() => {
            setSaveOpen(false);
            void onFinished().then(onReload);
          }}
        />
      ) : null}
    </View>
  );
}

/** 저장 with the number of unsaved edits beside it, in place of a separate list. */
function SaveButton({
  count,
  disabled,
  onPress,
}: {
  count: number;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`저장, 저장 안 한 편집 ${count}건`}
      accessibilityState={{disabled}}
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [
        styles.saveButton,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <AppText style={styles.saveText}>저장</AppText>
      {count > 0 ? (
        <View style={styles.saveCount}>
          <AppText style={styles.saveCountText}>{count}</AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

/** 내 메모 saves as you write: ✓ 저장됨 · 저장 중 · could not save, with 다시 저장. */
function MyNotesStatus({notes}: {notes: ReturnType<typeof usePrivateNotes>}) {
  if (notes.status === 'failed') {
    return (
      <View style={styles.myStatus} accessibilityLiveRegion="polite">
        <AppText variant="caption" style={styles.myStatusError}>
          {notes.error ?? '메모를 저장하지 못했어요.'}
        </AppText>
        <Button label="다시 저장" size="sm" onPress={notes.retry} />
      </View>
    );
  }
  const saving = notes.status === 'saving';
  return (
    <View style={styles.myStatus} accessibilityLiveRegion="polite">
      {saving ? null : (
        <Icon name="check" size={14} color={Colors.textSecondary} />
      )}
      <AppText variant="caption" style={styles.myStatusText}>
        {saving ? '저장 중…' : '저장됨'}
      </AppText>
    </View>
  );
}

/** "150%" while pinching; when zoomed, tapping it goes back to fit width. */
function ZoomBadge({
  zoom,
  pinchScale,
  onReset,
  raised,
}: {
  zoom: number;
  pinchScale: Animated.Value;
  onReset: () => void;
  raised: boolean;
}) {
  const [live, setLive] = useState<number | null>(null);
  useEffect(() => {
    const id = pinchScale.addListener(({value}) =>
      setLive(value === 1 ? null : value),
    );
    return () => pinchScale.removeListener(id);
  }, [pinchScale]);
  const percent = Math.round(zoom * (live ?? 1) * 100);
  if (live === null && zoom === 1) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`확대 ${percent}%, 눌러서 화면 폭에 맞추기`}
      disabled={live !== null}
      onPress={onReset}
      style={[styles.zoomBadge, raised && styles.zoomBadgeRaised]}
    >
      <AppText style={styles.zoomText}>{percent}%</AppText>
      {live === null ? (
        <AppText style={styles.zoomHint}>· 폭 맞춤</AppText>
      ) : null}
    </Pressable>
  );
}

function IconButton({
  name,
  label,
  onPress,
  disabled = false,
  selected,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** A toggle: drawn dark while on. */
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{disabled, selected}}
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [
        styles.iconButton,
        selected && styles.iconButtonOn,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Icon name={name} color={selected ? Colors.onPrimary : undefined} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  iconButtonOn: {backgroundColor: Colors.primary},
  root: {flex: 1, backgroundColor: Colors.background},
  flex: {flex: 1},
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 60,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  title: {flexShrink: 1, fontSize: 18, lineHeight: 24, fontWeight: '700'},
  myStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: Spacing.sm,
    flexShrink: 1,
  },
  // Same width for 저장 and 저장됨, so switching 내 메모 moves nothing beside it.
  saveSlot: {minWidth: 92, alignItems: 'flex-end', flexShrink: 1},
  myStatusText: {color: Colors.textSecondary},
  saveButton: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: Colors.text,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  saveText: {color: Colors.onPrimary, fontSize: 14, fontWeight: '700'},
  saveCount: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: Colors.onPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveCountText: {fontSize: 12, fontWeight: '700', color: Colors.text},
  myStatusError: {fontWeight: '700', color: Colors.text, flexShrink: 1},
  canvas: {flex: 1, backgroundColor: Colors.sidebar},
  // 내 메모: a darker desk and a dashed frame, so it is clear these notes are only mine.
  canvasMine: {
    backgroundColor: '#E2E2E6',
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#9A9AA0',
  },
  faded: {opacity: 0.35},
  // Where a memo is about to be written: as tall as its letters will be.
  memoBoxPreview: {
    position: 'absolute',
    width: 120,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.text,
    borderRadius: 4,
  },
  canvasContent: {
    padding: Spacing.xl,
    justifyContent: 'center',
  },
  pages: {gap: Spacing.xl, alignItems: 'center', transformOrigin: 'top'},
  zoomBadge: {
    position: 'absolute',
    right: Spacing.lg,
    bottom: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(17,17,17,0.82)',
  },
  zoomBadgeRaised: {bottom: 84},
  zoomText: {
    color: Colors.onPrimary,
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  zoomHint: {color: Colors.onPrimary, fontSize: 13},
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {opacity: 0.35},
  pressed: {opacity: 0.7},
  footer: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
  },
});
