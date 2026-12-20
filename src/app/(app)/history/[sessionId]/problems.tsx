import {router, useLocalSearchParams} from 'expo-router';
import {useMemo, useState} from 'react';
import {type LayoutChangeEvent, StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {SessionChips} from '@/components/practice/summary-parts';
import {layoutScore, ScorePage, tempoText} from '@/components/score/score-page';
import {Button} from '@/components/ui/button';
import {PartTabs} from '@/components/ui/controls';
import {
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {
  Colors,
  JudgmentColors,
  Spacing,
  WIDE_LAYOUT_MIN_WIDTH,
} from '@/constants/theme';
import {loadSessionSummary, type SessionSummary} from '@/data/session-summary';
import {useAsync} from '@/hooks/use-async';
import {sessionMarks} from '@/score/judgment';

/**
 * "악보에서 모아보기": the whole part with every wrong note marked the same way as during
 * practice, so the player can page through and see where it went wrong.
 */
export default function ProblemMeasuresScreen() {
  const {sessionId} = useLocalSearchParams<{sessionId: string}>();
  const {data, error, loading, reload} = useAsync(
    sessionId ? `result|${sessionId}` : null,
    () => loadSessionSummary(sessionId ?? ''),
  );
  const back = () =>
    router.canGoBack()
      ? router.back()
      : router.navigate(Routes.practiceResult(sessionId ?? ''));

  return (
    <>
      <ScreenHeader title="악보에서 모아보기" onBack={back} />
      {loading ? (
        <LoadingView />
      ) : error || !data ? (
        <ErrorView message={errorMessage(error)} onRetry={reload} />
      ) : (
        <MarkedScore summary={data} />
      )}
    </>
  );
}

const ALL_RUNS = 'all';

function MarkedScore({summary}: {summary: SessionSummary}) {
  const {score, part, notation, runs, view} = summary;
  const [width, setWidth] = useState(0);
  const [runFilter, setRunFilter] = useState(ALL_RUNS);

  const wide = width >= WIDE_LAYOUT_MIN_WIDTH - 120;
  const layout = useMemo(
    () =>
      layoutScore(notation.measures, notation.elements, {
        perSystem: wide ? 4 : 2,
        systemsPerPage: 8,
      }),
    [notation.measures, notation.elements, wide],
  );
  const shownRuns = useMemo(
    () =>
      runFilter === ALL_RUNS
        ? runs
        : runs.filter(r => r.run.runId === runFilter),
    [runs, runFilter],
  );
  const {noteMarks, badges} = useMemo(
    () => sessionMarks(shownRuns),
    [shownRuns],
  );
  const markedCount = Object.keys(noteMarks).length;
  const pageWidth = Math.min(Math.max(width - Spacing.xl, 280), 760);

  return (
    <ScreenBody>
      <View
        style={styles.gap}
        onLayout={(event: LayoutChangeEvent) =>
          setWidth(event.nativeEvent.layout.width)
        }
      >
        <AppText variant="heading">
          {score.title} · {part.partName}
        </AppText>
        <SessionChips summary={summary} />
      </View>

      {runs.length > 1 ? (
        <PartTabs
          accessibilityLabel="회차"
          options={[
            {value: ALL_RUNS, label: '모든 회차'},
            ...runs.map(r => ({
              value: r.run.runId,
              label: `${r.run.runNumber}회차`,
            })),
          ]}
          value={runFilter}
          onChange={setRunFilter}
        />
      ) : null}

      <View style={styles.legend}>
        <Legend color={JudgmentColors.pitch} label="음정" />
        <Legend color={JudgmentColors.rhythm} label="박자" />
        <Legend color={JudgmentColors.entry} label="들어가기" />
        <AppText variant="caption" style={styles.legendNote}>
          {markedCount > 0
            ? `틀린 음 ${markedCount}개 · 문제 마디 ${view?.problems.length ?? 0}개 · 기준 안에 든 음은 표시하지 않아요`
            : '틀린 음이 없어요'}
        </AppText>
      </View>

      {width > 0
        ? layout.pages.map((systems, index) => (
            <View key={index} style={styles.page}>
              <ScorePage
                tempo={index === 0 ? tempoText(notation.elements) : null}
                systems={systems}
                width={pageWidth}
                gap={wide ? 7 : 5}
                pageNumber={index + 1}
                badges={badges}
                noteMarks={noteMarks}
              />
            </View>
          ))
        : null}

      <View style={styles.footer}>
        <Button
          label="← 연습 결과"
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.navigate(
                  Routes.practiceResult(summary.session.sessionId),
                )
          }
        />
      </View>
    </ScreenBody>
  );
}

function Legend({color, label}: {color: string; label: string}) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.ring, {borderColor: color}]} />
      <AppText variant="caption">{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  gap: {gap: Spacing.sm},
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.lg,
  },
  legendItem: {flexDirection: 'row', alignItems: 'center', gap: 6},
  legendNote: {flexShrink: 1},
  ring: {width: 12, height: 12, borderRadius: 6, borderWidth: 2},
  page: {
    alignItems: 'center',
    paddingVertical: Spacing.md,
    backgroundColor: Colors.sidebar,
    borderRadius: 12,
  },
  footer: {flexDirection: 'row'},
});
