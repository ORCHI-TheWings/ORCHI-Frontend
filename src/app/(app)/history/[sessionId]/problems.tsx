import {router, useLocalSearchParams} from 'expo-router';
import {useMemo} from 'react';
import {StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {SessionChips} from '@/components/practice/summary-parts';
import {JudgmentMarks} from '@/components/score/original-marks';
import {OriginalPager} from '@/components/score/original-pager';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenHeader,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, JudgmentColors, Spacing} from '@/constants/theme';
import {loadSessionSummary, type SessionSummary} from '@/data/session-summary';
import {useAsync} from '@/hooks/use-async';
import {judgedNotes} from '@/score/judged-notes';
import {sessionMarks} from '@/score/judgment';
import {
  elementBox,
  rowGap,
  screenBoxes,
  staffRows,
} from '@/score/original-geometry';
import {
  measureBoxes,
  measureRanges,
  otherPartsPages,
  sheetsOfPart,
} from '@/score/sheets';

/**
 * "악보에서 모아보기": the original pages of the part with every wrong note marked the same
 * way as during practice, shown the same way as the score viewer (pages turned sideways,
 * thumbnails to jump to a page, pinch zoom). Only the bar above differs.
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
  const {score, part, notation, runs, view, files, partPages, session} =
    summary;
  // Every run together, like the result screen: a note shows its latest miss.
  const {noteMarks, badges} = useMemo(() => sessionMarks(runs), [runs]);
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
  const ranges = useMemo(() => measureRanges(boxes), [boxes]);
  const markedCount = Object.keys(noteMarks).length;
  const numbered = notation.elements.some(
    e => noteMarks[e.elementId] && !elementBox(e),
  );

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
          {numbered ? (
            <AppText variant="caption" style={styles.legendNote}>
              마디 위 숫자는 그 마디의 몇 번째 음인지예요
            </AppText>
          ) : null}
        </View>
      </View>
      {sheets.length === 0 ? (
        // TODO(needs confirmation: ORCHI-Backend PDF page images): PDF scores are marked on
        // the original once each page comes as an image.
        <EmptyView
          title="원본 악보 사진이 없어요"
          body="올린 사진 위에 틀린 음을 표시해요."
        />
      ) : (
        <OriginalPager
          sheets={sheets}
          ranges={ranges}
          renderOverlay={(sheet, frame) => {
            const onPage = screenBoxes(boxes, sheet.key, frame.scale);
            const gaps = staffRows(onPage)
              .map(rowGap)
              .sort((a, b) => a - b);
            return (
              <JudgmentMarks
                width={frame.width}
                height={frame.height}
                boxes={onPage}
                gap={gaps[Math.floor(gaps.length / 2)] ?? frame.width / 140}
                badges={badges}
                {...judgedNotes(
                  notation.elements,
                  noteMarks,
                  sheet,
                  frame.scale,
                )}
              />
            );
          }}
        />
      )}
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
