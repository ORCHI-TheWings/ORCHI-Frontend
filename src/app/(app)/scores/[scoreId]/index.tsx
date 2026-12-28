import {router, useLocalSearchParams} from 'expo-router';
import {useCallback, useMemo, useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import type {Schemas} from '@/api/client';
import {ApiError, errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {StrokeLayer} from '@/components/editor/stroke-layer';
import {MemoLayer} from '@/components/score/memo-layer';
import {OriginalPager} from '@/components/score/original-pager';
import {OriginalPages} from '@/components/score/original-pages';
import {NoteFilterMenu} from '@/components/score/note-filter';
import {ScoreSubBar} from '@/components/score/score-sub-bar';
import {PdfExportDialog} from '@/components/score/pdf-export-dialog';
import {Button} from '@/components/ui/button';
import {Select} from '@/components/ui/controls';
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
  loadPartPages,
} from '@/data/scores';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';
import {
  hasBothNoteKinds,
  type NoteFilter,
  passesNoteFilter,
  type Memo,
  onPart,
  onSheet,
  readMemo,
  readStroke,
  type Stroke,
} from '@/score/annotations';
import {
  measureBoxes,
  measureRanges,
  otherPartsPages,
  sheetsOfPart,
  staffGapOf,
} from '@/score/sheets';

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
  const [annotations, files, partPages] = version
    ? await Promise.all([
        listAnnotations(version.versionId),
        listScoreFiles(version.versionId).catch(() => []),
        // Without them every photo shows on every part.
        loadPartPages(version.versionId, parts).catch(() => ({})),
      ])
    : [[], [], {}];
  return {score, version, parts, annotations, files, partPages};
}

/**
 * Score viewer (SCORE-003): the current version of a score, as the uploaded original pages
 * with the notes written over them, one page at a time, turned sideways.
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
  files,
  partPages,
  onReloadFiles,
  canEdit,
}: Omit<Awaited<ReturnType<typeof loadViewer>>, 'version'> & {
  version: Schemas['ScoreVersion'];
  partId: string;
  onPartChange: (id: string) => void;
  measures: Schemas['Measure'][];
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
  const partName =
    parts.find(p => p.scorePartId === partId)?.partName ?? '파트';
  const partMeasureIds = useMemo(
    () => new Set(measures.map(m => m.measureId)),
    [measures],
  );
  // Everything is drawn on the uploaded pages: notes saved on the app's own drawn pages
  // (no file) are not shown.
  const sheets = useMemo(
    () => sheetsOfPart(files, measures, otherPartsPages(partPages, partId)),
    [files, measures, partPages, partId],
  );
  const boxes = useMemo(() => measureBoxes(measures), [measures]);
  const ranges = useMemo(() => measureRanges(boxes), [boxes]);
  const memos = useMemo(
    () =>
      visibleNotes
        .filter(a => !a.measureId || partMeasureIds.has(a.measureId))
        .map(readMemo)
        .filter((m): m is Memo => m?.at?.fileOrder !== undefined),
    [visibleNotes, partMeasureIds],
  );
  const strokes = useMemo(
    () =>
      visibleNotes
        .map(readStroke)
        .filter(
          (s): s is Stroke =>
            s !== null && s.fileOrder !== undefined && onPart(s, partId),
        ),
    [visibleNotes, partId],
  );
  // TODO(needs confirmation: ORCHI-Backend page pixel size): a PDF is shown as it is, with
  // nothing over it, until the app can learn the pixel size of its pages.
  const pdf = files.some(f => f.fileType === 'PDF');

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="뒤로"
          onPress={() =>
            router.canGoBack() ? router.back() : router.navigate(Routes.scores)
          }
          style={({pressed}) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Icon name="back" />
        </Pressable>
        <AppText style={styles.title} numberOfLines={1}>
          {score.title}
        </AppText>
        <View style={styles.flex} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="PDF로 내보내기"
          onPress={() => setPdfOpen(true)}
          style={({pressed}) => [styles.iconButton, pressed && styles.pressed]}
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
      {/* Same fixed row as the editor's: part ▾ stays put whatever the title's length. */}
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
        {showFilter ? (
          <NoteFilterMenu
            value={noteFilter}
            onChange={setNoteFilter}
            bothKinds={bothKinds}
          />
        ) : null}
      </ScoreSubBar>

      <View style={styles.canvas}>
        {pdf ? (
          <OriginalPages
            files={files}
            width={0}
            viewportHeight={0}
            onReload={onReloadFiles}
          />
        ) : sheets.length === 0 ? (
          <EmptyView
            title="원본 악보가 없어요"
            body="올린 사진이나 PDF가 여기에 보여요."
          />
        ) : (
          <OriginalPager
            sheets={sheets}
            ranges={ranges}
            onReload={onReloadFiles}
            renderOverlay={(sheet, frame) => (
              <>
                <StrokeLayer
                  width={frame.width}
                  height={frame.height}
                  strokes={strokes.filter(st => onSheet(st, sheet))}
                  drawTool={null}
                  onStrokeEnd={() => {}}
                />
                <MemoLayer
                  memos={memos.filter(m => onSheet(m.at, sheet))}
                  width={frame.width}
                  gap={
                    (staffGapOf(boxes, sheet.key) ?? frame.width / 140) *
                    frame.scale
                  }
                />
              </>
            )}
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
  // Same as the editor's header.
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
  shrink: {flexShrink: 1},
  canvas: {flex: 1, backgroundColor: Colors.sidebar},
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {opacity: 0.7},
});
