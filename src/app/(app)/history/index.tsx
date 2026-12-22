import {router, useFocusEffect} from 'expo-router';
import {useCallback, useMemo, useState} from 'react';
import {StyleSheet, View} from 'react-native';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {Button} from '@/components/ui/button';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import {Chip} from '@/components/ui/controls';
import {Icon} from '@/components/ui/icon';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {ListRow} from '@/components/ui/list-row';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Spacing} from '@/constants/theme';
import {deletePracticeSession, listPracticeSessions} from '@/data/practice';
import {
  getScore,
  getScorePart,
  getVersion,
  loadPartNotation,
} from '@/data/scores';
import {parseRangeSnapshot} from '@/data/snapshots';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';
import {formatDuration, formatRelativeDay} from '@/lib/format';

/**
 * Practice history list (N6), newest first and grouped by day, laid out like an agenda: the
 * start time in a column on the left, the score with part · range · tempo in the middle, and
 * how long on the right. No thumbnail, so it doesn't look like the score list. Each row
 * opens its result.
 * TODO(needs confirmation: api-spec §5.C): sessions carry no result summary, so scores
 * (음정 92% …) are not shown here; reading every report would be one call per row.
 * "선택" switches to selection mode (check circles, select all, delete the selected), the
 * same pattern as the system Photos and Mail apps.
 * TODO(needs confirmation: plan.md 1.2 N6): no mockup for the history list yet.
 */
async function loadHistory(userId: string) {
  const sessions = await listPracticeSessions(userId);
  const versions = new Map<string, Promise<Schemas['ScoreVersion']>>();
  const scores = new Map<string, Promise<Schemas['Score']>>();
  const parts = new Map<string, Promise<Schemas['ScorePart']>>();
  const notations = new Map<string, ReturnType<typeof loadPartNotation>>();
  const once = <T,>(
    map: Map<string, Promise<T>>,
    key: string,
    load: () => Promise<T>,
  ) => {
    let value = map.get(key);
    if (!value) {
      value = load();
      map.set(key, value);
    }
    return value;
  };
  // Sessions only carry ids, so each row looks up its score, part and measure numbers
  // (shared between sessions of the same score and part).
  const rows = await Promise.all(
    sessions.map(async session => {
      const version = await once(versions, session.versionId, () =>
        getVersion(session.versionId),
      );
      const [score, part, rangeLabel] = await Promise.all([
        once(scores, version.scoreId, () => getScore(version.scoreId)),
        once(parts, session.scorePartId, () =>
          getScorePart(session.scorePartId),
        ),
        rangeLabelOf(session, () =>
          once(notations, `${session.versionId}|${session.scorePartId}`, () =>
            loadPartNotation(session.versionId, session.scorePartId),
          ),
        ),
      ]);
      return {session, score, part, rangeLabel};
    }),
  );
  return rows.sort((a, b) =>
    b.session.startedAt.localeCompare(a.session.startedAt),
  );
}

/** "전체", "9–48마디", "B 17–32마디"; null when the range can't be read. */
async function rangeLabelOf(
  session: Schemas['PracticeSession'],
  notation: () => ReturnType<typeof loadPartNotation>,
): Promise<string | null> {
  const range = parseRangeSnapshot(session.rangeSnapshot);
  if (!range) return null;
  if (range.mode === 'ALL') return '전체';
  const {measures} = await notation().catch(() => ({measures: []}));
  const number = (id: string) =>
    measures.find(m => m.measureId === id)?.displayNumber;
  const start = number(range.startMeasureId);
  const end = number(range.endMeasureId);
  const span = start && end ? `${start}–${end}마디` : '';
  const label =
    range.mode === 'LETTER' ? `${range.letter ?? ''} ${span}`.trim() : span;
  return label || null;
}

type HistoryRow = Awaited<ReturnType<typeof loadHistory>>[number];

/** "20:05" */
function timeOf(iso: string): string {
  const date = new Date(iso);
  return `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes(),
  ).padStart(2, '0')}`;
}

/** Rows split into "오늘", "어제", "12월 17일" sections, keeping their order. */
function byDay(rows: HistoryRow[]) {
  const days: {label: string; rows: HistoryRow[]}[] = [];
  for (const row of rows) {
    const label = formatRelativeDay(row.session.startedAt);
    const last = days[days.length - 1];
    if (last?.label === label) last.rows.push(row);
    else days.push({label, rows: [row]});
  }
  return days;
}

export default function HistoryScreen() {
  const user = useCurrentUser();
  const {data, error, loading, reload} = useAsync(
    `history|${user.userId}`,
    () => loadHistory(user.userId),
  );
  useReloadOnFocus(reload);

  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirming, setConfirming] = useState(false);

  const exitSelection = useCallback(() => {
    setSelecting(false);
    setSelected(new Set());
  }, []);
  // Leaving the screen ends selection mode, as in the system apps.
  useFocusEffect(useCallback(() => exitSelection, [exitSelection]));

  const rows = useMemo(() => data ?? [], [data]);
  const days = useMemo(() => byDay(rows), [rows]);
  const allSelected = rows.length > 0 && selected.size === rows.length;

  const toggle = (sessionId: string) =>
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(sessionId)) next.delete(sessionId);
      else next.add(sessionId);
      return next;
    });

  const deleteSelected = async () => {
    const ids = [...selected];
    const results = await Promise.allSettled(
      ids.map(id => deletePracticeSession(id)),
    );
    const failed = ids.filter((_, i) => results[i].status === 'rejected');
    reload();
    if (failed.length === 0) {
      setConfirming(false);
      exitSelection();
      return;
    }
    // Keep only the ones that failed selected, so trying again retries just those.
    setSelected(new Set(failed));
    const firstError = results.find(r => r.status === 'rejected') as
      PromiseRejectedResult | undefined;
    throw new Error(
      `${ids.length}개 중 ${failed.length}개를 삭제하지 못했어요. ${errorMessage(
        firstError?.reason,
      )}`,
    );
  };

  const header = selecting ? (
    <ScreenHeader
      title={selected.size > 0 ? `${selected.size}개 선택됨` : '항목 선택'}
      right={
        <>
          <Button
            label={allSelected ? '전체 해제' : '전체 선택'}
            variant="muted"
            onPress={() =>
              setSelected(
                allSelected
                  ? new Set()
                  : new Set(rows.map(r => r.session.sessionId)),
              )
            }
          />
          <Button label="취소" onPress={exitSelection} />
        </>
      }
    />
  ) : (
    <ScreenHeader
      title="기록"
      right={
        rows.length > 0 ? (
          <Button label="선택" onPress={() => setSelecting(true)} />
        ) : undefined
      }
    />
  );

  return (
    <>
      {header}
      {loading && !data ? (
        <LoadingView />
      ) : error || !data ? (
        <ErrorView message={errorMessage(error)} onRetry={reload} />
      ) : rows.length === 0 ? (
        <ScreenBody>
          <EmptyView
            title="아직 연습 기록이 없어요"
            body="연습을 마치면 결과가 여기에 쌓여요."
          />
        </ScreenBody>
      ) : (
        <ScreenBody>
          {days.map(day => (
            <View key={day.label}>
              <AppText style={styles.dayLabel}>{day.label}</AppText>
              {day.rows.map(({session, score, part, rangeLabel}) => (
                <ListRow
                  key={session.sessionId}
                  // Agenda layout: the time in a fixed column on the left, the score in
                  // the middle, how long on the right; reads as a log, not a score list.
                  leading={
                    <AppText style={styles.time}>
                      {timeOf(session.startedAt)}
                    </AppText>
                  }
                  title={score.title}
                  badge={
                    session.sessionStatus === 'ABORTED' ? (
                      <Chip label="중단됨" />
                    ) : undefined
                  }
                  subtitle={[part.partName, rangeLabel, `♩${session.bpm}`]
                    .filter(Boolean)
                    .join(' · ')}
                  accessibilityLabel={`${day.label} ${timeOf(session.startedAt)} ${score.title} ${part.partName}`}
                  selected={
                    selecting ? selected.has(session.sessionId) : undefined
                  }
                  onPress={() =>
                    selecting
                      ? toggle(session.sessionId)
                      : router.push(Routes.practiceResult(session.sessionId))
                  }
                  trailing={
                    <View style={styles.trailing}>
                      <AppText style={styles.duration}>
                        {formatDuration(session.creditedSeconds)}
                      </AppText>
                      {selecting ? null : (
                        <Icon
                          name="next"
                          size={20}
                          color={Colors.textSecondary}
                        />
                      )}
                    </View>
                  }
                />
              ))}
            </View>
          ))}
        </ScreenBody>
      )}

      {selecting ? (
        <View style={styles.actionBar}>
          <AppText variant="caption">
            {selected.size > 0
              ? `${selected.size}개를 선택했어요`
              : '삭제할 기록을 선택하세요'}
          </AppText>
          <Button
            label={selected.size > 0 ? `삭제 (${selected.size})` : '삭제'}
            variant="danger"
            disabled={selected.size === 0}
            onPress={() => setConfirming(true)}
          />
        </View>
      ) : null}

      {confirming ? (
        <ConfirmDialog
          title={`연습 기록 ${selected.size}개를 삭제할까요?`}
          body="회차·결과·문제 마디가 함께 지워지고, 연습시간 합계에서도 빠져요. 되돌릴 수 없어요."
          confirmLabel="삭제"
          destructive
          describeError={e => (e instanceof Error ? e.message : String(e))}
          onClose={() => setConfirming(false)}
          onConfirm={deleteSelected}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  time: {
    width: 52,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  trailing: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  duration: {fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums']},
  dayLabel: {
    marginTop: Spacing.lg,
    marginBottom: Spacing.xs,
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    backgroundColor: Colors.background,
  },
});
