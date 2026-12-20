import {router, useFocusEffect} from 'expo-router';
import {useCallback, useMemo, useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {ScoreThumbnail} from '@/components/score/score-thumbnail';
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
import {LIST_THUMB_WIDTH, ListRow} from '@/components/ui/list-row';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Spacing} from '@/constants/theme';
import {deletePracticeSession, listPracticeSessions} from '@/data/practice';
import {getScore, getScorePart, getVersion} from '@/data/scores';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';
import {formatDuration, formatRelativeDay} from '@/lib/format';

/**
 * Practice history list (N6), newest first and grouped by day. Each row opens its result.
 * "선택" switches to selection mode (check circles, select all, delete the selected), the
 * same pattern as the system Photos and Mail apps.
 * TODO(needs confirmation: plan.md 1.2 N6): no mockup for the history list yet.
 */
async function loadHistory(userId: string) {
  const sessions = await listPracticeSessions(userId);
  // Sessions only carry ids, so each row looks up its score and part.
  const rows = await Promise.all(
    sessions.map(async session => {
      const version = await getVersion(session.versionId);
      const [score, part] = await Promise.all([
        getScore(version.scoreId),
        getScorePart(session.scorePartId),
      ]);
      return {session, score, part};
    }),
  );
  return rows.sort((a, b) =>
    b.session.startedAt.localeCompare(a.session.startedAt),
  );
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
              {day.rows.map(({session, score, part}) => (
                <ListRow
                  key={session.sessionId}
                  thumbnail={
                    <ScoreThumbnail
                      versionId={session.versionId}
                      scorePartId={session.scorePartId}
                      width={LIST_THUMB_WIDTH}
                    />
                  }
                  title={score.title}
                  badge={
                    session.sessionStatus === 'ABORTED' ? (
                      <Chip label="중단됨" />
                    ) : undefined
                  }
                  subtitle={`${part.partName} · ♩=${session.bpm}`}
                  meta={`${timeOf(session.startedAt)} · ${formatDuration(
                    session.creditedSeconds,
                  )} 연습`}
                  accessibilityLabel={`${day.label} ${timeOf(session.startedAt)} ${score.title} ${part.partName}`}
                  selected={
                    selecting ? selected.has(session.sessionId) : undefined
                  }
                  onPress={() =>
                    selecting
                      ? toggle(session.sessionId)
                      : router.push(Routes.practiceResult(session.sessionId))
                  }
                  actions={
                    selecting ? undefined : (
                      <Icon
                        name="next"
                        size={20}
                        color={Colors.textSecondary}
                      />
                    )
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
