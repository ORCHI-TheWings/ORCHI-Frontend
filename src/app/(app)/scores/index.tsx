import {router} from 'expo-router';
import {type ReactNode, useState} from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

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
import {RowIconButton} from '@/components/ui/list-row';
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

const CARD_MIN_WIDTH = 220;
const CARD_GAP = Spacing.lg;

/**
 * Score list (N5) as a grid of cards: a preview of the first page, then the title and
 * details. Practice starts from the 연습 tab, so cards carry no practice button. Thumbnails appear only on score screens so this list doesn't look like the
 * practice and history lists. A score without an active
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
  const [gridWidth, setGridWidth] = useState(0);
  // As many columns as fit at about 220px each; one on phones.
  const columns = Math.max(
    1,
    Math.floor((gridWidth + CARD_GAP) / (CARD_MIN_WIDTH + CARD_GAP)),
  );
  const cardWidth = Math.floor(
    (gridWidth - CARD_GAP * (columns - 1)) / columns,
  );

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
              <View
                style={styles.grid}
                onLayout={(event: LayoutChangeEvent) =>
                  setGridWidth(event.nativeEvent.layout.width)
                }
              >
                {gridWidth > 0
                  ? data.map(({score, active, firstPartId}) => (
                      <ScoreCard
                        key={score.scoreId}
                        width={cardWidth}
                        title={score.title}
                        subtitle={`${score.group.name}${
                          active
                            ? ` · ${formatRelativeDay(active.createdAt)} 업데이트`
                            : ''
                        }`}
                        thumbnail={
                          <ScoreThumbnail
                            versionId={active?.versionId}
                            scorePartId={firstPartId}
                            width={cardWidth}
                            framed={false}
                          />
                        }
                        published={Boolean(active)}
                        editable={
                          !managed.loading &&
                          Boolean(managed.data?.has(score.groupId))
                        }
                        onOpen={() =>
                          router.push(Routes.scoreViewer(score.scoreId))
                        }
                        onEdit={() =>
                          router.push(Routes.scoreEditor(score.scoreId))
                        }
                      />
                    ))
                  : null}
              </View>
            </View>
          )}
        </ScreenBody>
      )}
    </>
  );
}

/** One score: preview on top, title and details below; tapping the card opens the viewer. */
function ScoreCard({
  width,
  title,
  subtitle,
  thumbnail,
  published,
  editable,
  onOpen,
  onEdit,
}: {
  width: number;
  title: string;
  subtitle: string;
  thumbnail: ReactNode;
  published: boolean;
  editable: boolean;
  onOpen: () => void;
  onEdit: () => void;
}) {
  return (
    <View style={[styles.card, {width}]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title} 악보 보기`}
        onPress={onOpen}
        style={({pressed}) => pressed && styles.pressed}
      >
        {/* The top of the first page, cropped to a landscape strip. */}
        <View
          style={[
            styles.preview,
            {height: Math.min(Math.round(width * 0.62), 180)},
          ]}
        >
          {thumbnail}
        </View>
        <View style={styles.cardText}>
          <View style={styles.cardTitleRow}>
            <AppText style={styles.cardTitle} numberOfLines={1}>
              {title}
            </AppText>
            {published ? null : <Chip label="배포 전" />}
          </View>
          <AppText variant="caption" numberOfLines={1}>
            {subtitle}
          </AppText>
        </View>
      </Pressable>
      {editable ? (
        <View style={styles.editButton}>
          <RowIconButton
            name="edit"
            label={`${title} 편집하기`}
            onPress={onEdit}
          />
        </View>
      ) : null}
    </View>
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
  flex: {flex: 1},
  grid: {flexDirection: 'row', flexWrap: 'wrap', gap: CARD_GAP},
  card: {
    borderWidth: 1.5,
    borderColor: Colors.line,
    borderRadius: Radius.xl,
    overflow: 'hidden',
    backgroundColor: Colors.background,
  },
  preview: {
    overflow: 'hidden',
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  cardText: {gap: 2, padding: Spacing.lg, paddingTop: Spacing.md},
  cardTitleRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  cardTitle: {flexShrink: 1, fontSize: 17, lineHeight: 24, fontWeight: '700'},
  editButton: {
    position: 'absolute',
    top: Spacing.sm,
    right: Spacing.sm,
    borderRadius: 22,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.line,
  },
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
