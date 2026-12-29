import {router, useLocalSearchParams} from 'expo-router';
import {useMemo, useState} from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {CoverageBar, SessionChips} from '@/components/practice/summary-parts';
import {MeasureCrop} from '@/components/score/measure-crop';
import {Button} from '@/components/ui/button';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import {ErrorText} from '@/components/ui/controls';
import {Icon} from '@/components/ui/icon';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
  Section,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, JudgmentColors, Radius, Spacing} from '@/constants/theme';
import {retryProblem} from '@/components/practice/retry';
import {deletePracticeSession} from '@/data/practice';
import {
  METRIC_LABELS,
  metricOfProblem,
  noJudgmentReason,
  problemLabel,
  type MetricKey,
  type ProblemItem,
} from '@/data/report-format';
import {loadPracticeItem} from '@/data/practice-list';
import {loadSessionSummary, type SessionSummary} from '@/data/session-summary';
import {useAsync} from '@/hooks/use-async';
import {useStartAgain} from '@/hooks/use-start-again';
import {percent} from '@/lib/format';
import {sessionMarks} from '@/score/judgment';
import {elementBox} from '@/score/original-geometry';
import {
  measureBoxes,
  otherPartsPages,
  sheetIndexOf,
  sheetsOfPart,
} from '@/score/sheets';

export default function PracticeResultScreen() {
  const {sessionId} = useLocalSearchParams<{sessionId: string}>();
  const {data, error, loading, reload} = useAsync(
    sessionId ? `result|${sessionId}` : null,
    () => loadSessionSummary(sessionId ?? ''),
  );
  const back = () =>
    router.canGoBack() ? router.back() : router.navigate(Routes.practice);
  const [deleting, setDeleting] = useState(false);

  return (
    <>
      <ScreenHeader
        title="연습 결과"
        onBack={back}
        right={
          data ? (
            <Button
              label="기록 삭제"
              variant="danger"
              onPress={() => setDeleting(true)}
            />
          ) : null
        }
      />
      {loading ? (
        <LoadingView />
      ) : error || !data ? (
        <ErrorView message={errorMessage(error)} onRetry={reload} />
      ) : (
        <>
          <Result summary={data} />
          <PracticeAgainBar session={data.session} />
        </>
      )}
      {deleting && sessionId ? (
        <ConfirmDialog
          title="이 연습 기록을 삭제할까요?"
          body="회차·결과·문제 마디가 함께 지워지고, 연습시간 합계에서도 빠져요. 되돌릴 수 없어요."
          confirmLabel="삭제"
          destructive
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await deletePracticeSession(sessionId);
            setDeleting(false);
            router.replace(Routes.practice);
          }}
        />
      ) : null}
    </>
  );
}

/**
 * Bottom bar of a record: start the same practice again at once, or open practice setup
 * filled with it to change something first.
 */
function PracticeAgainBar({session}: {session: Schemas['PracticeSession']}) {
  const item = useAsync(`practice-item|${session.sessionId}`, () =>
    loadPracticeItem(session),
  );
  const {startAgain, startingKey, startError} = useStartAgain();
  const ready = item.data ?? null;
  const blockedReason = ready?.blockedReason ?? null;
  return (
    <View style={styles.againBar}>
      <View style={styles.againText}>
        <ErrorText message={startError ?? blockedReason} />
        {item.error ? <ErrorText message={errorMessage(item.error)} /> : null}
      </View>
      <Button
        label="조건 바꿔서 연습"
        disabled={!ready || startingKey !== null}
        onPress={() =>
          ready && router.push(Routes.practiceSetup(ready.setupParams))
        }
      />
      <Button
        label="같은 조건으로 다시 연습"
        variant="primary"
        loading={startingKey !== null}
        disabled={!ready || blockedReason !== null}
        onPress={() => ready && startAgain(ready)}
      />
    </View>
  );
}

const METRIC_COLORS: Record<MetricKey, string> = {
  PITCH: JudgmentColors.pitch,
  RHYTHM: JudgmentColors.rhythm,
  DYNAMICS: JudgmentColors.dynamics,
};

function Result({summary}: {summary: SessionSummary}) {
  const {view, score, part, session, runs} = summary;
  if (runs.length === 0) {
    return (
      <ScreenBody>
        <View style={styles.titleBlock}>
          <AppText style={styles.title}>{score.title}</AppText>
          <AppText style={styles.part}>{part.partName}</AppText>
          <SessionChips summary={summary} />
        </View>
        <EmptyView
          title="기록된 연주가 없어요"
          body="예비박이 끝나기 전에 종료해서 판정할 연주가 없어요. 연습시간은 기록에 남아요."
        />
      </ScreenBody>
    );
  }
  // Runs were saved but no note was judged: usually no microphone. Without this the empty
  // result read as "no problems".
  const noJudgment = noJudgmentReason(view);
  const judgedNothing = noJudgment !== null;
  const worst = (metric: MetricKey) =>
    view.problems
      .filter(p => metricOfProblem(p.metricType) === metric)
      .sort((a, b) => b.count - a.count)[0];

  return (
    <ScreenBody>
      <View style={styles.titleBlock}>
        <AppText style={styles.title}>{score.title}</AppText>
        <AppText style={styles.part}>{part.partName}</AppText>
        <SessionChips summary={summary} />
      </View>

      {judgedNothing ? (
        <View style={styles.noJudgment} accessibilityRole="alert">
          <AppText style={styles.noJudgmentTitle}>판정한 음이 없어요</AppText>
          <AppText style={styles.noJudgmentBody}>
            {noJudgment === 'deferred'
              ? '연주 소리는 들어왔지만 모든 음이 판정 보류로 남았어요. 분석이 제때 끝나지 않은 음은 판정하지 않아요. 연습시간은 기록에 남아요.'
              : '마이크가 열리지 않았거나 연주 소리가 들리지 않아 이번 연습은 판정하지 못했어요. 연습시간은 기록에 남아요.'}
          </AppText>
        </View>
      ) : null}

      <View style={styles.cards}>
        {(['PITCH', 'RHYTHM', 'DYNAMICS'] as MetricKey[])
          // Dynamics only when the part has marks that were judged.
          .filter(metric => metric !== 'DYNAMICS' || view.metrics.DYNAMICS)
          .map(metric => {
            const summaryOfMetric = view.metrics[metric];
            const problem = worst(metric);
            return (
              <View key={metric} style={styles.card}>
                <View style={styles.cardLabel}>
                  <View
                    style={[
                      styles.dot,
                      {backgroundColor: METRIC_COLORS[metric]},
                    ]}
                  />
                  <AppText style={styles.cardLabelText}>
                    {METRIC_LABELS[metric]}
                  </AppText>
                </View>
                <AppText style={styles.cardValue}>
                  {summaryOfMetric ? percent(summaryOfMetric.withinRatio) : '–'}
                </AppText>
                <AppText variant="caption">
                  {summaryOfMetric
                    ? `판정한 음 ${summaryOfMetric.judgedCount}개 중 기준 안`
                    : '판정한 음이 없어요'}
                </AppText>
                <View style={styles.cardFooter}>
                  <AppText variant="caption">
                    {problem
                      ? `가장 많이 틀린 곳 · ${problem.displayNumber}마디 ${problemLabel(problem)}`
                      : summaryOfMetric
                        ? '기록된 문제 없음'
                        : '–'}
                  </AppText>
                </View>
              </View>
            );
          })}
      </View>

      <View style={styles.coverage}>
        <AppText style={styles.sectionLabel}>판정 범위</AppText>
        <CoverageBar coverage={view.coverage} />
      </View>

      <Section
        title={`문제 마디 ${view.problems.length}`}
        right={
          // The whole part with the wrong notes marked, even when nothing went wrong.
          runs.length > 0 ? (
            <Pressable
              accessibilityRole="link"
              onPress={() =>
                router.push(Routes.problemMeasures(session.sessionId))
              }
              hitSlop={8}
              style={styles.link}
            >
              <AppText style={styles.linkText}>악보에서 모아보기</AppText>
              <Icon name="next" size={16} color={Colors.textSecondary} />
            </Pressable>
          ) : null
        }
      >
        {view.problems.length === 0 ? (
          <AppText variant="caption">
            {judgedNothing
              ? '판정한 음이 없어 문제 마디를 찾지 못했어요.'
              : '기준을 벗어난 마디가 없어요.'}
          </AppText>
        ) : (
          <ProblemList summary={summary} problems={view.problems} />
        )}
      </Section>
    </ScreenBody>
  );
}

/** Problem rows; pressing one opens that measure of the score with its marks. */
function ProblemList({
  summary,
  problems,
}: {
  summary: SessionSummary;
  problems: ProblemItem[];
}) {
  const {notation, runs, files, partPages, session} = summary;
  const [open, setOpen] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const {noteMarks, badges} = useMemo(() => sessionMarks(runs), [runs]);
  // A problem measure is cut out of the original page it is on.
  const sheets = useMemo(
    () =>
      sheetsOfPart(
        files,
        notation.measures,
        otherPartsPages(partPages, session.scorePartId),
      ),
    [files, notation.measures, partPages, session.scorePartId],
  );
  const boxes = useMemo(
    () => measureBoxes(notation.measures),
    [notation.measures],
  );
  const numbered = notation.elements.some(
    e => noteMarks[e.elementId] && !elementBox(e),
  );
  const sheetOf = (measureId: string) => {
    const measure = notation.measures.find(m => m.measureId === measureId);
    return measure ? sheets[sheetIndexOf(sheets, measure)] : undefined;
  };

  return (
    <View
      onLayout={(event: LayoutChangeEvent) =>
        setWidth(event.nativeEvent.layout.width)
      }
    >
      {problems.map(problem => {
        const key = `${problem.measureId}-${problem.metricType}`;
        const expanded = open === key;
        const sheet = expanded ? sheetOf(problem.measureId) : undefined;
        return (
          <View key={key} style={styles.problem}>
            <View style={styles.problemRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{expanded}}
                accessibilityLabel={`${problem.displayNumber}마디 ${problemLabel(problem)}, 악보 ${expanded ? '접기' : '펼치기'}`}
                onPress={() => setOpen(expanded ? null : key)}
                style={({pressed}) => [
                  styles.problemToggle,
                  pressed && styles.pressed,
                ]}
              >
                <AppText style={styles.problemMeasure}>
                  {problem.displayNumber}
                  <AppText style={styles.problemUnit}> 마디</AppText>
                </AppText>
                <View style={styles.problemKind}>
                  <View
                    style={[
                      styles.dot,
                      {
                        backgroundColor:
                          METRIC_COLORS[metricOfProblem(problem.metricType)],
                      },
                    ]}
                  />
                  <AppText style={styles.problemText}>
                    {problemLabel(problem)}
                  </AppText>
                </View>
                <Icon
                  name={expanded ? 'up' : 'down'}
                  size={18}
                  color={Colors.textSecondary}
                />
              </Pressable>
              <Button
                label="다시 연습"
                size="sm"
                accessibilityLabel={`${problem.displayNumber}마디 다시 연습`}
                onPress={() => retryProblem(summary, problem)}
              />
            </View>
            {expanded ? (
              <View style={styles.excerpt}>
                {sheet && width > 0 ? (
                  <MeasureCrop
                    sheet={sheet}
                    boxes={boxes}
                    measureId={problem.measureId}
                    width={width - Spacing.lg * 2}
                    elements={notation.elements}
                    badges={badges}
                    noteMarks={noteMarks}
                  />
                ) : (
                  <AppText variant="caption">
                    이 마디의 악보를 찾지 못했어요.
                  </AppText>
                )}
                <AppText variant="caption">
                  {summary.isLatest ? '최신 악보' : '연습 당시 악보'} 원본 ·{' '}
                  {problem.displayNumber}마디와 앞뒤 마디
                  {numbered ? ' · 숫자는 그 마디의 몇 번째 음인지예요' : ''}
                </AppText>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  noJudgment: {
    padding: Spacing.lg,
    gap: Spacing.xs,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: Colors.warning,
    backgroundColor: Colors.warningSurface,
  },
  noJudgmentTitle: {fontSize: 17, fontWeight: '700', color: Colors.warning},
  noJudgmentBody: {fontSize: 15, lineHeight: 22, color: Colors.text},
  againBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    backgroundColor: Colors.background,
  },
  againText: {flex: 1, minWidth: 160},
  pressed: {opacity: 0.7},
  problem: {borderBottomWidth: 1, borderBottomColor: Colors.line},
  problemToggle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    minHeight: 64,
    paddingVertical: Spacing.sm,
  },
  excerpt: {
    gap: Spacing.sm,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: Colors.sidebar,
  },
  titleBlock: {gap: 4},
  title: {fontSize: 24, lineHeight: 32, fontWeight: '800'},
  part: {fontSize: 16, fontWeight: '600'},
  cards: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md},
  card: {
    flexGrow: 1,
    flexBasis: 240,
    padding: Spacing.xl,
    gap: 4,
    borderWidth: 1.5,
    borderColor: Colors.line,
    borderRadius: Radius.xl,
  },
  cardLabel: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  cardLabelText: {fontSize: 15, fontWeight: '700'},
  dot: {width: 10, height: 10, borderRadius: 5},
  cardValue: {
    fontSize: 44,
    lineHeight: 52,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginTop: Spacing.xs,
  },
  cardFooter: {
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
  },
  coverage: {gap: Spacing.sm},
  sectionLabel: {fontSize: 14, fontWeight: '700', color: Colors.textSecondary},
  link: {flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44},
  linkText: {fontSize: 14, fontWeight: '600', color: Colors.textSecondary},
  problemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  problemMeasure: {
    width: 84,
    fontSize: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  problemUnit: {fontSize: 13, fontWeight: '600', color: Colors.textSecondary},
  problemKind: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  problemText: {fontSize: 15},
});
