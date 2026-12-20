import {router, useLocalSearchParams} from 'expo-router';
import {useMemo, useState} from 'react';
import {type LayoutChangeEvent, StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {SessionChips} from '@/components/practice/summary-parts';
import {PageIndicator, SwipePages} from '@/components/score/page-pager';
import {
  layoutScore,
  PAPER_RATIO,
  ScorePage,
  tempoText,
} from '@/components/score/score-page';
import {
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {JudgmentColors, Spacing} from '@/constants/theme';
import {loadSessionSummary, type SessionSummary} from '@/data/session-summary';
import {useAsync} from '@/hooks/use-async';
import {sessionMarks} from '@/score/judgment';

/**
 * "악보에서 모아보기": the whole part with every wrong note marked the same way as during
 * practice. Pages turn sideways like the practice screen (swipe or ‹ ›).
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
  const [area, setArea] = useState({width: 0, height: 0});
  const [page, setPage] = useState(0);

  // A real sheet: fixed 4 measures a line and 8 lines a page (as in the score viewer), on
  // portrait paper scaled so the whole page is on screen. Pages turn sideways.
  const pageWidth = Math.max(
    240,
    Math.min(
      760,
      area.width - Spacing.md * 2,
      (area.height - Spacing.md * 2) / PAPER_RATIO,
    ),
  );
  const gap = (pageWidth * 7) / 760;
  const layout = useMemo(
    () =>
      layoutScore(notation.measures, notation.elements, {
        perSystem: MEASURES_PER_LINE,
        systemsPerPage: LINES_PER_PAGE,
      }),
    [notation.measures, notation.elements],
  );
  const pageCount = layout.pages.length;
  const shown = Math.min(page, Math.max(0, pageCount - 1));
  const turnPage = (delta: number) =>
    setPage(Math.min(Math.max(0, shown + delta), Math.max(0, pageCount - 1)));

  // Every run together, like the result screen: a note shows its latest miss.
  const {noteMarks, badges} = useMemo(() => sessionMarks(runs), [runs]);
  const markedCount = Object.keys(noteMarks).length;

  return (
    <ScreenBody scroll={false} style={styles.fill}>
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

      <View
        style={styles.area}
        onLayout={(event: LayoutChangeEvent) => {
          const {width, height} = event.nativeEvent.layout;
          setArea({width, height});
        }}
      >
        {area.width > 0 && layout.pages[shown] ? (
          <SwipePages turnPage={turnPage}>
            <ScorePage
              tempo={shown === 0 ? tempoText(notation.elements) : null}
              systems={layout.pages[shown]}
              width={pageWidth}
              gap={gap}
              pageNumber={shown + 1}
              paper={{systemsPerPage: LINES_PER_PAGE}}
              badges={badges}
              noteMarks={noteMarks}
            />
          </SwipePages>
        ) : null}
      </View>
      {pageCount > 0 ? (
        <PageIndicator page={shown} pageCount={pageCount} onTurn={turnPage} />
      ) : null}
    </ScreenBody>
  );
}

const MEASURES_PER_LINE = 4;
const LINES_PER_PAGE = 8;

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
  top: {gap: Spacing.md},
  titleBlock: {gap: Spacing.xs},
  area: {flex: 1, minHeight: 240},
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
