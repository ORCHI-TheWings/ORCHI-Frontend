import {router, useLocalSearchParams} from 'expo-router';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {
  Animated,
  type LayoutChangeEvent,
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
import {PublishDialog} from '@/components/editor/publish-dialog';
import {StrokeLayer, strokeNear} from '@/components/editor/stroke-layer';
import {
  dockInset,
  ToolDock,
  type DockSide,
  type DockTool,
} from '@/components/editor/tool-dock';
import {NoteFilterMenu} from '@/components/score/note-filter';
import {layoutScore, ScorePage, tempoText} from '@/components/score/score-page';
import {Button} from '@/components/ui/button';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import {Chip, ErrorText, PartTabs} from '@/components/ui/controls';
import {Icon, type IconName} from '@/components/ui/icon';
import {ErrorView, LoadingView, ScreenHeader} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {
  Colors,
  JudgmentColors,
  Radius,
  Spacing,
  WIDE_LAYOUT_MIN_WIDTH,
} from '@/constants/theme';
import {
  discardDraft,
  groupMemberCount,
  findDraft,
  listAnnotations,
  startDraft,
  updateChangeSummary,
} from '@/data/editor';
import {groupNameOf} from '@/data/home';
import {getScore, listScoreParts, loadPartNotation} from '@/data/scores';
import {useAsync} from '@/hooks/use-async';
import {useDraftEditor} from '@/hooks/use-draft-editor';
import {
  hasBothNoteKinds,
  type NoteFilter,
  passesNoteFilter,
  readMemo,
  readStroke,
  readSymbol,
  strokeBody,
  type Stroke,
  type StrokeTool,
} from '@/score/annotations';
import {
  SYMBOL_LABELS,
  placedSymbolOf,
  type DynamicSymbol,
} from '@/score/notation';
import type {PenSymbol} from '@/score/pen/interpret';
import {CorrectionDialog} from '@/components/editor/correction-dialog';
import {SmartPenBar} from '@/components/editor/smart-pen-bar';
import {SmartPenLayer} from '@/components/editor/smart-pen-layer';
import type {NoteMark} from '@/components/score/staff-system';
import {useSmartPen} from '@/hooks/use-smart-pen';

type Tool =
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'text'
  | 'smartPen'
  | DynamicSymbol
  | 'excludeMeasure'
  | 'correct';

const TOOLS: DockTool<Tool>[] = [
  {key: 'pen', label: '펜', icon: 'pen'},
  {key: 'highlighter', label: '형광펜', icon: 'marker'},
  {key: 'eraser', label: '지우개', icon: 'eraser'},
  {key: 'text', label: '글자', icon: 'text', endsGroup: true},
  {key: 'smartPen', label: '악상 펜', icon: 'smartPen'},
  {key: 'p', label: '여리게 p', glyph: 'p'},
  {key: 'f', label: '세게 f', glyph: 'f'},
  // The two wedges and the accent all look like ">", so each gets a caption (#38).
  {key: 'crescendo', label: '크레센도', icon: 'crescendo', caption: 'cresc.'},
  {
    key: 'decrescendo',
    label: '데크레센도',
    icon: 'decrescendo',
    caption: 'decresc.',
  },
  {key: 'accent', label: '악센트', glyph: '>', caption: '악센트'},
  {
    key: 'staccato',
    label: '스타카토',
    glyph: '·',
    caption: '스타카토',
    endsGroup: true,
  },
  {key: 'excludeMeasure', label: '마디 제외', icon: 'exclude'},
  {key: 'correct', label: '인식 확인', icon: 'check'},
];

/** Pinch zoom range: half a page up to 4×, like common PDF and note apps. */
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;
const clampZoom = (value: number) =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));

// TODO(needs confirmation: plan.md 5.1 #21): where the tool bar sits is kept only while the
// app runs; there is no settings storage for it yet.
let lastDockSide: DockSide = 'left';

async function loadEditor(scoreId: string, userId: string) {
  const [score, parts, entry] = await Promise.all([
    getScore(scoreId),
    listScoreParts(scoreId),
    findDraft(scoreId, userId),
  ]);
  if (entry.kind !== 'draft') return {score, entry, editing: null};
  const {draft} = entry;
  const [groupName, memberCount, annotations] = await Promise.all([
    groupNameOf(score.groupId).catch(() => '그룹'),
    groupMemberCount(score.groupId).catch(() => null),
    listAnnotations(draft.versionId),
  ]);
  return {
    score,
    entry,
    editing: {score, parts, draft, groupName, memberCount, annotations},
  };
}

type EditorData = NonNullable<
  Awaited<ReturnType<typeof loadEditor>>['editing']
>;

export default function ScoreEditorScreen() {
  const {scoreId} = useLocalSearchParams<{scoreId: string}>();
  const user = useCurrentUser();
  const base = useAsync(
    scoreId ? `editor|${scoreId}|${user.userId}` : null,
    () => loadEditor(scoreId ?? '', user.userId),
  );
  const editing = base.data?.editing ?? null;
  const [partId, setPartId] = useState<string | undefined>();
  const selectedPartId = partId ?? editing?.parts[0]?.scorePartId;
  const notation = useAsync(
    editing && selectedPartId
      ? `editor-notation|${editing.draft.versionId}|${selectedPartId}`
      : null,
    () =>
      loadPartNotation(editing?.draft.versionId ?? '', selectedPartId ?? ''),
  );

  if (base.loading || (editing && notation.loading)) return <LoadingView />;
  if (base.data && !editing) {
    return (
      <EditorGate
        title={base.data.score.title}
        entry={base.data.entry}
        onStarted={base.reload}
      />
    );
  }
  if (
    base.error ||
    notation.error ||
    !editing ||
    !notation.data ||
    !selectedPartId
  ) {
    return (
      <ErrorView
        message={errorMessage(base.error ?? notation.error)}
        onRetry={() => {
          base.reload();
          notation.reload();
        }}
      />
    );
  }
  return (
    <Editor
      key={`${editing.draft.versionId}|${selectedPartId}`}
      {...editing}
      partId={selectedPartId}
      onPartChange={setPartId}
      measures={notation.data.measures}
      elements={notation.data.elements}
    />
  );
}

/**
 * Before editing: no draft yet (one is made only when the user starts), or another user's
 * draft is open (only its author can change it).
 */
function EditorGate({
  title,
  entry,
  onStarted,
}: {
  title: string;
  entry: Awaited<ReturnType<typeof findDraft>>;
  onStarted: () => void;
}) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const back = () =>
    router.canGoBack() ? router.back() : router.navigate(Routes.scores);

  const start = async () => {
    if (entry.kind !== 'start' || starting) return;
    setStarting(true);
    setError(null);
    try {
      await startDraft(entry.active.scoreId, entry.active.versionId);
      onStarted();
    } catch (e) {
      setError(errorMessage(e));
      setStarting(false);
    }
  };

  return (
    <View style={styles.root}>
      <ScreenHeader title={title} onBack={back} />
      {entry.kind === 'othersDraft' ? (
        <GateMessage
          title="다른 관리자가 편집 중이에요"
          body="한 악보에는 초안이 하나만 열려요. 그 초안이 배포되거나 버려진 뒤에 편집할 수 있어요."
          action={<Button label="돌아가기" onPress={back} />}
        />
      ) : (
        <GateMessage
          title="악보를 편집할까요?"
          body="편집을 시작하면 지금 악보를 바탕으로 초안이 만들어져요. 배포하기 전까지 구성원에게는 바뀐 내용이 보이지 않아요."
          action={
            <View style={styles.gateActions}>
              {error ? (
                <AppText style={styles.gateError}>{error}</AppText>
              ) : null}
              <Button
                label="편집 시작"
                variant="primary"
                onPress={() => void start()}
                loading={starting}
                disabled={starting}
              />
            </View>
          }
        />
      )}
    </View>
  );
}

/** The gate's question, centered on the empty editor screen. */
function GateMessage({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action: ReactNode;
}) {
  return (
    <View style={styles.gate}>
      <View style={styles.gateBox}>
        <AppText variant="heading" style={styles.gateText}>
          {title}
        </AppText>
        <AppText variant="caption" style={styles.gateText}>
          {body}
        </AppText>
        <View style={styles.gateAction}>{action}</View>
      </View>
    </View>
  );
}

function Editor({
  score,
  parts,
  draft,
  groupName,
  memberCount,
  annotations: initialAnnotations,
  partId,
  onPartChange,
  measures: initialMeasures,
  elements: initialElements,
}: EditorData & {
  partId: string;
  onPartChange: (id: string) => void;
  measures: Schemas['Measure'][];
  elements: Schemas['MusicElement'][];
}) {
  const me = useCurrentUser().userId;
  // Only the author may delete an annotation (api-spec §5.13, AUTHOR); a stroke added in
  // this session has no author yet and is mine.
  const isMine = (a: Schemas['Annotation']) => !a.authorId || a.authorId === me;
  const editor = useDraftEditor({
    versionId: draft.versionId,
    measures: initialMeasures,
    elements: initialElements,
    annotations: initialAnnotations,
  });
  const [tool, setTool] = useState<Tool | null>('pen');
  // 필기 ▾ menu (#41): 모두 보기 · 숨기기 whenever there are notes, plus 내/공유 필기만 when
  // both kinds are there (a draft holds shared notes only, so that part is rare here).
  const [noteFilter, setNoteFilter] = useState<NoteFilter>('ALL');
  const showFilter = editor.annotations.length > 0;
  // With no notes left (e.g. the last one undone) the menu is gone, so nothing may stay
  // hidden: the next stroke would vanish with no way to show it again.
  if (!showFilter && noteFilter !== 'ALL') setNoteFilter('ALL');
  const bothKinds = hasBothNoteKinds(editor.annotations);
  const visibleNotes = useMemo(
    () => editor.annotations.filter(a => passesNoteFilter(a, noteFilter)),
    [editor.annotations, noteFilter],
  );
  // New strokes are shared notes; with 내 필기만 they would vanish as they are drawn.
  const sharedHidden = noteFilter === 'MINE' || noteFilter === 'NONE';
  /** Picking a pen means drawing, so hidden notes come back into view. */
  const pickTool = (next: Tool | null) => {
    setTool(next);
    if ((next === 'pen' || next === 'highlighter') && sharedHidden) {
      setNoteFilter('ALL');
    }
  };
  // Where the text tool was tapped: an input opens there.
  const [memoAt, setMemoAt] = useState<{
    pageIndex: number;
    measureId: string;
    x: number;
    y: number;
  } | null>(null);
  const [canvasWidth, setCanvasWidth] = useState(0);
  const [pageHeights, setPageHeights] = useState<Record<number, number>>({});
  const [changesOpen, setChangesOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [summarySavedAt, setSummarySavedAt] = useState<Date | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [dockSide, setDockSide] = useState<DockSide>(lastDockSide);
  // 편집 도구 켜기/끄기, as in note apps: off hides the tool bar and leaves the score to
  // read and scroll; on brings back the tool last used.
  const [toolsOpen, setToolsOpen] = useState(true);
  const lastTool = useRef<Tool>('pen');
  const toggleTools = () => {
    if (toolsOpen) {
      if (tool) lastTool.current = tool;
      setTool(null);
      setMemoAt(null);
    } else {
      pickTool(lastTool.current);
    }
    setToolsOpen(!toolsOpen);
  };
  const [zoom, setZoom] = useState(1);
  // The measure whose recognized notes are being checked (인식 확인 tool).
  const [correcting, setCorrecting] = useState<string | null>(null);
  const [confirmAllOpen, setConfirmAllOpen] = useState(false);

  // Notes the recognizer was unsure of carry a "?" until checked (READ-008).
  const uncertainMarks = useMemo(() => {
    const result: Record<string, NoteMark> = {};
    for (const element of editor.elements) {
      if (element.recognitionStatus === 'UNCERTAIN') {
        result[element.elementId] = {kind: 'uncertain'};
      }
    }
    return result;
  }, [editor.elements]);
  const uncertainCount = Object.keys(uncertainMarks).length;

  const measureById = useMemo(
    () => new Map(editor.measures.map(m => [m.measureId, m])),
    [editor.measures],
  );
  const wideCanvas = canvasWidth >= WIDE_LAYOUT_MIN_WIDTH - 120;
  const layout = useMemo(
    () =>
      layoutScore(editor.measures, editor.elements, {
        perSystem: wideCanvas ? 4 : 2,
        systemsPerPage: 8,
      }),
    [editor.measures, editor.elements, wideCanvas],
  );

  // Marks drawn on the staff: evaluation symbols (elements) always, the rest when shown.
  const marks = useMemo(() => {
    const result: Record<string, {symbols: PenSymbol[]; memos: string[]}> = {};
    const entry = (measureId: string) =>
      (result[measureId] ??= {symbols: [], memos: []});
    for (const element of editor.elements) {
      const placed = placedSymbolOf(element);
      if (placed) entry(element.measureId).symbols.push({...placed, element});
    }
    for (const annotation of visibleNotes) {
      if (!annotation.measureId) continue;
      const symbol = readSymbol(annotation);
      if (symbol) entry(annotation.measureId).symbols.push({symbol});
      const memo = readMemo(annotation);
      if (memo) entry(annotation.measureId).memos.push(memo);
    }
    return result;
  }, [editor.elements, visibleNotes]);

  const strokes = useMemo(
    () => visibleNotes.map(readStroke).filter((s): s is Stroke => s !== null),
    [visibleNotes],
  );

  // 100% fits the page to the screen width; pinching re-lays the page out at the new size.
  const inset = dockInset(dockSide);
  const fitWidth = Math.min(
    Math.max(canvasWidth - Spacing.xl * 2 - inset.left - inset.right, 280),
    760,
  );
  const pageWidth = fitWidth * zoom;
  const gap = (wideCanvas ? 7 : 5) * zoom;
  const drawTool: StrokeTool | null =
    tool === 'pen' || tool === 'highlighter' ? tool : null;
  // One finger draws only while strokes can be drawn; with notes hidden it scrolls again.
  const canDraw = drawTool !== null && !sharedHidden;
  const symbolTool: DynamicSymbol | null =
    tool && tool in SYMBOL_LABELS ? (tool as DynamicSymbol) : null;
  // One finger draws with these tools, so the page does not scroll under it.
  const inkTool = canDraw || tool === 'smartPen';
  const smartPen = useSmartPen({
    editor,
    pages: layout.pages,
    symbols: marks,
    pageWidth,
    gap,
    // Saved handwriting is a shared note, so show shared notes again if they are hidden.
    onHandwritingSaved: () => {
      if (sharedHidden) setNoteFilter('ALL');
    },
  });

  const onMeasurePress = (
    pageIndex: number,
    measureId: string,
    location: {x: number; y: number},
  ) => {
    const measure = measureById.get(measureId);
    if (!measure) return;
    const where = `${measure.displayNumber}마디`;
    if (tool === 'correct') {
      setCorrecting(measureId);
      return;
    }
    if (tool === 'excludeMeasure') {
      editor.setExcluded(
        measure.isExcluded ? `${where} 다시 포함` : `${where} 제외`,
        measureId,
        !measure.isExcluded,
      );
      return;
    }
    if (tool === 'eraser') {
      const stroke = strokeNear(
        strokes.filter(s => s.page === pageIndex && isMine(s.annotation)),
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
      const notes = editor.annotations.filter(
        a => a.measureId === measureId && isMine(a),
      );
      const userSymbols = editor.elements.filter(
        e =>
          e.measureId === measureId &&
          e.elementType === 'SYMBOL' &&
          e.recognitionStatus === 'USER_ADDED',
      );
      if (notes.length + userSymbols.length > 0) {
        editor.removeMany(`${where} 지시 지우기`, {
          annotations: notes,
          elements: userSymbols,
        });
      }
      return;
    }
    if (tool === 'text') {
      setMemoAt({pageIndex, measureId, x: location.x, y: location.y});
      return;
    }
    if (symbolTool) {
      // One tap adds the symbol to the measure. It is added as an evaluation symbol, the
      // default of the former property panel (plan.md 5.1 #20).
      // TODO(needs confirmation: plan.md 5.1 #20): whether a symbol should count in
      // judgment or only be shown; the panel that let the user choose was removed.
      // TODO(needs confirmation: api-spec §5.12): beat position/duration of a symbol is
      // not specified; the whole measure is used.
      editor.addElement(
        `${where} ${SYMBOL_LABELS[symbolTool]} 추가`,
        measure.measureId,
        {
          elementType: 'SYMBOL',
          beatOffset: 0,
          duration: 4,
          valuePayload: {symbol: symbolTool},
          sourcePosition: {},
        },
      );
    }
  };

  const addMemo = (text: string) => {
    const measure = memoAt ? measureById.get(memoAt.measureId) : undefined;
    if (!measure) return;
    // Drafts can only hold SHARED annotations (plan.md 5.1 #19).
    editor.addAnnotation(`${measure.displayNumber}마디 메모 추가`, {
      measureId: measure.measureId,
      sourcePosition: {},
      annotationType: 'MEMO',
      contentPayload: {text},
      visibility: 'SHARED',
    });
    setMemoAt(null);
  };

  const saveDraft = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      // Every change is already saved by its own call; this stores the change list.
      await updateChangeSummary(draft.versionId, editor.changes.join('\n'));
      setSummarySavedAt(new Date());
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  const savedAt = [editor.savedAt, summarySavedAt]
    .filter((d): d is Date => d !== null)
    .sort((a, b) => b.getTime() - a.getTime())[0];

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
    enabled: inkTool,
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
        <View style={styles.headerRow}>
          <View style={styles.titleRow}>
            <IconButton
              name="back"
              label="악보 목록으로"
              onPress={() =>
                router.canGoBack()
                  ? router.back()
                  : router.navigate(Routes.scores)
              }
            />
            <AppText style={styles.title} numberOfLines={1}>
              {score.title}
            </AppText>
            {/* Decision #2: no version numbers. */}
            <Chip label="편집 초안" />
          </View>
          <View style={styles.actions}>
            {savedAt ? (
              <AppText variant="caption" style={styles.savedAt}>
                {formatClock(savedAt)} 저장됨
              </AppText>
            ) : null}
            <IconButton
              name="pen"
              label={toolsOpen ? '편집 도구 숨기기' : '편집 도구 보이기'}
              selected={toolsOpen}
              onPress={toggleTools}
            />
            <IconButton
              name="undo"
              label="되돌리기"
              onPress={editor.undo}
              disabled={!editor.canUndo || editor.busy}
            />
            <IconButton
              name="redo"
              label="다시 실행"
              onPress={editor.redo}
              disabled={!editor.canRedo || editor.busy}
            />
            <Button
              label="초안 버리기"
              variant="danger"
              onPress={() => setDiscardOpen(true)}
            />
            <Button label="초안 저장" onPress={saveDraft} loading={saving} />
            <Button
              label="배포"
              variant="primary"
              onPress={() => setPublishOpen(true)}
            />
          </View>
        </View>
        <View style={styles.headerRow}>
          <PartTabs
            accessibilityLabel="파트"
            options={parts.map(p => ({
              value: p.scorePartId,
              label: p.partName,
            }))}
            value={partId}
            onChange={onPartChange}
          />
          <View style={styles.headerRight}>
            {showFilter ? (
              <NoteFilterMenu
                value={noteFilter}
                onChange={setNoteFilter}
                bothKinds={bothKinds}
              />
            ) : null}
          </View>
        </View>
      </View>

      {uncertainCount > 0 ? (
        <View style={styles.uncertainBar} accessibilityLiveRegion="polite">
          <AppText style={[styles.uncertain, styles.flex]}>
            이 파트에 인식이 불확실한 음표가 {uncertainCount}개 있어요. 악보의 ?
            표시를 확인해 주세요.
          </AppText>
          <Button
            label="하나씩 확인"
            size="sm"
            disabled={editor.busy}
            onPress={() => {
              setTool('correct');
              const first = editor.elements.find(
                e => e.recognitionStatus === 'UNCERTAIN',
              );
              if (first) setCorrecting(first.measureId);
            }}
          />
          <Button
            label="모두 맞아요"
            size="sm"
            disabled={editor.busy}
            onPress={() => setConfirmAllOpen(true)}
          />
        </View>
      ) : null}

      <View
        style={styles.canvas}
        onLayout={(event: LayoutChangeEvent) =>
          setCanvasWidth(event.nativeEvent.layout.width)
        }
      >
        <GestureDetector gesture={canvasGesture}>
          <ScrollView
            ref={vScroll}
            style={styles.flex}
            scrollEnabled={!inkTool}
            scrollEventThrottle={16}
            onScroll={event => {
              offset.current.y = event.nativeEvent.contentOffset.y;
            }}
          >
            <ScrollView
              ref={hScroll}
              horizontal
              scrollEnabled={!inkTool}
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
                {canvasWidth > 0
                  ? layout.pages.map((systems, pageIndex) => (
                      <View
                        key={systems[0]?.[0]?.measure.measureId ?? pageIndex}
                        onLayout={(event: LayoutChangeEvent) => {
                          const height = event.nativeEvent.layout.height;
                          setPageHeights(prev =>
                            prev[pageIndex] === height
                              ? prev
                              : {...prev, [pageIndex]: height},
                          );
                        }}
                      >
                        <ScorePage
                          tempo={
                            pageIndex === 0 ? tempoText(editor.elements) : null
                          }
                          systems={systems}
                          width={pageWidth}
                          gap={gap}
                          pageNumber={pageIndex + 1}
                          marks={marks}
                          noteMarks={uncertainMarks}
                          selectedMeasureId={
                            memoAt?.measureId ?? correcting ?? null
                          }
                          onMeasurePress={(measureId, location) =>
                            onMeasurePress(pageIndex, measureId, location)
                          }
                          onSystemLayout={smartPen.onSystemLayout}
                        />
                        {!sharedHidden && pageHeights[pageIndex] ? (
                          <StrokeLayer
                            width={pageWidth}
                            height={pageHeights[pageIndex]}
                            strokes={strokes.filter(s => s.page === pageIndex)}
                            drawTool={drawTool}
                            onStrokeEnd={(points, strokeTool) =>
                              editor.addAnnotation(
                                strokeTool === 'pen'
                                  ? '펜 필기 추가'
                                  : '형광펜 표시 추가',
                                strokeBody(pageIndex, points, strokeTool),
                              )
                            }
                          />
                        ) : null}
                        {pageHeights[pageIndex] ? (
                          <SmartPenLayer
                            width={pageWidth}
                            height={pageHeights[pageIndex]}
                            active={tool === 'smartPen'}
                            paused={smartPen.waiting || editor.busy}
                            held={smartPen.heldStrokes(pageIndex)}
                            onInk={strokes =>
                              smartPen.onInk(pageIndex, strokes)
                            }
                          />
                        ) : null}
                        {memoAt?.pageIndex === pageIndex ? (
                          <MemoInput
                            key={`${memoAt.measureId}-${memoAt.x}-${memoAt.y}`}
                            x={memoAt.x}
                            y={memoAt.y}
                            pageWidth={pageWidth}
                            onSubmit={addMemo}
                            onClose={() => setMemoAt(null)}
                            busy={editor.busy}
                          />
                        ) : null}
                      </View>
                    ))
                  : null}
              </Animated.View>
            </ScrollView>
          </ScrollView>
        </GestureDetector>

        {toolsOpen ? (
          <ToolDock
            side={dockSide}
            onSideChange={side => {
              lastDockSide = side;
              setDockSide(side);
            }}
            tools={TOOLS}
            selected={tool}
            onSelect={key => {
              pickTool(tool === key ? null : key);
              setMemoAt(null);
            }}
          />
        ) : null}

        {smartPen.proposal ? (
          <SmartPenBar
            message={smartPen.proposal.question}
            acceptLabel={smartPen.proposal.accept}
            keepLabel="필기로 남기기"
            busy={editor.busy}
            onAccept={() => void smartPen.accept()}
            onKeep={smartPen.keepAsHandwriting}
            onDiscard={smartPen.discard}
          />
        ) : smartPen.canRetrySave ? (
          <SmartPenBar
            message={smartPen.notice ?? '필기를 저장하고 있어요.'}
            keepLabel="다시 저장"
            busy={editor.busy}
            onKeep={smartPen.retrySave}
            onDiscard={smartPen.discard}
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
          key={correcting}
          visible
          title={`${measureById.get(correcting)?.displayNumber ?? ''}마디`}
          notes={editor.elements
            .filter(e => e.measureId === correcting && e.elementType === 'NOTE')
            .sort((a, b) => a.beatOffset - b.beatOffset)}
          busy={editor.busy}
          error={editor.error}
          onApply={(before, patch, label) =>
            void editor.correctElement(label, before, patch)
          }
          onClose={() => setCorrecting(null)}
        />
      ) : null}

      <View style={styles.footer}>
        <ErrorText message={editor.error ?? saveError} />
        {tool === 'correct' ? (
          <AppText variant="caption">
            마디를 누르면 그 마디의 음높이와 길이를 확인하고 고칠 수 있어요.
          </AppText>
        ) : null}
        {tool === 'smartPen' ? (
          <AppText variant="caption" accessibilityLiveRegion="polite">
            {smartPen.notice ??
              '보표 바로 아래에 p, mf, sfz 같은 셈여림이나 < > 를 쓰면 읽은 결과를 보여 주고, 확인하면 기호로 넣어요. 넣은 기호는 덮어 그려 지우고, 마디에 크게 X를 쳐 연습에서 제외해요.'}
          </AppText>
        ) : null}
        {sharedHidden && drawTool ? (
          <AppText variant="caption">
            필기를 숨겨 둔 동안은 그릴 수 없어요. 필기 메뉴에서 &apos;모두
            보기&apos;를 고르면 다시 그릴 수 있어요.
          </AppText>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{expanded: changesOpen}}
          onPress={() => setChangesOpen(!changesOpen)}
          style={styles.changesToggle}
        >
          <AppText style={styles.changesText}>
            이번 초안 변경사항 {editor.changes.length}건
          </AppText>
          <Icon name={changesOpen ? 'down' : 'up'} size={18} />
        </Pressable>
        {changesOpen
          ? editor.changes.map((change, i) => (
              <AppText key={`${change}-${i}`} variant="caption">
                • {change}
              </AppText>
            ))
          : null}
      </View>

      {confirmAllOpen ? (
        <ConfirmDialog
          title={`불확실한 음표 ${uncertainCount}개를 모두 맞다고 할까요?`}
          body="인식된 음높이와 길이를 그대로 두고 확인한 것으로 표시해요. 틀린 음표가 있으면 '하나씩 확인'으로 먼저 고쳐 주세요."
          confirmLabel="모두 맞아요"
          onClose={() => setConfirmAllOpen(false)}
          onConfirm={async () => {
            const ok = await editor.confirmMany(
              `불확실한 음표 ${uncertainCount}개 인식 확인`,
              editor.elements.filter(e => e.recognitionStatus === 'UNCERTAIN'),
            );
            // Partway failures keep the dialog open; the notes already confirmed are in the
            // change list, so pressing again confirms only the rest.
            if (!ok) {
              throw new Error(
                '일부 음표를 확인하지 못했어요. 다시 누르면 남은 음표만 확인해요.',
              );
            }
            setConfirmAllOpen(false);
          }}
        />
      ) : null}
      {discardOpen ? (
        <ConfirmDialog
          title="이 초안을 버릴까요?"
          body={
            draft.baseVersionId
              ? '이번 초안에서 바꾼 마디·기호·필기가 모두 사라져요. 지금 배포된 악보는 그대로 남아요.'
              : '아직 한 번도 배포하지 않은 악보예요. 초안을 버리면 이 악보는 목록에서 사라지고, 다시 쓰려면 원본을 새로 올려야 해요.'
          }
          confirmLabel="초안 버리기"
          destructive
          describeError={error =>
            errorMessage(error, {
              byCode: {NOT_DRAFT: '이미 배포했거나 버린 초안이에요.'},
              byStatus: {403: '이 초안을 버릴 권한이 없어요.'},
            })
          }
          onClose={() => setDiscardOpen(false)}
          onConfirm={async () => {
            await discardDraft(draft.versionId);
            setDiscardOpen(false);
            router.replace(Routes.scores);
          }}
        />
      ) : null}
      {publishOpen ? (
        <PublishDialog
          visible
          onClose={() => setPublishOpen(false)}
          versionId={draft.versionId}
          groupId={score.groupId}
          groupName={groupName}
          memberCount={memberCount}
          changes={editor.changes}
          onPublished={() => {
            setPublishOpen(false);
            router.replace(Routes.scores);
          }}
        />
      ) : null}
    </View>
  );
}

function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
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
  gate: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  gateBox: {maxWidth: 440, alignItems: 'center', gap: Spacing.sm},
  gateText: {textAlign: 'center'},
  gateAction: {marginTop: Spacing.md},
  iconButtonOn: {backgroundColor: Colors.primary},
  gateActions: {alignItems: 'center', gap: Spacing.sm},
  gateError: {fontWeight: '700', textAlign: 'center'},
  root: {flex: 1, backgroundColor: Colors.background},
  flex: {flex: 1},
  header: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  headerRight: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.lg,
  },
  uncertainBar: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm,
    backgroundColor: '#FFF6DC',
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  uncertain: {
    fontSize: 14,
    fontWeight: '700',
    color: JudgmentColors.uncertain,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexShrink: 1,
    minWidth: 0,
  },
  title: {flexShrink: 1, fontSize: 18, lineHeight: 24, fontWeight: '700'},
  actions: {flexDirection: 'row', alignItems: 'center', gap: Spacing.xs},
  savedAt: {marginRight: Spacing.xs},
  canvas: {flex: 1, backgroundColor: Colors.sidebar},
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
  changesToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
  },
  changesText: {fontSize: 14, fontWeight: '700'},
});
