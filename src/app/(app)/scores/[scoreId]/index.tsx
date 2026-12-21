import {router, useLocalSearchParams} from 'expo-router';
import {useEffect, useMemo, useState} from 'react';
import {
  Animated,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {GestureDetector, usePinchGesture} from 'react-native-gesture-handler';

import type {Schemas} from '@/api/client';
import {ApiError, errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {StrokeLayer} from '@/components/editor/stroke-layer';
import {OriginalPages} from '@/components/score/original-pages';
import {layoutScore, ScorePage, tempoText} from '@/components/score/score-page';
import {PdfExportDialog} from '@/components/score/pdf-export-dialog';
import {Button} from '@/components/ui/button';
import {PartTabs, SwitchToggle} from '@/components/ui/controls';
import {Icon} from '@/components/ui/icon';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenHeader,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {
  Colors,
  Radius,
  Spacing,
  WIDE_LAYOUT_MIN_WIDTH,
} from '@/constants/theme';
import {listAnnotations, manageableScoreGroups} from '@/data/editor';
import {
  getActiveVersion,
  getScore,
  listScoreFiles,
  listScoreParts,
  loadPartNotation,
} from '@/data/scores';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';
import {formatRelativeDay} from '@/lib/format';
import {
  readMemo,
  readStroke,
  readSymbol,
  type Stroke,
} from '@/score/annotations';
import {symbolOf, type DynamicSymbol} from '@/score/notation';

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;
const clampZoom = (value: number) =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));

async function loadViewer(scoreId: string) {
  const [score, version, parts] = await Promise.all([
    getScore(scoreId),
    getActiveVersion(scoreId).catch((error: unknown) => {
      // Uploaded but not published yet: only the draft exists.
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }),
    listScoreParts(scoreId),
  ]);
  const [annotations, files] = version
    ? await Promise.all([
        listAnnotations(version.versionId),
        listScoreFiles(version.versionId).catch(() => []),
      ])
    : [[], []];
  return {score, version, parts, annotations, files};
}

/**
 * Score viewer (SCORE-003): the current version of a score with its notes, on one sheet
 * scrolled top to bottom. Pages keep the editor's layout so strokes drawn per page land
 * in the same place, but they are stacked without gaps or page numbers.
 * Opens from the score lists; practice and editing start from here.
 */
export default function ScoreViewerScreen() {
  const {scoreId} = useLocalSearchParams<{scoreId: string}>();
  const user = useCurrentUser();
  const base = useAsync(scoreId ? `viewer|${scoreId}` : null, () =>
    loadViewer(scoreId ?? ''),
  );
  const [partId, setPartId] = useState<string | undefined>();
  const selectedPartId = partId ?? base.data?.parts[0]?.scorePartId;
  const notation = useAsync(
    base.data?.version && selectedPartId
      ? `viewer-notation|${base.data.version.versionId}|${selectedPartId}`
      : null,
    () =>
      loadPartNotation(
        base.data?.version?.versionId ?? '',
        selectedPartId ?? '',
      ),
  );
  // 편집 only for a MANAGER of the score's group; hidden while unknown, while rechecking (focus,
  // retry) or on failure (the server still checks).
  const groupId = base.data?.score.groupId;
  const managed = useAsync(
    groupId ? `viewer-manager|${user.userId}|${groupId}` : null,
    () => manageableScoreGroups(user.userId, [groupId ?? '']),
  );
  useReloadOnFocus(managed.reload);
  const canEdit = !!groupId && !managed.loading && !!managed.data?.has(groupId);
  const reloadBase = () => {
    base.reload();
    managed.reload();
  };

  if (base.data && !base.data.version) {
    const {score} = base.data;
    return (
      <>
        <ScreenHeader
          title={score.title}
          onBack={() =>
            router.canGoBack() ? router.back() : router.navigate(Routes.scores)
          }
        />
        <EmptyView
          title="아직 배포하지 않은 악보예요"
          action={
            canEdit ? (
              <Button
                label="편집기에서 확인"
                variant="primary"
                onPress={() => router.push(Routes.scoreEditor(score.scoreId))}
              />
            ) : undefined
          }
        />
      </>
    );
  }
  if (base.loading || (base.data && notation.loading && !notation.data)) {
    return <LoadingView />;
  }
  if (base.error || notation.error || !base.data?.version || !notation.data) {
    return (
      <ErrorView
        message={errorMessage(base.error ?? notation.error)}
        onRetry={() => {
          base.reload();
          notation.reload();
          managed.reload();
        }}
      />
    );
  }
  return (
    <Viewer
      {...base.data}
      version={base.data.version}
      partId={selectedPartId ?? ''}
      onPartChange={setPartId}
      measures={notation.data.measures}
      elements={notation.data.elements}
      onReloadFiles={reloadBase}
      canEdit={canEdit}
    />
  );
}

function Viewer({
  score,
  version,
  parts,
  annotations,
  partId,
  onPartChange,
  measures,
  elements,
  files,
  onReloadFiles,
  canEdit,
}: Omit<Awaited<ReturnType<typeof loadViewer>>, 'version'> & {
  version: Schemas['ScoreVersion'];
  partId: string;
  onPartChange: (id: string) => void;
  measures: Schemas['Measure'][];
  elements: Schemas['MusicElement'][];
  onReloadFiles: () => void;
  canEdit: boolean;
}) {
  const [showNotes, setShowNotes] = useState(true);
  const [pdfOpen, setPdfOpen] = useState(false);
  // Without recognized measures (still reading, or reading failed) the originals are all
  // there is to show.
  const [mode, setMode] = useState<'score' | 'original'>(
    measures.length === 0 && files.length > 0 ? 'original' : 'score',
  );
  const [canvasWidth, setCanvasWidth] = useState(0);
  const [canvasHeight, setCanvasHeight] = useState(0);
  const [pageHeights, setPageHeights] = useState<Record<number, number>>({});
  const [zoom, setZoom] = useState(1);
  const [pinchScale] = useState(() => new Animated.Value(1));

  const wideCanvas = canvasWidth >= WIDE_LAYOUT_MIN_WIDTH - 120;
  const layout = useMemo(
    () =>
      layoutScore(measures, elements, {
        perSystem: wideCanvas ? 4 : 2,
        systemsPerPage: 8,
      }),
    [measures, elements, wideCanvas],
  );
  const partMeasureIds = useMemo(
    () => new Set(measures.map(m => m.measureId)),
    [measures],
  );
  const marks = useMemo(() => {
    const result: Record<string, {symbols: DynamicSymbol[]; memos: string[]}> =
      {};
    const entry = (measureId: string) =>
      (result[measureId] ??= {symbols: [], memos: []});
    for (const element of elements) {
      const symbol = symbolOf(element);
      if (symbol) entry(element.measureId).symbols.push(symbol);
    }
    if (showNotes) {
      for (const annotation of annotations) {
        if (!annotation.measureId || !partMeasureIds.has(annotation.measureId))
          continue;
        const symbol = readSymbol(annotation);
        if (symbol) entry(annotation.measureId).symbols.push(symbol);
        const memo = readMemo(annotation);
        if (memo) entry(annotation.measureId).memos.push(memo);
      }
    }
    return result;
  }, [elements, annotations, showNotes, partMeasureIds]);
  const strokes = useMemo(
    () => annotations.map(readStroke).filter((s): s is Stroke => s !== null),
    [annotations],
  );

  const fitWidth = Math.min(Math.max(canvasWidth - Spacing.xl * 2, 280), 760);
  const pageWidth = fitWidth * zoom;
  const gap = (wideCanvas ? 7 : 5) * zoom;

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

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.titleRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="뒤로"
              onPress={() =>
                router.canGoBack()
                  ? router.back()
                  : router.navigate(Routes.scores)
              }
              style={({pressed}) => [
                styles.iconButton,
                pressed && styles.pressed,
              ]}
            >
              <Icon name="back" />
            </Pressable>
            <View style={styles.titleText}>
              <AppText style={styles.title} numberOfLines={1}>
                {score.title}
              </AppText>
              <AppText variant="caption" numberOfLines={1}>
                {formatRelativeDay(version.createdAt)} 업데이트
              </AppText>
            </View>
          </View>
          <View style={styles.actions}>
            <Button label="PDF" onPress={() => setPdfOpen(true)} />
            {canEdit ? (
              <Button
                label="편집"
                onPress={() => router.push(Routes.scoreEditor(score.scoreId))}
              />
            ) : null}
            <Button
              label="연습하기"
              variant="primary"
              onPress={() =>
                router.push(
                  Routes.practiceSetup({scoreId: score.scoreId, partId}),
                )
              }
            />
          </View>
        </View>
        <View style={styles.headerRow}>
          <View style={styles.tabsRow}>
            {files.length > 0 ? (
              <PartTabs
                accessibilityLabel="보기"
                options={[
                  {value: 'score', label: '인식된 악보'},
                  {value: 'original', label: '원본'},
                ]}
                value={mode}
                onChange={setMode}
              />
            ) : null}
            {mode === 'score' ? (
              <PartTabs
                accessibilityLabel="파트"
                options={parts.map(p => ({
                  value: p.scorePartId,
                  label: p.partName,
                }))}
                value={partId}
                onChange={onPartChange}
              />
            ) : null}
          </View>
          {mode === 'score' ? (
            <SwitchToggle
              label="필기 보기"
              value={showNotes}
              onChange={setShowNotes}
            />
          ) : (
            <AppText variant="caption">
              올린 원본 그대로예요 ·{' '}
              {files.length > 1 ? `${files.length}쪽` : '1개'}
            </AppText>
          )}
        </View>
      </View>

      <View
        style={styles.canvas}
        onLayout={(event: LayoutChangeEvent) => {
          setCanvasWidth(event.nativeEvent.layout.width);
          setCanvasHeight(event.nativeEvent.layout.height);
        }}
      >
        {mode === 'original' ? (
          <ScrollView contentContainerStyle={styles.canvasContent}>
            {canvasWidth > 0 ? (
              <OriginalPages
                files={files}
                width={fitWidth}
                viewportHeight={canvasHeight}
                onReload={onReloadFiles}
              />
            ) : null}
          </ScrollView>
        ) : measures.length === 0 ? (
          <EmptyView
            title="아직 인식된 마디가 없어요"
            body="악보 읽기가 끝나면 여기에 보여요."
          />
        ) : (
          <GestureDetector gesture={pinch}>
            <ScrollView style={styles.flex}>
              <ScrollView
                horizontal
                contentContainerStyle={[
                  styles.canvasContent,
                  {minWidth: canvasWidth},
                ]}
              >
                <Animated.View
                  style={[styles.pages, {transform: [{scale: pinchScale}]}]}
                >
                  {canvasWidth > 0
                    ? layout.pages.map((systems, pageIndex) => (
                        <View
                          key={systems[0]?.[0]?.measure.measureId ?? pageIndex}
                          // Overlap the previous page's bottom padding so the seam is
                          // as tall as one page padding, not two.
                          style={
                            pageIndex > 0
                              ? {marginTop: -Math.max(12, pageWidth * 0.05)}
                              : undefined
                          }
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
                            tempo={pageIndex === 0 ? tempoText(elements) : null}
                            systems={systems}
                            width={pageWidth}
                            gap={gap}
                            seamless
                            marks={marks}
                          />
                          {showNotes && pageHeights[pageIndex] ? (
                            <StrokeLayer
                              width={pageWidth}
                              height={pageHeights[pageIndex]}
                              strokes={strokes.filter(
                                s => s.page === pageIndex,
                              )}
                              drawTool={null}
                              onStrokeEnd={() => {}}
                            />
                          ) : null}
                        </View>
                      ))
                    : null}
                </Animated.View>
              </ScrollView>
            </ScrollView>
          </GestureDetector>
        )}
        {mode === 'score' ? (
          <ZoomBadge
            zoom={zoom}
            pinchScale={pinchScale}
            onReset={() => setZoom(1)}
          />
        ) : null}
      </View>
      <PdfExportDialog
        visible={pdfOpen}
        onClose={() => setPdfOpen(false)}
        scoreTitle={score.title}
        version={version}
      />
    </View>
  );
}

/** "150%" while pinching; when zoomed, tapping it goes back to fit width. */
function ZoomBadge({
  zoom,
  pinchScale,
  onReset,
}: {
  zoom: number;
  pinchScale: Animated.Value;
  onReset: () => void;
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
      style={styles.zoomBadge}
    >
      <AppText style={styles.zoomText}>{percent}%</AppText>
      {live === null ? (
        <AppText style={styles.zoomHint}>· 폭 맞춤</AppText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexShrink: 1,
    minWidth: 0,
  },
  titleText: {flexShrink: 1, minWidth: 0},
  title: {fontSize: 18, lineHeight: 24, fontWeight: '700'},
  actions: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  tabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
    flexShrink: 1,
  },
  canvas: {flex: 1, backgroundColor: Colors.sidebar},
  canvasContent: {padding: Spacing.xl, justifyContent: 'center'},
  pages: {
    alignItems: 'center',
    transformOrigin: 'top',
    backgroundColor: Colors.background,
    borderRadius: 4,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: {width: 0, height: 1},
    elevation: 2,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {opacity: 0.7},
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
  zoomText: {
    color: Colors.onPrimary,
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  zoomHint: {color: Colors.onPrimary, fontSize: 13},
});
