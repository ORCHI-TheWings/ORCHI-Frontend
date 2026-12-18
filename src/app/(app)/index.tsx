import {router} from 'expo-router';
import {SymbolView} from 'expo-symbols';
import {useState} from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {ScoreThumbnail} from '@/components/score/score-thumbnail';
import {Chip} from '@/components/ui/controls';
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
import {Colors, Radius, Spacing} from '@/constants/theme';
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
  getVersion,
  listScoreParts,
  listUserScores,
} from '@/data/scores';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';
import {formatHours, formatMonthDay, formatRelativeDay} from '@/lib/format';

type ScoreCardData = {
  score: Schemas['UserScoreItem'];
  activeVersion: Schemas['ScoreVersion'] | null;
  firstPartId: string | undefined;
  updatedSincePractice: boolean;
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
  return Promise.all(
    scores.slice(0, 6).map(async score => {
      const [activeVersion, parts] = await Promise.all([
        getActiveVersion(score.scoreId).catch(() => null),
        listScoreParts(score.scoreId).catch(() => []),
      ]);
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
      };
    }),
  );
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

async function loadStats(userId: string) {
  const today = todayLocalDate();
  const [daily, lifetime] = await Promise.all([
    getPracticeStats(userId, today, today),
    getLifetimeStats(userId),
  ]);
  return {
    todaySeconds: daily.totalSeconds,
    totalSeconds: lifetime.totalSeconds,
  };
}

export default function HomeScreen() {
  const user = useCurrentUser();
  const label = useAsync(`membership|${user.userId}`, () =>
    membershipLabel(user.userId).catch(() => null),
  );
  const scores = useAsync(`home-scores|${user.userId}`, () =>
    loadScores(user.userId),
  );
  const announcements = useAsync(`home-ann|${user.userId}`, () =>
    loadAnnouncements(user.userId),
  );
  const stats = useAsync(`home-stats|${user.userId}`, () =>
    loadStats(user.userId),
  );
  useReloadOnFocus(stats.reload);
  useReloadOnFocus(scores.reload);
  useReloadOnFocus(announcements.reload);
  const [gridWidth, setGridWidth] = useState(0);
  const columns = gridWidth >= 560 ? 2 : 1;
  const cardWidth = columns === 2 ? (gridWidth - Spacing.md) / 2 : gridWidth;

  return (
    <>
      <ScreenHeader
        title="ORCI"
        right={
          <>
            {label.data ? (
              <AppText variant="caption" numberOfLines={1}>
                {label.data}
              </AppText>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="설정"
              onPress={() => router.navigate(Routes.settings)}
              hitSlop={8}
            >
              <SymbolView
                name="person"
                size={22}
                tintColor={Colors.text}
                fallback={<AppText>설정</AppText>}
              />
            </Pressable>
          </>
        }
      />
      <ScreenBody>
        {/* TODO(needs confirmation: plan.md 1.2 N3): "악보 업로드 (PDF·사진)" is out of the
            demo scope (no upload screen yet), so the button is not shown. */}
        <View style={styles.stats}>
          {/* Decision HIST-005: the streak card is replaced by daily practice time. */}
          <StatCard
            label="오늘 연습시간"
            value={stats.data ? formatHours(stats.data.todaySeconds) : '–'}
          />
          <StatCard
            label="총 연습시간"
            value={stats.data ? formatHours(stats.data.totalSeconds) : '–'}
          />
        </View>

        <Section title="최근 악보">
          <View
            style={styles.grid}
            onLayout={(event: LayoutChangeEvent) =>
              setGridWidth(event.nativeEvent.layout.width)
            }
          >
            {scores.loading ? (
              <LoadingView />
            ) : scores.error ? (
              <ErrorView
                message={errorMessage(scores.error)}
                onRetry={scores.reload}
              />
            ) : scores.data && scores.data.length === 0 ? (
              <EmptyView title="아직 악보가 없어요" />
            ) : gridWidth > 0 ? (
              scores.data?.map(item => (
                <ScoreCard
                  key={item.score.scoreId}
                  item={item}
                  width={cardWidth}
                />
              ))
            ) : null}
          </View>
        </Section>

        <Section title="공지">
          {announcements.loading ? (
            <LoadingView />
          ) : announcements.error ? (
            <ErrorView
              message={errorMessage(announcements.error)}
              onRetry={announcements.reload}
            />
          ) : announcements.data && announcements.data.length > 0 ? (
            <View>
              {announcements.data.map(a => (
                // TODO(needs confirmation: plan.md 1.2 N10): no announcement detail screen yet.
                <View key={a.announcementId} style={styles.announcement}>
                  <Chip label={a.groupName} />
                  <AppText style={styles.flex} numberOfLines={2}>
                    {a.body}
                  </AppText>
                  <AppText variant="caption">
                    {formatMonthDay(a.createdAt)}
                  </AppText>
                </View>
              ))}
            </View>
          ) : (
            <AppText variant="caption">새 공지가 없어요.</AppText>
          )}
        </Section>
      </ScreenBody>
    </>
  );
}

function StatCard({label, value}: {label: string; value: string}) {
  return (
    <View style={styles.statCard}>
      <AppText variant="caption">{label}</AppText>
      <AppText style={styles.statValue}>{value}</AppText>
    </View>
  );
}

function ScoreCard({item, width}: {item: ScoreCardData; width: number}) {
  const {score, activeVersion, firstPartId, updatedSincePractice} = item;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${score.title} 연습하기`}
      onPress={() =>
        router.push(Routes.practiceSetup({scoreId: score.scoreId}))
      }
      style={({pressed}) => [styles.card, {width}, pressed && styles.pressed]}
    >
      <View style={styles.cover}>
        <ScoreThumbnail
          title={score.title}
          versionId={activeVersion?.versionId}
          scorePartId={firstPartId}
          width={Math.min(170, width * 0.45)}
        />
        {updatedSincePractice ? (
          <Chip label="업데이트됨" style={styles.badge} />
        ) : null}
      </View>
      <View style={styles.cardText}>
        <AppText variant="bodyBold" numberOfLines={1}>
          {score.title} · {score.group.name}
        </AppText>
        <AppText variant="caption">
          {activeVersion
            ? `${formatRelativeDay(activeVersion.createdAt)} 업데이트 · 최신 악보`
            : '활성 악보 없음'}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  stats: {flexDirection: 'row', gap: Spacing.md, flexWrap: 'wrap'},
  statCard: {
    flexGrow: 1,
    flexBasis: 200,
    padding: Spacing.lg,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
  },
  statValue: {fontSize: 24, lineHeight: 32, fontWeight: '700'},
  grid: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md},
  card: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    overflow: 'hidden',
  },
  pressed: {opacity: 0.8},
  cover: {
    backgroundColor: Colors.surface,
    alignItems: 'center',
    paddingVertical: Spacing.md,
  },
  badge: {position: 'absolute', top: Spacing.sm, right: Spacing.sm},
  cardText: {padding: Spacing.md, gap: 2},
  announcement: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
});
