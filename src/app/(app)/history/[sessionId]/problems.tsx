import {router, useLocalSearchParams} from 'expo-router';
import {useMemo} from 'react';
import {StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {SessionChips} from '@/components/practice/summary-parts';
import {ScoreScroll} from '@/components/score/score-scroll';
import {ErrorView, LoadingView, ScreenHeader} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, JudgmentColors, Spacing} from '@/constants/theme';
import {loadSessionSummary, type SessionSummary} from '@/data/session-summary';
import {useAsync} from '@/hooks/use-async';
import {sessionMarks} from '@/score/judgment';

/**
 * "악보에서 모아보기": the whole part with every wrong note marked the same way as during
 * practice, shown the same way as the score viewer (one sheet scrolling down, pinch zoom,
 * page number while scrolling). Only the bar above differs.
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

function MarkedScore({summary}: {summary: SessionSummary}) {
  const {score, part, notation, runs, view} = summary;
  // Every run together, like the result screen: a note shows its latest miss.
  const {noteMarks, badges} = useMemo(() => sessionMarks(runs), [runs]);
  const markedCount = Object.keys(noteMarks).length;

  return (
    <View style={styles.fill}>
      <View style={styles.top}>
        <View style={styles.titleBlock}>
          <AppText variant="heading" numberOfLines={1}>
            {score.title} · {part.partName}
          </AppText>
          <SessionChips summary={summary} />
        </View>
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
      </View>
      <ScoreScroll
        measures={notation.measures}
        elements={notation.elements}
        noteMarks={noteMarks}
        badges={badges}
      />
    </View>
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
  fill: {flex: 1},
  top: {
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  titleBlock: {gap: Spacing.xs},
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.lg,
  },
  legendItem: {flexDirection: 'row', alignItems: 'center', gap: 6},
  legendNote: {flexShrink: 1},
  ring: {width: 12, height: 12, borderRadius: 6, borderWidth: 2},
});
