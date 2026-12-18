import {router} from 'expo-router';
import {Pressable, StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Spacing} from '@/constants/theme';
import {listPracticeSessions} from '@/data/practice';
import {getScore, getScorePart, getVersion} from '@/data/scores';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';
import {formatDateTime, formatDuration} from '@/lib/format';

/**
 * Practice history list (N6). No mockup: a plain list that opens each result.
 * TODO(needs confirmation: plan.md 1.2 N6): design of the history list.
 */
async function loadHistory(userId: string) {
  const sessions = await listPracticeSessions(userId);
  // Sessions only carry ids, so each row looks up its score and part.
  return Promise.all(
    sessions.map(async session => {
      const version = await getVersion(session.versionId);
      const [score, part] = await Promise.all([
        getScore(version.scoreId),
        getScorePart(session.scorePartId),
      ]);
      return {session, score, part};
    }),
  );
}

export default function HistoryScreen() {
  const user = useCurrentUser();
  const {data, error, loading, reload} = useAsync(
    `history|${user.userId}`,
    () => loadHistory(user.userId),
  );

  useReloadOnFocus(reload);

  return (
    <>
      <ScreenHeader title="기록" />
      {loading ? (
        <LoadingView />
      ) : error || !data ? (
        <ErrorView message={errorMessage(error)} onRetry={reload} />
      ) : (
        <ScreenBody>
          {data.length === 0 ? (
            <EmptyView
              title="아직 연습 기록이 없어요"
              body="연습을 마치면 결과가 여기에 쌓여요."
            />
          ) : (
            <View>
              {data.map(({session, score, part}) => (
                <Pressable
                  key={session.sessionId}
                  accessibilityRole="button"
                  onPress={() =>
                    router.push(Routes.practiceResult(session.sessionId))
                  }
                  style={({pressed}) => [styles.row, pressed && styles.pressed]}
                >
                  <View style={styles.rowText}>
                    <AppText variant="bodyBold">
                      {score.title} · {part.partName}
                    </AppText>
                    <AppText variant="caption">
                      {formatDateTime(session.startedAt)} ·{' '}
                      {formatDuration(session.creditedSeconds)} · BPM{' '}
                      {session.bpm}
                      {session.sessionStatus === 'ABORTED' ? ' · 중단됨' : ''}
                    </AppText>
                  </View>
                  <AppText variant="caption">결과 보기 ›</AppText>
                </Pressable>
              ))}
            </View>
          )}
        </ScreenBody>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingVertical: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  rowText: {flex: 1, gap: Spacing.xs},
  pressed: {backgroundColor: Colors.surface},
});
