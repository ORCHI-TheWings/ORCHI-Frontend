/** Home data: announcements and practice-time stats (mock or API, see src/data/scores.ts). */
import {api, type Schemas} from '@/api/client';
import {unwrap} from '@/api/errors';
import {USE_MOCKS} from '@/config';
import {getGroup} from '@/data/groups';
import {localDate} from '@/lib/format';
import * as mock from '@/mocks/api';
import {mockGroupName} from '@/mocks/fixtures';

type S = Schemas;

export async function listMyAnnouncements(
  userId: string,
): Promise<S['Announcement'][]> {
  if (USE_MOCKS) return (await mock.listUserAnnouncements()).content;
  const page = await unwrap(
    api.GET('/users/{userId}/announcements', {
      params: {path: {userId}, query: {page: 0, size: 30}},
    }),
  );
  return page.content;
}

export function getAnnouncement(
  announcementId: string,
): Promise<S['Announcement']> {
  if (USE_MOCKS) return mock.getAnnouncement(announcementId);
  return unwrap(
    api.GET('/announcements/{announcementId}', {
      params: {path: {announcementId}},
    }),
  );
}

/** Author, or a leader of the announcement's group (api-spec §5.4 삭제). */
export async function deleteAnnouncement(
  announcementId: string,
): Promise<void> {
  if (USE_MOCKS) return mock.deleteAnnouncement(announcementId);
  await unwrap(
    api.DELETE('/announcements/{announcementId}', {
      params: {path: {announcementId}},
    }),
  );
}

/** Group name for an announcement tag (decision: group name instead of 전체/파트). */
export async function groupNameOf(groupId: string): Promise<string> {
  if (USE_MOCKS) {
    const name = mockGroupName(groupId);
    if (name) return name;
  }
  return (await getGroup(groupId)).name;
}

export function getPracticeStats(
  userId: string,
  from: string,
  to: string,
): Promise<S['PracticeStats']> {
  if (USE_MOCKS) return mock.getPracticeStats(from, to);
  return unwrap(
    api.GET('/users/{userId}/practice-stats', {
      params: {path: {userId}, query: {from, to}},
    }),
  );
}

export function getLifetimeStats(
  userId: string,
): Promise<S['LifetimePracticeStats']> {
  if (USE_MOCKS) return mock.getLifetimeStats();
  return unwrap(
    api.GET('/users/{userId}/practice-stats/lifetime', {
      params: {path: {userId}},
    }),
  );
}

/** Today's date in the device time zone, as the API's date strings. */
export function todayLocalDate(): string {
  // TODO(needs confirmation: api-spec §1 시각): the server counts days in User.timezone;
  // the device time zone is assumed to match it.
  return localDate(new Date());
}
