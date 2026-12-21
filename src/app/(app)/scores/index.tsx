import {router} from 'expo-router';
import {Pressable, StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {ScoreThumbnail} from '@/components/score/score-thumbnail';
import {Button} from '@/components/ui/button';
import {Icon} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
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
import {Colors, Radius, Spacing} from '@/constants/theme';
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
      <ScreenHeader title="악보" />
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
              body="악보 사진이나 PDF를 올리면 음표를 읽어 연습할 수 있게 만들어요."
              action={
                <Button
                  label="악보 올리기"
                  variant="primary"
                  size="lg"
                  onPress={() => router.push(Routes.scoreUpload)}
                />
              }
            />
          ) : (
            <View>
              <UploadCard />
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

/**
 * Uploading is the first thing a new user does, so it leads the list as a wide card instead
 * of a small header button (#36).
 */
function UploadCard() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="악보 올리기"
      onPress={() => router.push(Routes.scoreUpload)}
      style={({pressed}) => [styles.upload, pressed && styles.pressed]}
    >
      <View style={styles.uploadIcon}>
        <Icon name="plus" size={24} color={Colors.onPrimary} />
      </View>
      <View style={styles.uploadText}>
        <AppText style={styles.uploadTitle}>악보 올리기</AppText>
        <AppText variant="caption">
          사진이나 PDF를 올리면 음표를 읽어 연습할 수 있게 만들어요
        </AppText>
      </View>
      <Icon name="next" size={20} color={Colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  upload: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 72,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    borderRadius: Radius.lg,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.background,
  },
  pressed: {opacity: 0.7},
  uploadIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
  },
  uploadText: {flex: 1, gap: 2},
  uploadTitle: {fontSize: 17, lineHeight: 24, fontWeight: '700'},
});
