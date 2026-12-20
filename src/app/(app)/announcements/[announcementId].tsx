import {router, useLocalSearchParams} from 'expo-router';
import {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {Button} from '@/components/ui/button';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import {Chip} from '@/components/ui/controls';
import {
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Radius, Spacing} from '@/constants/theme';
import {loadMyGroups} from '@/data/group-tree';
import {getUserSummary} from '@/data/groups';
import {deleteAnnouncement, getAnnouncement, groupNameOf} from '@/data/home';
import {useAsync} from '@/hooks/use-async';
import {formatDateTime} from '@/lib/format';

/** One announcement (N10): group, author, time and the full text. */
async function loadAnnouncement(announcementId: string, userId: string) {
  const announcement = await getAnnouncement(announcementId);
  const [groupName, author, groups] = await Promise.all([
    groupNameOf(announcement.groupId).catch(() => '그룹'),
    getUserSummary(announcement.authorId).catch(() => null),
    loadMyGroups(userId).catch(() => null),
  ]);
  // Delete: the author, or a leader of the group or above (api-spec §5.4).
  const canDelete =
    announcement.authorId === userId ||
    Boolean(
      groups?.managed.some(n => n.group.groupId === announcement.groupId),
    );
  return {
    announcement,
    groupName,
    authorName: author?.displayName ?? '관리자',
    canDelete,
  };
}

export default function AnnouncementScreen() {
  const {announcementId} = useLocalSearchParams<{announcementId: string}>();
  const user = useCurrentUser();
  const {data, error, loading, reload} = useAsync(
    announcementId ? `announcement|${announcementId}` : null,
    () => loadAnnouncement(announcementId ?? '', user.userId),
  );
  const [deleting, setDeleting] = useState(false);
  const back = () =>
    router.canGoBack() ? router.back() : router.navigate(Routes.announcements);

  return (
    <>
      <ScreenHeader
        title="공지"
        onBack={back}
        right={
          data?.canDelete ? (
            <Button
              label="공지 삭제"
              variant="danger"
              onPress={() => setDeleting(true)}
            />
          ) : null
        }
      />
      {loading && !data ? (
        <LoadingView />
      ) : error || !data ? (
        <ErrorView
          message={errorMessage(error, {
            byStatus: {404: '삭제됐거나 볼 수 없는 공지예요.'},
          })}
          onRetry={reload}
        />
      ) : (
        <ScreenBody>
          <View style={styles.meta}>
            <Chip label={data.groupName} />
            <AppText variant="caption">
              {data.authorName} · {formatDateTime(data.announcement.createdAt)}
            </AppText>
          </View>
          <View style={styles.card}>
            <AppText style={styles.body} selectable>
              {data.announcement.body}
            </AppText>
          </View>
        </ScreenBody>
      )}
      {deleting && data ? (
        <ConfirmDialog
          title="이 공지를 삭제할까요?"
          body="그룹의 모든 구성원에게서 사라지고, 되돌릴 수 없어요."
          confirmLabel="삭제"
          destructive
          describeError={e =>
            errorMessage(e, {
              byStatus: {403: '이 공지를 삭제할 권한이 없어요.'},
            })
          }
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await deleteAnnouncement(data.announcement.announcementId);
            setDeleting(false);
            back();
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  meta: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  card: {
    padding: Spacing.xl,
    borderWidth: 1.5,
    borderColor: Colors.line,
    borderRadius: Radius.xl,
  },
  body: {fontSize: 17, lineHeight: 28},
});
