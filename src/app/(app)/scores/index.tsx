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
      <ScreenHeader
        title="악보"
        right={
          data && data.length > 0 ? (
            <Button
              label="악보 올리기"
              icon="plus"
              variant="primary"
              onPress={() => router.push(Routes.scoreUpload)}
            />
          ) : undefined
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
            <UploadCard />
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

/**
 * With no scores yet, uploading is the only thing to do: a large dashed box in the middle of
 * the screen. Once there is a score, "악보 올리기" sits in the header instead (#36).
 */
function UploadCard() {
  return (
    <View style={styles.emptyArea}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="악보 올리기"
        onPress={() => router.push(Routes.scoreUpload)}
        style={({pressed}) => [styles.upload, pressed && styles.pressed]}
      >
        <View style={styles.uploadIcon}>
          <Icon name="plus" size={28} color={Colors.onPrimary} />
        </View>
        <AppText style={styles.uploadTitle}>악보 올리기</AppText>
        <AppText variant="caption" style={styles.uploadBody}>
          아직 악보가 없어요. 사진이나 PDF를 올리면 음표를 읽어 연습할 수 있게
          만들어요.
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyArea: {
    flexGrow: 1,
    minHeight: 600,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upload: {
    width: '100%',
    maxWidth: 480,
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xl * 2,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radius.xl,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.background,
  },
  pressed: {opacity: 0.7},
  uploadIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
    marginBottom: Spacing.sm,
  },
  uploadTitle: {fontSize: 19, lineHeight: 26, fontWeight: '700'},
  uploadBody: {textAlign: 'center'},
});
