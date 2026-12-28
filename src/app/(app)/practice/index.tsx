import {router, useFocusEffect} from 'expo-router';
import {useCallback, useMemo, useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {
  CONTINUE_CARD_COUNT,
  ContinueCards,
} from '@/components/practice/continue-cards';
import {Button} from '@/components/ui/button';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import {Chip, ErrorText} from '@/components/ui/controls';
import {Icon} from '@/components/ui/icon';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
  Section,
} from '@/components/ui/layout';
import {ListRow} from '@/components/ui/list-row';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Spacing} from '@/constants/theme';
import {
  accuracyLabel,
  byDay,
  deleteSessions,
  loadHistory,
  timeOf,
} from '@/data/history-list';
import {loadPracticeList} from '@/data/practice-list';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';
import {useStartAgain} from '@/hooks/use-start-again';
import {formatDuration} from '@/lib/format';

/**
 * 연습 탭 (연습 + 기록 in one, like a workout app): "이어서 연습" on top offers the latest
 * practices as cards that start again with the same settings, and the history below is an
 * agenda by day (time · score · part, range, tempo · how long). A record opens its result,
 * which can start the same practice again or open setup with it filled in.
 * "선택" switches the history to selection mode (check circles, select all, delete), the
 * same pattern as the system Photos and Mail apps.
 * TODO(needs confirmation: api-spec §5.C): sessions carry no result summary, so scores
 * (음정 92% …) are not shown in the history; reading every report would be one call a row.
 * TODO(needs confirmation: plan.md 1.2 N6): no mockup for this screen yet.
 */
export default function PracticeScreen() {
  const user = useCurrentUser();
  const {data, error, loading, reload} = useAsync(
    `history|${user.userId}`,
    () => loadHistory(user.userId),
  );
  const practices = useAsync(`practice-list|${user.userId}`, () =>
    loadPracticeList(user.userId, CONTINUE_CARD_COUNT),
  );
  const reloadPractices = practices.reload;
  useReloadOnFocus(
    useCallback(() => {
      reload();
      reloadPractices();
    }, [reload, reloadPractices]),
  );
  const {startAgain, startingKey, startError} = useStartAgain();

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
    const {failed, firstError} = await deleteSessions(ids);
    reload();
    practices.reload();
    if (failed.length === 0) {
      setConfirming(false);
      exitSelection();
      return;
    }
    // Keep only the ones that failed selected, so trying again retries just those.
    setSelected(new Set(failed));
    throw new Error(
      `${ids.length}개 중 ${failed.length}개를 삭제하지 못했어요. ${errorMessage(
        firstError,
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
      title="연습"
      right={
        <>
          {rows.length > 0 ? (
            <Button label="선택" onPress={() => setSelecting(true)} />
          ) : null}
          <Button
            label="새 연습"
            variant="primary"
            onPress={() => router.push(Routes.practiceSetup({}))}
          />
        </>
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
            body="악보와 범위를 골라 첫 연습을 시작해 보세요. 마친 연습은 여기에 쌓여요."
            action={
              <Button
                label="새 연습"
                variant="primary"
                onPress={() => router.push(Routes.practiceSetup({}))}
              />
            }
          />
        </ScreenBody>
      ) : (
        <ScreenBody>
          {!selecting && practices.data && practices.data.length > 0 ? (
            <Section title="이어서 연습">
              <ErrorText message={startError} />
              <ContinueCards
                items={practices.data}
                startingKey={startingKey}
                onStart={startAgain}
              />
            </Section>
          ) : null}
          <AppText style={styles.historyTitle}>기록</AppText>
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
                  subtitle={[
                    part.partName,
                    rangeLabel,
                    `♩${session.bpm}`,
                    accuracyLabel(session),
                  ]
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
  historyTitle: {
    marginTop: Spacing.xl,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
  },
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
