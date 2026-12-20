import {router} from 'expo-router';
import {View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {ScoreThumbnail} from '@/components/score/score-thumbnail';
import {Button} from '@/components/ui/button';
import {Chip} from '@/components/ui/controls';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {
  LIST_THUMB_WIDTH,
  ListRow,
  RowIconButton,
} from '@/components/ui/list-row';
import {Routes} from '@/constants/routes';
import {manageableScoreGroups} from '@/data/editor';
import {
  getActiveVersion,
  hasOpenVersion,
  listScoreParts,
  listUserScores,
} from '@/data/scores';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';
import {formatRelativeDay} from '@/lib/format';

/**
 * Score list (N5), in the same row format as the home score list. A score without an active
 * version (uploaded, not yet published) can be opened in the editor but not practiced.
 */
async function loadScores(userId: string) {
  const scores = await listUserScores(userId);
  const rows = await Promise.all(
    scores.map(async score => {
      const [active, parts] = await Promise.all([
        getActiveVersion(score.scoreId).catch(() => null),
        listScoreParts(score.scoreId).catch(() => []),
      ]);
      const open = active ? true : await hasOpenVersion(score.scoreId);
      return {score, active, firstPartId: parts[0]?.scorePartId, open};
    }),
  );
  return rows.filter(row => row.open);
}

export default function ScoresScreen() {
  const user = useCurrentUser();
  const {data, error, loading, reload} = useAsync(
    `scores-tab|${user.userId}`,
    () => loadScores(user.userId),
  );
  useReloadOnFocus(reload);
  const groupIds = [...new Set(data?.map(row => row.score.groupId) ?? [])];
  const managed = useAsync(
    groupIds.length > 0
      ? `scores-manager|${user.userId}|${groupIds.join(',')}`
      : null,
    () => manageableScoreGroups(user.userId, groupIds),
  );
  useReloadOnFocus(managed.reload);

  return (
    <>
      <ScreenHeader
        title="악보"
        right={
          <Button
            label="악보 올리기"
            variant="primary"
            onPress={() => router.push(Routes.scoreUpload)}
          />
        }
      />
      {loading ? (
        <LoadingView />
      ) : error || !data ? (
        <ErrorView
          message={errorMessage(error)}
          onRetry={() => {
            reload();
            managed.reload();
          }}
        />
      ) : (
        <ScreenBody>
          {data.length === 0 ? (
            <EmptyView
              title="아직 악보가 없어요"
              action={
                <Button
                  label="악보 올리기"
                  onPress={() => router.push(Routes.scoreUpload)}
                />
              }
            />
          ) : (
            <View>
              {data.map(({score, active, firstPartId}) => (
                <ListRow
                  key={score.scoreId}
                  onPress={() => router.push(Routes.scoreViewer(score.scoreId))}
                  accessibilityLabel={`${score.title} 악보 보기`}
                  thumbnail={
                    <ScoreThumbnail
                      versionId={active?.versionId}
                      scorePartId={firstPartId}
                      width={LIST_THUMB_WIDTH}
                    />
                  }
                  title={score.title}
                  badge={active ? undefined : <Chip label="배포 전" />}
                  subtitle={`${score.group.name}${
                    active
                      ? ` · ${formatRelativeDay(active.createdAt)} 업데이트`
                      : ''
                  }`}
                  actions={
                    <>
                      {!managed.loading && managed.data?.has(score.groupId) ? (
                        <RowIconButton
                          name="edit"
                          label={`${score.title} 편집하기`}
                          onPress={() =>
                            router.push(Routes.scoreEditor(score.scoreId))
                          }
                        />
                      ) : null}
                      {active ? (
                        <Button
                          label="연습하기"
                          variant="primary"
                          accessibilityLabel={`${score.title} 연습하기`}
                          onPress={() =>
                            router.push(
                              Routes.practiceSetup({scoreId: score.scoreId}),
                            )
                          }
                        />
                      ) : null}
                    </>
                  }
                />
              ))}
            </View>
          )}
        </ScreenBody>
      )}
    </>
  );
}
