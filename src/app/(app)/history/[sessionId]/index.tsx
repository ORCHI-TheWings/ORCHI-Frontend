import {router, useLocalSearchParams} from 'expo-router';
import {StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {CoverageBar, SessionChips} from '@/components/practice/summary-parts';
import {Button} from '@/components/ui/button';
import {
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
  Section,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Radius, Spacing} from '@/constants/theme';
import {retryProblem} from '@/components/practice/retry';
import {
  METRIC_LABELS,
  problemLabel,
  type MetricKey,
} from '@/data/report-format';
import {loadSessionSummary, type SessionSummary} from '@/data/session-summary';
import {useAsync} from '@/hooks/use-async';
import {percent} from '@/lib/format';

export default function PracticeResultScreen() {
  const {sessionId} = useLocalSearchParams<{sessionId: string}>();
  const {data, error, loading, reload} = useAsync(
    sessionId ? `result|${sessionId}` : null,
    () => loadSessionSummary(sessionId ?? ''),
  );
  const back = () =>
    router.canGoBack() ? router.back() : router.navigate(Routes.history);

  return (
    <>
      <ScreenHeader title="기록 목록 · 연습 결과" onBack={back} />
      {loading ? (
        <LoadingView />
      ) : error || !data ? (
        <ErrorView message={errorMessage(error)} onRetry={reload} />
      ) : (
        <Result summary={data} />
      )}
    </>
  );
}

function Result({summary}: {summary: SessionSummary}) {
  const {view, score, part, session} = summary;
  if (!view) {
    return (
      <ErrorView message="리포트 형식을 읽을 수 없어요. (리포트 payload 형식 확인 필요)" />
    );
  }
  const worst = (metric: MetricKey) =>
    view.problems
      .filter(p => p.metricType === metric)
      .sort((a, b) => b.count - a.count)[0];

  return (
    <ScreenBody>
      <SessionChips summary={summary} />
      <AppText variant="caption">
        {score.title} · {part.partName}
      </AppText>

      <View style={styles.cards}>
        {(['PITCH', 'RHYTHM'] as MetricKey[]).map(metric => {
          const summaryOfMetric = view.metrics[metric];
          const problem = worst(metric);
          return (
            <View key={metric} style={styles.card}>
              <AppText variant="bodyBold">{METRIC_LABELS[metric]}</AppText>
              <AppText style={styles.cardValue}>
                {summaryOfMetric
                  ? `${percent(summaryOfMetric.withinRatio)} 기준 내`
                  : '판정 없음'}
              </AppText>
              <AppText variant="caption">
                {problem
                  ? `${problem.displayNumber}마디 · ${problemLabel(problem)}`
                  : '기록된 문제 없음'}
              </AppText>
            </View>
          );
        })}
      </View>

      <Section title="판정 범위">
        <CoverageBar coverage={view.coverage} />
      </Section>

      <Section
        title="문제 마디 모아보기"
        right={
          <Button
            label="문제 마디 모아보기"
            onPress={() =>
              router.push(Routes.problemMeasures(session.sessionId))
            }
            disabled={view.problems.length === 0}
          />
        }
      >
        <AppText variant="caption">문제 마디 전체 목록</AppText>
      </Section>

      <Section title="문제 구간">
        {view.problems.length === 0 ? (
          <AppText variant="caption">기준을 벗어난 마디가 없어요.</AppText>
        ) : (
          view.problems.map(problem => (
            <View
              key={`${problem.measureId}-${problem.metricType}`}
              style={styles.problemRow}
            >
              <AppText>
                {problem.displayNumber}마디 · {problemLabel(problem)}
              </AppText>
              <Button
                label="이 구간 다시 연습"
                onPress={() => retryProblem(summary, problem)}
              />
            </View>
          ))
        )}
      </Section>
    </ScreenBody>
  );
}

const styles = StyleSheet.create({
  cards: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md},
  card: {
    flexGrow: 1,
    flexBasis: 240,
    padding: Spacing.lg,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
  },
  cardValue: {fontSize: 22, lineHeight: 30, fontWeight: '700'},
  problemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
    flexWrap: 'wrap',
  },
});
