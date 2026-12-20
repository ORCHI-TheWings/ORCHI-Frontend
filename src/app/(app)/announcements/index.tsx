import {router} from 'expo-router';
import {View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {Chip} from '@/components/ui/controls';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {ListRow} from '@/components/ui/list-row';
import {Routes} from '@/constants/routes';
import {groupNameOf, listMyAnnouncements} from '@/data/home';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';
import {formatDateTime} from '@/lib/format';

/** Announcements of my groups and their parents, newest first (api-spec §5.4 사용자별). */
async function loadAnnouncements(userId: string) {
  const list = await listMyAnnouncements(userId);
  const names = new Map<string, string>();
  await Promise.all(
    [...new Set(list.map(a => a.groupId))].map(async groupId => {
      names.set(groupId, await groupNameOf(groupId).catch(() => '그룹'));
    }),
  );
  return list.map(a => ({...a, groupName: names.get(a.groupId) ?? '그룹'}));
}

export default function AnnouncementsScreen() {
  const user = useCurrentUser();
  const {data, error, loading, reload} = useAsync(
    `announcements|${user.userId}`,
    () => loadAnnouncements(user.userId),
  );
  useReloadOnFocus(reload);

  return (
    <>
      <ScreenHeader
        title="공지"
        onBack={() =>
          router.canGoBack() ? router.back() : router.navigate(Routes.home)
        }
      />
      {loading && !data ? (
        <LoadingView />
      ) : error || !data ? (
        <ErrorView message={errorMessage(error)} onRetry={reload} />
      ) : (
        <ScreenBody>
          {data.length === 0 ? (
            <EmptyView
              title="아직 공지가 없어요"
              body="관리자가 악보를 배포하거나 공지를 쓰면 여기에 보여요."
            />
          ) : (
            <View>
              {data.map(a => (
                <ListRow
                  key={a.announcementId}
                  title={firstLine(a.body)}
                  badge={<Chip label={a.groupName} />}
                  subtitle={formatDateTime(a.createdAt)}
                  onPress={() =>
                    router.push(Routes.announcement(a.announcementId))
                  }
                  accessibilityLabel={`${a.groupName} 공지, ${firstLine(a.body)}`}
                />
              ))}
            </View>
          )}
        </ScreenBody>
      )}
    </>
  );
}

function firstLine(body: string): string {
  return body.split('\n')[0] ?? body;
}
