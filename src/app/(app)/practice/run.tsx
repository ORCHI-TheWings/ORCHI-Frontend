import {router, useLocalSearchParams} from 'expo-router';
import {useEffect, useMemo, useRef, useState} from 'react';
import {
  type LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {
  layoutScore,
  pageOfMeasure,
  ScorePage,
  tempoText,
} from '@/components/score/score-page';
import type {MeasureBadge} from '@/components/score/staff-system';
import {useShell} from '@/components/shell/app-shell';
import {Button} from '@/components/ui/button';
import {Chip, ErrorText, Segmented, TextField} from '@/components/ui/controls';
import {Dialog, ErrorView, LoadingView} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Spacing, WIDE_LAYOUT_MIN_WIDTH} from '@/constants/theme';
import {
  createPracticeRun,
  endPracticeSession,
  getPracticeSession,
} from '@/data/practice';
import {
  getScore,
  getScorePart,
  getVersion,
  listAccompanimentParts,
  listScoreParts,
  loadPartNotation,
} from '@/data/scores';
import {parseRangeSnapshot, toRangeSnapshot} from '@/data/snapshots';
import {useAsync} from '@/hooks/use-async';
import {
  BEATS_PER_MEASURE,
  usePracticeSimulation,
} from '@/hooks/use-practice-simulation';
import {nowIso} from '@/lib/format';
import {judgeMeasure} from '@/mocks/simulated-analyzer';
import {badgeFor} from '@/score/judgment';
import {
  elementsByMeasure,
  isRestMeasure,
  letterSections,
  sectionLetterAt,
  sortByPlayOrder,
} from '@/score/notation';

type FeedbackRequest = Schemas['ComprehensiveFeedbackCreateRequest'];

async function loadPractice(sessionId: string) {
  const session = await getPracticeSession(sessionId);
  const version = await getVersion(session.versionId);
  const [score, part, parts, notation, accompaniments] = await Promise.all([
    getScore(version.scoreId),
    getScorePart(session.scorePartId),
    listScoreParts(version.scoreId),
    loadPartNotation(session.versionId, session.scorePartId),
    listAccompanimentParts(session.versionId),
  ]);
  return {session, version, score, part, parts, notation, accompaniments};
}

export default function PracticeRunScreen() {
  const {sessionId} = useLocalSearchParams<{sessionId: string}>();
  const {data, error, loading, reload} = useAsync(
    sessionId ? `run|${sessionId}` : null,
    () => loadPractice(sessionId ?? ''),
  );

  if (loading) return <LoadingView />;
  if (error || !data) {
    return (
      <ErrorView
        message={errorMessage(error ?? new Error('missing session'))}
        onRetry={reload}
      />
    );
  }
  return <PracticeRun {...data} />;
}

function PracticeRun({
  session,
  score,
  part,
  parts,
  notation,
  accompaniments,
}: Awaited<ReturnType<typeof loadPractice>>) {
  const {wide, fullscreen, setFullscreen} = useShell();
  const [containerWidth, setContainerWidth] = useState(0);
  // Leave fullscreen when the practice screen goes away.
  useEffect(() => () => setFullscreen(false), [setFullscreen]);
  // TODO(needs confirmation: api-spec E-12): leaving without "종료" keeps the session
  // IN_PROGRESS; sending end(ABORTED) on the next launch is not implemented yet.

  const byMeasure = useMemo(
    () => elementsByMeasure(notation.elements),
    [notation.elements],
  );
  const sections = useMemo(
    () => letterSections(notation.measures, byMeasure),
    [notation.measures, byMeasure],
  );
  const range = parseRangeSnapshot(session.rangeSnapshot);

  // Measures to play: the range in play order, without excluded measures.
  const playList = useMemo(() => {
    const ordered = sortByPlayOrder(notation.measures);
    const startOrder =
      ordered.find(m => m.measureId === range?.startMeasureId)?.playOrder ??
      ordered[0]?.playOrder ??
      0;
    const endOrder =
      ordered.find(m => m.measureId === range?.endMeasureId)?.playOrder ??
      ordered[ordered.length - 1]?.playOrder ??
      0;
    return ordered.filter(
      m =>
        m.playOrder >= startOrder && m.playOrder <= endOrder && !m.isExcluded,
    );
  }, [notation.measures, range?.startMeasureId, range?.endMeasureId]);

  const layout = useMemo(
    () =>
      layoutScore(notation.measures, notation.elements, {
        perSystem: containerWidth >= WIDE_LAYOUT_MIN_WIDTH - 120 ? 4 : 2,
        systemsPerPage: 8,
      }),
    [notation.measures, notation.elements, containerWidth],
  );

  const [badges, setBadges] = useState<Record<string, MeasureBadge>>({});
  const [lastStatus, setLastStatus] = useState<string | null>(null);
  const currentRunFeedbacks = useRef<FeedbackRequest[]>([]);
  const runStartedAt = useRef<Date | null>(null);
  const savedRuns = useRef(new Set<number>());
  const pendingSaves = useRef<Promise<unknown>[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);

  const saveRun = (
    runNumber: number,
    feedbacks: FeedbackRequest[],
    startedAt: Date,
    endedAt: Date,
  ) => {
    if (savedRuns.current.has(runNumber) || feedbacks.length === 0) return;
    savedRuns.current.add(runNumber);
    const promise = createPracticeRun(session.sessionId, {
      runNumber,
      rangeSnapshot: toRangeSnapshot(
        range ?? {
          mode: 'ALL',
          startMeasureId: playList[0]?.measureId ?? '',
          endMeasureId: playList[playList.length - 1]?.measureId ?? '',
          loop: false,
        },
      ),
      startedAt: startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
      comprehensiveFeedbacks: feedbacks,
    }).catch((e: unknown) => {
      savedRuns.current.delete(runNumber);
      setSaveError(`${runNumber}회차를 저장하지 못했어요. ${errorMessage(e)}`);
    });
    pendingSaves.current.push(promise);
  };

  const simulation = usePracticeSimulation({
    measureCount: playList.length,
    bpm: session.bpm,
    loop: range?.loop ?? false,
    callbacks: {
      onMeasureDone: (index, runNumber) => {
        const measure = playList[index];
        if (!measure) return;
        if (!runStartedAt.current) runStartedAt.current = new Date();
        const previous = playList[index - 1];
        const results = judgeMeasure(
          measure,
          byMeasure.get(measure.measureId) ?? [],
          runNumber,
          previous
            ? isRestMeasure(byMeasure.get(previous.measureId) ?? [])
            : false,
        );
        currentRunFeedbacks.current.push(...results);
        const badge = badgeFor(results);
        if (badge) {
          setBadges(prev => ({...prev, [measure.measureId]: badge}));
        }
        setLastStatus(
          results.some(r => r.judgmentStatus === 'DEFERRED')
            ? '잡음이 많아 일부 판정 보류 중'
            : results.some(r => r.judgmentStatus === 'UNSUPPORTED')
              ? '이 구간은 판정을 지원하지 않아요'
              : null,
        );
      },
      onRunFinished: (runNumber, startedAt, endedAt) => {
        saveRun(runNumber, currentRunFeedbacks.current, startedAt, endedAt);
        currentRunFeedbacks.current = [];
        runStartedAt.current = null;
      },
      onRunRestarted: () => {
        currentRunFeedbacks.current = [];
        runStartedAt.current = null;
        setBadges({});
      },
    },
  });
  const {state} = simulation;

  const current = playList[state.index];
  const currentLetter = current ? sectionLetterAt(current, sections) : null;

  // Rest run around the current measure: "쉼 12마디 중 8마디 남음".
  const rest = useMemo(() => {
    if (!current) return null;
    const isRest = (i: number) =>
      isRestMeasure(byMeasure.get(playList[i]?.measureId ?? '') ?? []);
    if (!isRest(state.index)) return null;
    let first = state.index;
    while (first > 0 && isRest(first - 1)) first -= 1;
    let last = state.index;
    while (last < playList.length - 1 && isRest(last + 1)) last += 1;
    return {total: last - first + 1, left: last - state.index + 1};
  }, [current, byMeasure, playList, state.index]);

  const headline = (() => {
    switch (state.status) {
      case 'ready':
        return '재생을 누르면 2마디 예비박 후 시작해요';
      case 'countIn':
        return `${state.countInMeasuresLeft}마디 후 진입`;
      case 'paused':
        return '일시정지';
      case 'finished':
        return '끝까지 연주했어요';
      case 'playing':
        if (rest && rest.left <= 2) return `${rest.left}마디 후 진입`;
        if (rest) return '쉬는 중';
        return `${state.runNumber}회차 연주 중`;
    }
  })();

  const autoPage = current ? pageOfMeasure(layout, current.measureId) : 0;
  const [manualPage, setManualPage] = useState<{
    page: number;
    anchor: number;
  } | null>(null);
  const page =
    manualPage && manualPage.anchor === autoPage ? manualPage.page : autoPage;
  const pageCount = layout.pages.length;

  const [jumpOpen, setJumpOpen] = useState(false);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);

  const finish = async () => {
    if (ending) return;
    simulation.pause();
    setEnding(true);
    setEndError(null);
    try {
      if (runStartedAt.current && currentRunFeedbacks.current.length > 0) {
        saveRun(
          state.runNumber,
          currentRunFeedbacks.current,
          runStartedAt.current,
          new Date(),
        );
      }
      await Promise.all(pendingSaves.current);
      const ranAny = savedRuns.current.size > 0;
      const result = await endPracticeSession(session.sessionId, {
        status: ranAny ? 'ENDED' : 'ABORTED',
        endedAt: nowIso(),
      });
      if (result.report) {
        router.replace(Routes.practiceResult(session.sessionId));
      } else {
        router.replace(Routes.practiceSetup({scoreId: score.scoreId}));
      }
    } catch (e) {
      setEndError(errorMessage(e));
      setEnding(false);
    }
  };

  const pageWidth = Math.min(
    Math.max(containerWidth - Spacing.xl * 2, 280),
    760,
  );

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <View style={styles.row}>
          <View style={styles.beats} accessibilityLabel={`${state.beat + 1}박`}>
            {Array.from({length: BEATS_PER_MEASURE}, (_, i) => (
              <View
                key={i}
                style={[
                  styles.beatDot,
                  (state.status === 'playing' || state.status === 'countIn') &&
                    i === state.beat &&
                    styles.beatDotOn,
                ]}
              />
            ))}
          </View>
          <AppText variant="bodyBold">BPM {session.bpm}</AppText>
          <AppText>
            {current ? `${current.displayNumber}마디` : ''}
            {currentLetter ? ` · ${currentLetter}` : ''}
          </AppText>
        </View>
        {/* TODO(needs confirmation: plan.md 5.1 #13 #14): "자동 다음 악장", "무음 감지 시 멈춤",
            and "새 버전 있음" chips are not in the requirements/API, so they are omitted. */}
        <Chip label="시연 모드" />
      </View>

      <View style={styles.statusBar}>
        <View style={styles.statusRow}>
          <AppText variant="bodyBold">{headline}</AppText>
          <AppText variant="caption" numberOfLines={1} style={styles.shrink}>
            {score.title} · {part.partName}
          </AppText>
        </View>
        <View style={styles.statusRow}>
          <AppText variant="caption">
            페이지 {page + 1} / {pageCount}
          </AppText>
          <View style={styles.row}>
            <Button
              label="이전 페이지"
              size="sm"
              disabled={page <= 0}
              onPress={() => setManualPage({page: page - 1, anchor: autoPage})}
            />
            <Button
              label="다음 페이지"
              size="sm"
              disabled={page >= pageCount - 1}
              onPress={() => setManualPage({page: page + 1, anchor: autoPage})}
            />
            <Button
              label={fullscreen ? '전체화면 끄기' : '전체화면'}
              size="sm"
              onPress={() => setFullscreen(!fullscreen)}
            />
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        onLayout={(event: LayoutChangeEvent) =>
          setContainerWidth(event.nativeEvent.layout.width)
        }
      >
        {containerWidth > 0 && layout.pages[page] ? (
          <View>
            <ScorePage
              title={score.title}
              partName={part.partName}
              tempo={tempoText(notation.elements)}
              systems={layout.pages[page]}
              width={pageWidth}
              gap={wide ? 7 : 5}
              pageNumber={page + 1}
              highlightMeasureId={
                state.status === 'ready' ? null : (current?.measureId ?? null)
              }
              playhead={state.status === 'countIn' ? null : state.progress}
              badges={badges}
            />
            {rest ? (
              <View style={styles.restBox}>
                <AppText variant="bodyBold">
                  쉼 {rest.total}마디 중 {rest.left}마디 남음
                </AppText>
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.noticeBar}>
        <AppText variant="caption">{saveError ?? lastStatus ?? ' '}</AppText>
        <ErrorText message={endError} />
      </View>

      <View style={[styles.controls, !wide && styles.controlsNarrow]}>
        {state.status === 'playing' || state.status === 'countIn' ? (
          <Button
            label="일시정지"
            variant="muted"
            onPress={simulation.pause}
            style={styles.control}
          />
        ) : (
          <Button
            label={state.status === 'finished' ? '다시 재생' : '재생'}
            variant="muted"
            onPress={simulation.play}
            style={styles.control}
          />
        )}
        <Button
          label="처음으로"
          onPress={simulation.restart}
          style={styles.control}
        />
        <Button
          label="마디·레터 이동"
          onPress={() => {
            simulation.pause();
            setJumpOpen(true);
          }}
          style={styles.control}
        />
        <Button
          label="반주 믹서"
          onPress={() => setMixerOpen(true)}
          style={styles.control}
        />
        <Button
          label="종료"
          variant="primary"
          onPress={finish}
          loading={ending}
          style={styles.control}
        />
      </View>

      <JumpDialog
        visible={jumpOpen}
        onClose={() => setJumpOpen(false)}
        sections={sections
          .filter(s => playList.some(m => m.measureId === s.measure.measureId))
          .map(s => ({letter: s.letter, measureId: s.measure.measureId}))}
        measures={playList}
        onJump={measureId => {
          const index = playList.findIndex(m => m.measureId === measureId);
          if (index >= 0) simulation.jumpTo(index);
          setManualPage(null);
          setJumpOpen(false);
        }}
      />
      <MixerDialog
        visible={mixerOpen}
        onClose={() => setMixerOpen(false)}
        accompaniments={accompaniments.filter(
          a => a.scorePartId !== session.scorePartId,
        )}
        selectedIds={readAccompanimentIds(session.accompanimentSnapshot)}
        partName={id =>
          parts.find(p => p.scorePartId === id)?.partName ?? '파트'
        }
      />
    </View>
  );
}

function readAccompanimentIds(snapshot: Record<string, unknown>): string[] {
  const ids = snapshot.accompanimentIds;
  return Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === 'string')
    : [];
}

function JumpDialog({
  visible,
  onClose,
  sections,
  measures,
  onJump,
}: {
  visible: boolean;
  onClose: () => void;
  sections: {letter: string; measureId: string}[];
  measures: Schemas['Measure'][];
  onJump: (measureId: string) => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog visible={visible} title="마디·레터 이동" onClose={onClose}>
      {sections.length > 0 ? (
        <View style={styles.dialogSection}>
          <AppText variant="bodyBold">레터</AppText>
          <Segmented
            options={sections.map(s => ({value: s.measureId, label: s.letter}))}
            value=""
            onChange={onJump}
          />
        </View>
      ) : null}
      <View style={styles.dialogSection}>
        <AppText variant="bodyBold">마디 번호</AppText>
        <View style={styles.row}>
          <TextField
            value={text}
            onChangeText={setText}
            keyboardType="number-pad"
            containerStyle={styles.jumpField}
            accessibilityLabel="이동할 마디 번호"
          />
          <Button
            label="이동"
            onPress={() => {
              const target = measures.find(
                m => m.displayNumber === text.trim(),
              );
              if (!target) {
                setError('연습 범위 안의 마디 번호를 입력해 주세요.');
                return;
              }
              setError(null);
              setText('');
              onJump(target.measureId);
            }}
          />
        </View>
        <ErrorText message={error} />
      </View>
    </Dialog>
  );
}

function MixerDialog({
  visible,
  onClose,
  accompaniments,
  selectedIds,
  partName,
}: {
  visible: boolean;
  onClose: () => void;
  accompaniments: Schemas['AccompanimentPart'][];
  selectedIds: string[];
  partName: (scorePartId: string) => string;
}) {
  const [muted, setMuted] = useState<Set<string>>(new Set());
  return (
    <Dialog visible={visible} title="반주 믹서" onClose={onClose}>
      <AppText variant="caption">
        시연 모드에서는 반주 소리가 나지 않아요. 연습 설정에서 고른 반주만 켤 수
        있어요.
      </AppText>
      {accompaniments.map(a => {
        const selectable = selectedIds.includes(a.accompanimentId);
        return (
          <View key={a.accompanimentId} style={styles.mixerRow}>
            <AppText muted={!selectable}>{partName(a.scorePartId)}</AppText>
            <Switch
              value={selectable && !muted.has(a.accompanimentId)}
              disabled={!selectable}
              onValueChange={on =>
                setMuted(prev => {
                  const next = new Set(prev);
                  if (on) next.delete(a.accompanimentId);
                  else next.add(a.accompanimentId);
                  return next;
                })
              }
              trackColor={{true: Colors.primary}}
              accessibilityLabel={`${partName(a.scorePartId)} 반주`}
            />
          </View>
        );
      })}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: Colors.background},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    flexWrap: 'wrap',
  },
  topBar: {
    minHeight: 56,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  beats: {flexDirection: 'row', gap: 6},
  beatDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.text,
  },
  beatDotOn: {backgroundColor: Colors.text},
  statusBar: {
    backgroundColor: Colors.surfaceStrong,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    flexWrap: 'wrap',
  },
  shrink: {flexShrink: 1},
  scroll: {flex: 1, backgroundColor: Colors.surface},
  scrollContent: {padding: Spacing.xl, alignItems: 'center'},
  restBox: {
    position: 'absolute',
    top: 72,
    right: 16,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  noticeBar: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  controls: {
    flexDirection: 'row',
    gap: Spacing.sm,
    padding: Spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  controlsNarrow: {flexWrap: 'wrap'},
  control: {flexGrow: 1, flexBasis: 110},
  dialogSection: {gap: Spacing.sm},
  jumpField: {width: 100},
  mixerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
