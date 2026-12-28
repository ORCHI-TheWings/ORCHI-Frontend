import {router, useLocalSearchParams} from 'expo-router';
import {useCallback, useMemo, useState} from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import type {Schemas} from '@/api/client';
import {ApiError, errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {OriginalPages} from '@/components/score/original-pages';
import {NoteFilterMenu} from '@/components/score/note-filter';
import {ScorePager} from '@/components/score/score-pager';
import {PdfExportDialog} from '@/components/score/pdf-export-dialog';
import {Button} from '@/components/ui/button';
import {PartTabs} from '@/components/ui/controls';
import {Icon} from '@/components/ui/icon';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenHeader,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Radius, Spacing} from '@/constants/theme';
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
  hasBothNoteKinds,
  type NoteFilter,
  passesNoteFilter,
  type Memo,
  readMemo,
  onPart,
  readStroke,
  readSymbol,
  type Stroke,
} from '@/score/annotations';
import {placedSymbolOf, type PlacedSymbol} from '@/score/notation';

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
 * Score viewer (SCORE-003): the current version of a score with its notes, one page at a
 * time, turned sideways. Pages keep the editor's layout so strokes drawn per page land in
 * the same place.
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
  const canEdit = !!groupId && !managed.loading && !!managed.data?.has(groupId);
  const {reload: reloadScore} = base;
  const {reload: reloadManaged} = managed;
  const reloadBase = useCallback(() => {
    reloadScore();
    reloadManaged();
  }, [reloadScore, reloadManaged]);
  // Back from 편집: the score may have a new version (or its first), so read it again too.
  useReloadOnFocus(reloadBase);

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
          title="아직 저장하지 않은 악보예요"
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
  // A reload on focus keeps the page up until the new answer arrives.
  if (
    (base.loading && !base.data) ||
    (base.data && notation.loading && !notation.data)
  ) {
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
  // 필기 ▾ menu (#41): 모두 보기 · 숨기기 whenever there are notes, plus 내/공유 필기만 when
  // both kinds are there.
  const [noteFilter, setNoteFilter] = useState<NoteFilter>('ALL');
  const showFilter = annotations.length > 0;
  const bothKinds = hasBothNoteKinds(annotations);
  const visibleNotes = useMemo(
    () => annotations.filter(a => passesNoteFilter(a, noteFilter)),
    [annotations, noteFilter],
  );
  const [pdfOpen, setPdfOpen] = useState(false);
  // Without recognized measures (still reading, or reading failed) the originals are all
  // there is to show.
  const [mode, setMode] = useState<'score' | 'original'>(
    measures.length === 0 && files.length > 0 ? 'original' : 'score',
  );
  const [canvasWidth, setCanvasWidth] = useState(0);
  const [canvasHeight, setCanvasHeight] = useState(0);
  const partMeasureIds = useMemo(
    () => new Set(measures.map(m => m.measureId)),
    [measures],
  );
  const {marks, placedMemos} = useMemo(() => {
    const result: Record<string, {symbols: PlacedSymbol[]; memos: Memo[]}> = {};
    // Memos written where the page was tapped; older ones sit above their measure.
    const placed: Memo[] = [];
    const entry = (measureId: string) =>
      (result[measureId] ??= {symbols: [], memos: []});
    for (const element of elements) {
      const placed = placedSymbolOf(element);
      if (placed) entry(element.measureId).symbols.push(placed);
    }
    for (const annotation of visibleNotes) {
      if (!annotation.measureId || !partMeasureIds.has(annotation.measureId))
        continue;
      const symbol = readSymbol(annotation);
      if (symbol) entry(annotation.measureId).symbols.push({symbol});
      const memo = readMemo(annotation);
      if (memo?.at) placed.push(memo);
      else if (memo) entry(annotation.measureId).memos.push(memo);
    }
    return {marks: result, placedMemos: placed};
  }, [elements, visibleNotes, partMeasureIds]);
  const strokes = useMemo(
    () =>
      visibleNotes
        .map(readStroke)
        .filter((s): s is Stroke => s !== null && onPart(s, partId)),
    [visibleNotes, partId],
  );

  const fitWidth = Math.min(Math.max(canvasWidth - Spacing.xl * 2, 280), 760);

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
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="PDF로 내보내기"
              onPress={() => setPdfOpen(true)}
              style={({pressed}) => [
                styles.iconButton,
                pressed && styles.pressed,
              ]}
            >
              <Icon name="export" />
            </Pressable>
            {/* Practice starts from the 연습 tab, not from the viewer. */}
            {canEdit ? (
              <Button
                label="편집"
                onPress={() => router.push(Routes.scoreEditor(score.scoreId))}
              />
            ) : null}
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
            showFilter ? (
              <NoteFilterMenu
                value={noteFilter}
                onChange={setNoteFilter}
                bothKinds={bothKinds}
              />
            ) : null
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
          <ScorePager
            measures={measures}
            elements={elements}
            marks={marks}
            strokes={strokes}
            memos={placedMemos}
          />
        )}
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
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {opacity: 0.7},
});
