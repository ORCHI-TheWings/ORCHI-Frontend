import {router, useLocalSearchParams} from 'expo-router';
import {useMemo, useState} from 'react';
import {type LayoutChangeEvent, StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {retryProblem} from '@/components/practice/retry';
import {CoverageBar, SessionChips} from '@/components/practice/summary-parts';
import {
  StaffSystem,
  type MeasureBadge,
  type MeasureView,
} from '@/components/score/staff-system';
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
import {problemLabel, type ProblemItem} from '@/data/report-format';
import {loadSessionSummary, type SessionSummary} from '@/data/session-summary';
import {useAsync} from '@/hooks/use-async';
import {elementsByMeasure, sortByPlayOrder} from '@/score/notation';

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
      <ScreenHeader
        title="문제 마디 모아보기"
        right={<Button label="← 연습 결과" size="sm" onPress={back} />}
      />
      {loading ? (
        <LoadingView />
      ) : error || !data ? (
        <ErrorView message={errorMessage(error)} onRetry={reload} />
      ) : (
        <Problems summary={data} />
      )}
    </>
  );
}

type MeasureProblems = {
  measureId: string;
  displayNumber: string;
  items: ProblemItem[];
};

function Problems({summary}: {summary: SessionSummary}) {
  const {view, score, part, notation} = summary;
  const [width, setWidth] = useState(0);

  const ordered = useMemo(
    () => sortByPlayOrder(notation.measures),
    [notation.measures],
  );
  const byMeasure = useMemo(
    () => elementsByMeasure(notation.elements),
    [notation.elements],
  );

  // One card per measure, with every problem of that measure.
  const grouped = useMemo(() => {
    const map = new Map<string, MeasureProblems>();
    for (const problem of view?.problems ?? []) {
      const entry = map.get(problem.measureId);
      if (entry) entry.items.push(problem);
      else {
        map.set(problem.measureId, {
          measureId: problem.measureId,
          displayNumber: problem.displayNumber,
          items: [problem],
        });
      }
    }
    return [...map.values()];
  }, [view]);

  if (!view) {
    return (
      <ErrorView message="리포트 형식을 읽을 수 없어요. (리포트 payload 형식 확인 필요)" />
    );
  }

  /*
   * The excerpt is drawn from measure/element data, not cut out of the page image.
   * TODO(needs confirmation: plan.md 5.0 #18): Measure has no coordinates; the backend is
   * checking whether measure-ID mapping can be used for this.
   */
  const excerpt = (measureId: string): MeasureView[] => {
    const index = ordered.findIndex(m => m.measureId === measureId);
    return ordered.slice(Math.max(0, index), index + 2).map(measure => ({
      measure,
      elements: byMeasure.get(measure.measureId) ?? [],
    }));
  };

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

      <Section
        title={`문제 마디 전체 목록 · ${grouped.length}개`}
        right={<AppText variant="caption">마디 순</AppText>}
      >
        {grouped.map(group => {
          const badge: MeasureBadge = group.items.some(
            i => i.metricType === 'PITCH',
          )
            ? 'pitch'
            : 'rhythm';
          return (
            <View key={group.measureId} style={styles.card}>
              <View style={styles.cardHeader}>
                <AppText variant="heading">{group.displayNumber}마디</AppText>
                {group.items.map(item => (
                  <AppText key={item.metricType} variant="caption">
                    {item.metricType === 'RHYTHM' ? '◷' : '×'}{' '}
                    {problemLabel(item)}
                  </AppText>
                ))}
              </View>
              <View style={styles.cardBody}>
                {width > 0 ? (
                  <StaffSystem
                    measures={excerpt(group.measureId)}
                    width={width - Spacing.lg * 2 - 2}
                    gap={7}
                    highlightMeasureId={group.measureId}
                    badges={{[group.measureId]: badge}}
                  />
                ) : null}
                <View style={styles.cardFooter}>
                  <AppText variant="caption">
                    {part.partName} ·{' '}
                    {summary.isLatest ? '최신 악보' : '이전 악보'} 발췌
                  </AppText>
                  <Button
                    label="이 구간 다시 연습"
                    onPress={() => retryProblem(summary, group.items[0])}
                  />
                </View>
              </View>
            </View>
          );
        })}
      </Section>

      <Section title="판정 범위">
        <CoverageBar coverage={view.coverage} />
        <AppText variant="caption">
          판정 보류와 미지원은 문제 마디 목록에 포함하지 않아요.
        </AppText>
      </Section>
    </ScreenBody>
  );
}

const styles = StyleSheet.create({
  gap: {gap: Spacing.sm},
  card: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    flexWrap: 'wrap',
  },
  cardBody: {padding: Spacing.lg, gap: Spacing.md},
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    flexWrap: 'wrap',
  },
});
