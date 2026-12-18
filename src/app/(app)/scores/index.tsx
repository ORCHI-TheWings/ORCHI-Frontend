import {router} from 'expo-router';
import {StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {ScoreThumbnail} from '@/components/score/score-thumbnail';
import {Button} from '@/components/ui/button';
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
import {getActiveVersion, listScoreParts, listUserScores} from '@/data/scores';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';
import {formatRelativeDay} from '@/lib/format';

/**
 * Score list (N5). No mockup: a plain list with practice and edit entry points.
 * TODO(needs confirmation: plan.md 1.2 N5): design of the score list, and upload (N3).
 */
async function loadScores(userId: string) {
  const scores = await listUserScores(userId);
  return Promise.all(
    scores.map(async score => {
      const [active, parts] = await Promise.all([
        getActiveVersion(score.scoreId).catch(() => null),
        listScoreParts(score.scoreId).catch(() => []),
      ]);
      return {score, active, firstPartId: parts[0]?.scorePartId};
    }),
  );
}

export default function ScoresScreen() {
  const user = useCurrentUser();
  const {data, error, loading, reload} = useAsync(
    `scores-tab|${user.userId}`,
    () => loadScores(user.userId),
  );
  useReloadOnFocus(reload);

  return (
    <>
      <ScreenHeader title="악보" />
      {loading ? (
        <LoadingView />
      ) : error || !data ? (
        <ErrorView message={errorMessage(error)} onRetry={reload} />
      ) : (
        <ScreenBody>
          {data.length === 0 ? (
            <EmptyView title="아직 악보가 없어요" />
          ) : (
            data.map(({score, active, firstPartId}) => (
              <View key={score.scoreId} style={styles.row}>
                <ScoreThumbnail
                  title={score.title}
                  versionId={active?.versionId}
                  scorePartId={firstPartId}
                  width={64}
                />
                <View style={styles.info}>
                  <AppText variant="bodyBold">{score.title}</AppText>
                  <AppText variant="caption">
                    {score.group.name}
                    {active
                      ? ` · ${formatRelativeDay(active.createdAt)} 업데이트`
                      : ''}
                  </AppText>
                </View>
                <View style={styles.actions}>
                  <Button
                    label="연습하기"
                    size="sm"
                    onPress={() =>
                      router.push(
                        Routes.practiceSetup({scoreId: score.scoreId}),
                      )
                    }
                  />
                  {/* TODO(needs confirmation: api-spec §1.4 MANAGER): the list has no
                      permission field, so 편집 is shown to everyone and the server decides. */}
                  <Button
                    label="편집하기"
                    size="sm"
                    onPress={() =>
                      router.push(Routes.scoreEditor(score.scoreId))
                    }
                  />
                </View>
              </View>
            ))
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
    gap: Spacing.lg,
    paddingBottom: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    flexWrap: 'wrap',
  },
  info: {flex: 1, gap: 2, minWidth: 140},
  actions: {flexDirection: 'row', gap: Spacing.sm},
});
