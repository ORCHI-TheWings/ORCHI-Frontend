import {router} from 'expo-router';
import {Pressable, StyleSheet, View} from 'react-native';

import type {Schemas} from '@/api/client';
import {ApiError, errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {ScoreThumbnail} from '@/components/score/score-thumbnail';
import {Button} from '@/components/ui/button';
import {Chip} from '@/components/ui/controls';
import {Icon} from '@/components/ui/icon';
import {
  LIST_THUMB_WIDTH,
  ListRow,
  RowIconButton,
} from '@/components/ui/list-row';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
  Section,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Spacing} from '@/constants/theme';
import {manageableScoreGroups} from '@/data/editor';
import {membershipLabel} from '@/data/groups';
import {
  getLifetimeStats,
  getPracticeStats,
  groupNameOf,
  listMyAnnouncements,
  todayLocalDate,
} from '@/data/home';
import {listPracticeSessions} from '@/data/practice';
import {
  getActiveVersion,
  hasOpenVersion,
  getScore,
  getScorePart,
  getVersion,
  listScoreParts,
  listUserScores,
} from '@/data/scores';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';
import {
  formatDuration,
  formatHours,
  formatRelativeDay,
  localDate,
} from '@/lib/format';

type ScoreCardData = {
  score: Schemas['UserScoreItem'];
  activeVersion: Schemas['ScoreVersion'] | null;
  firstPartId: string | undefined;
  updatedSincePractice: boolean;
  practicedAt: string | undefined;
};

async function loadScores(userId: string): Promise<ScoreCardData[]> {
  const [scores, sessions] = await Promise.all([
    listUserScores(userId),
    listPracticeSessions(userId).catch(() => []),
  ]);
  // Last practice per score, to mark scores updated since then.
  const versionScore = new Map<string, string>();
  await Promise.all(
    [...new Set(sessions.map(s => s.versionId))].map(async versionId => {
      const version = await getVersion(versionId).catch(() => null);
      if (version) versionScore.set(versionId, version.scoreId);
    }),
  );
  const lastPractice = new Map<string, string>();
  for (const session of sessions) {
    const scoreId = versionScore.get(session.versionId);
    if (!scoreId) continue;
    const prev = lastPractice.get(scoreId);
    if (!prev || prev < session.startedAt)
      lastPractice.set(scoreId, session.startedAt);
  }
  // TODO(needs confirmation: plan.md 5.1 #7): Score has no thumbnail or version summary, so
  // every card loads its active version and parts (N+1 calls against the real API).
  const rows = await Promise.all(
    scores.slice(0, 6).map(async score => {
      const [activeVersion, parts] = await Promise.all([
        getActiveVersion(score.scoreId).catch(() => null),
        listScoreParts(score.scoreId).catch(() => []),
      ]);
      const open = activeVersion ? true : await hasOpenVersion(score.scoreId);
      const practicedAt = lastPractice.get(score.scoreId);
      return {
        score,
        activeVersion,
        firstPartId: parts[0]?.scorePartId,
        // TODO(needs confirmation: plan.md 5.1 #3): "new version" has no per-user read state;
        // a score counts as updated when its active version is newer than the last practice.
        updatedSincePractice: Boolean(
          activeVersion && practicedAt && activeVersion.createdAt > practicedAt,
        ),
        practicedAt,
        open,
      };
    }),
  );
  return rows.filter(row => row.open);
}

async function loadAnnouncements(userId: string) {
  const list = await listMyAnnouncements(userId);
  const names = new Map<string, string>();
  await Promise.all(
    [...new Set(list.map(a => a.groupId))].map(async groupId => {
      names.set(groupId, await groupNameOf(groupId).catch(() => '그룹'));
    }),
  );
  return list
    .slice(0, 5)
    .map(a => ({...a, groupName: names.get(a.groupId) ?? '그룹'}));
}

/** The days of the current week up to today, Monday first, as API dates. */
function weekDaysSoFar(): string[] {
  // TODO(needs confirmation: api-spec §5.C 연습시간 통계): the week is assumed to start on
  // Monday in the device time zone.
  const today = new Date();
  const offset = (today.getDay() + 6) % 7;
  return Array.from({length: offset + 1}, (_, i) => {
    const day = new Date(today);
    day.setDate(today.getDate() - offset + i);
    return localDate(day);
  });
}

/**
 * This week's practice time. `from` may not be before the sign-up date (api-spec §5.C, 400),
 * and the app doesn't know that date (User has no createdAt). So after a 400 the week is
 * asked again from each later day: the first day the server accepts is on or after sign-up,
 * and nothing was practiced before it. Any other failure, or no day accepted, is a failure.
 * TODO(needs confirmation: api-spec §5.C): asked the backend for User.createdAt or for `from`
 * to be clamped to the sign-up date, which would make this a single call.
 */
async function loadWeekSeconds(userId: string, today: string): Promise<number> {
  const days = weekDaysSoFar();
  let lastError: unknown = null;
  for (const from of days) {
    try {
      return (await getPracticeStats(userId, from, today)).totalSeconds;
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 400)) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

/**
 * The three practice-time figures. Each one is read on its own, so one failure leaves a "–"
 * instead of emptying all three.
 */
async function loadStats(userId: string) {
  const today = todayLocalDate();
  const [daily, weekly, lifetime] = await Promise.allSettled([
    getPracticeStats(userId, today, today),
    loadWeekSeconds(userId, today),
    getLifetimeStats(userId),
  ]);
  const seconds = <T,>(
    result: PromiseSettledResult<T>,
    read: (value: T) => number,
  ): number | undefined =>
    result.status === 'fulfilled' ? read(result.value) : undefined;
  return {
    todaySeconds: seconds(daily, v => v.totalSeconds),
    weekSeconds: seconds(weekly, v => v),
    totalSeconds: seconds(lifetime, v => v.totalSeconds),
  };
}

/** Last few practice sessions with their score title and part name. */
async function loadRecent(userId: string) {
  const sessions = (await listPracticeSessions(userId))
    .slice()
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))
    .slice(0, 3);
  return Promise.all(
    sessions.map(async session => {
      const version = await getVersion(session.versionId);
      const [score, part] = await Promise.all([
        getScore(version.scoreId),
        getScorePart(session.scorePartId).catch(() => null),
      ]);
      return {session, title: score.title, partName: part?.partName};
    }),
  );
}

export default function HomeScreen() {
  const user = useCurrentUser();
  const label = useAsync(`membership|${user.userId}`, () =>
    membershipLabel(user.userId).catch(() => null),
  );
  const scores = useAsync(`home-scores|${user.userId}`, () =>
    loadScores(user.userId),
  );
  const scoreGroupIds = [
    ...new Set(scores.data?.map(item => item.score.groupId) ?? []),
  ];
  const managed = useAsync(
    scoreGroupIds.length > 0
      ? `home-manager|${user.userId}|${scoreGroupIds.join(',')}`
      : null,
    () => manageableScoreGroups(user.userId, scoreGroupIds),
  );
  const announcements = useAsync(`home-ann|${user.userId}`, () =>
    loadAnnouncements(user.userId),
  );
  const stats = useAsync(`home-stats|${user.userId}`, () =>
    loadStats(user.userId),
  );
  const recent = useAsync(`home-recent|${user.userId}`, () =>
    loadRecent(user.userId),
  );
  useReloadOnFocus(stats.reload);
  useReloadOnFocus(scores.reload);
  useReloadOnFocus(managed.reload);
  useReloadOnFocus(announcements.reload);
  useReloadOnFocus(recent.reload);

  const latest = announcements.data?.[0];

  return (
    <>
      <ScreenHeader
        title="홈"
        right={
          <>
            {label.data ? (
              <AppText variant="caption" numberOfLines={1}>
                {label.data}
              </AppText>
            ) : null}
            <RowIconButton
              name="person"
              label="설정"
              onPress={() => router.navigate(Routes.settings)}
            />
          </>
        }
      />
      <ScreenBody>
        {/* TODO(needs confirmation: plan.md 1.2 N3): "악보 업로드 (PDF·사진)" is out of the
            demo scope (no upload screen yet), so the button is not shown. */}
        {announcements.error ? (
          <ErrorView
            message={errorMessage(announcements.error)}
            onRetry={announcements.reload}
          />
        ) : latest ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`새 공지, ${latest.groupName}, ${latest.body}. 공지 모두 보기`}
            onPress={() =>
              router.push(
                announcements.data && announcements.data.length > 1
                  ? Routes.announcements
                  : Routes.announcement(latest.announcementId),
              )
            }
            style={({pressed}) => [styles.banner, pressed && styles.pressed]}
          >
            <Icon name="bell" size={20} />
            <AppText style={styles.bannerTag}>새 공지</AppText>
            <AppText style={styles.bannerText} numberOfLines={1}>
              {latest.groupName} · {latest.body}
            </AppText>
            {announcements.data && announcements.data.length > 1 ? (
              <AppText variant="caption">
                외 {announcements.data.length - 1}건 ›
              </AppText>
            ) : (
              <Icon name="next" size={16} color={Colors.textSecondary} />
            )}
          </Pressable>
        ) : null}

        {/* Decision HIST-005: the streak card is replaced by practice time. */}
        <View style={styles.stats}>
          {(
            [
              ['오늘', stats.data?.todaySeconds],
              ['이번 주', stats.data?.weekSeconds],
              ['총', stats.data?.totalSeconds],
            ] as const
          ).map(([name, seconds], index) => (
            <View
              key={name}
              style={[styles.stat, index > 0 && styles.statDivider]}
            >
              <AppText variant="caption">{name}</AppText>
              <AppText style={styles.statValue}>
                {seconds === undefined ? '–' : formatHours(seconds)}
              </AppText>
            </View>
          ))}
        </View>

        <Section
          title={scores.data ? `내 악보 ${scores.data.length}` : '내 악보'}
          right={
            <LinkText
              label="전체 보기"
              onPress={() => router.navigate(Routes.scores)}
            />
          }
        >
          {scores.loading ? (
            <LoadingView />
          ) : scores.error ? (
            <ErrorView
              message={errorMessage(scores.error)}
              onRetry={() => {
                scores.reload();
                managed.reload();
              }}
            />
          ) : scores.data && scores.data.length === 0 ? (
            <EmptyView title="아직 악보가 없어요" />
          ) : (
            <View>
              {scores.data?.map(item => (
                <ScoreRow
                  key={item.score.scoreId}
                  item={item}
                  canEdit={
                    !managed.loading &&
                    (managed.data?.has(item.score.groupId) ?? false)
                  }
                />
              ))}
            </View>
          )}
        </Section>

        <Section
          title="최근 연습"
          right={
            <LinkText
              label="기록 전체"
              onPress={() => router.navigate(Routes.history)}
            />
          }
        >
          {recent.loading ? (
            <LoadingView />
          ) : recent.error ? (
            <ErrorView
              message={errorMessage(recent.error)}
              onRetry={recent.reload}
            />
          ) : recent.data && recent.data.length > 0 ? (
            <View>
              {recent.data.map(({session, title, partName}) => (
                <Pressable
                  key={session.sessionId}
                  accessibilityRole="button"
                  accessibilityLabel={`${title} 연습 결과 보기`}
                  onPress={() =>
                    router.push(Routes.practiceResult(session.sessionId))
                  }
                  style={({pressed}) => [
                    styles.recentRow,
                    pressed && styles.pressed,
                  ]}
                >
                  <AppText style={styles.recentDate}>
                    {formatRelativeDay(session.startedAt)}
                  </AppText>
                  <AppText style={styles.recentTitle} numberOfLines={1}>
                    {title}
                    {partName ? (
                      <AppText style={styles.recentPart}> · {partName}</AppText>
                    ) : null}
                  </AppText>
                  <AppText variant="caption">
                    {formatDuration(session.creditedSeconds)}
                  </AppText>
                  <Icon name="next" size={18} color={Colors.textSecondary} />
                </Pressable>
              ))}
            </View>
          ) : (
            <AppText variant="caption">아직 연습 기록이 없어요.</AppText>
          )}
        </Section>
      </ScreenBody>
    </>
  );
}

function LinkText({label, onPress}: {label: string; onPress: () => void}) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={8}>
      <AppText style={styles.link}>{label}</AppText>
    </Pressable>
  );
}

function ScoreRow({item, canEdit}: {item: ScoreCardData; canEdit: boolean}) {
  const {score, activeVersion, firstPartId, updatedSincePractice, practicedAt} =
    item;
  return (
    <ListRow
      onPress={() => router.push(Routes.scoreViewer(score.scoreId))}
      accessibilityLabel={`${score.title} 악보 보기`}
      thumbnail={
        <ScoreThumbnail
          versionId={activeVersion?.versionId}
          scorePartId={firstPartId}
          width={LIST_THUMB_WIDTH}
        />
      }
      title={score.title}
      badge={
        !activeVersion ? (
          <Chip label="배포 전" />
        ) : updatedSincePractice ? (
          <Chip label="업데이트됨" dark />
        ) : null
      }
      subtitle={`${score.group.name} · ${
        practicedAt
          ? `${formatRelativeDay(practicedAt)} 연습`
          : '아직 연습 안 함'
      }`}
      actions={
        <>
          {canEdit ? (
            <RowIconButton
              name="edit"
              label={`${score.title} 편집하기`}
              onPress={() => router.push(Routes.scoreEditor(score.scoreId))}
            />
          ) : null}
          {activeVersion ? (
            <Button
              label="연습하기"
              variant="primary"
              accessibilityLabel={`${score.title} 연습하기`}
              onPress={() =>
                router.push(Routes.practiceSetup({scoreId: score.scoreId}))
              }
            />
          ) : null}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  pressed: {opacity: 0.7},
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: 14,
    paddingHorizontal: Spacing.lg,
    borderRadius: 14,
    backgroundColor: Colors.fieldFill,
  },
  bannerTag: {fontSize: 13, fontWeight: '700'},
  bannerText: {flex: 1, fontSize: 15},
  stats: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: 14,
  },
  stat: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 18,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  statDivider: {borderLeftWidth: 1, borderLeftColor: Colors.line},
  statValue: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  link: {fontSize: 14, fontWeight: '600', color: Colors.textSecondary},
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  recentDate: {
    width: 64,
    fontSize: 13,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  recentTitle: {flex: 1, minWidth: 0, fontSize: 15, fontWeight: '600'},
  recentPart: {fontWeight: '400', color: Colors.textSecondary},
});
