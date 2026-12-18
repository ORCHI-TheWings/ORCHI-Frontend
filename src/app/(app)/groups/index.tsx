import {router} from 'expo-router';
import {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {CreateGroupDialog} from '@/components/groups/create-group-dialog';
import {Button} from '@/components/ui/button';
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
import {Colors, Spacing} from '@/constants/theme';
import {type GroupNode, loadMyGroups} from '@/data/group-tree';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';

/**
 * Group list (mockups 악단 · 관리자 / 단원 / 개인).
 * Team decision #25: no joining in this MVP, so the header has only "그룹 만들기".
 * TODO(needs confirmation: plan.md 5.0 #26): a personal user's "개인 그룹" is not created here.
 * TODO(needs confirmation: mockup 악단 · 관리자 "열기", 악단 · 단원 "공유 악보"): there is no
 * group detail screen or group score list in the plan yet, so "열기" and 공유 악보 are left out.
 */
export default function GroupsScreen() {
  const user = useCurrentUser();
  const {data, error, loading, reload} = useAsync(`groups|${user.userId}`, () =>
    loadMyGroups(user.userId),
  );
  useReloadOnFocus(reload);
  const [dialog, setDialog] = useState<'root' | 'sub' | null>(null);

  const managed = data?.managed ?? [];
  const joined = data?.joined ?? [];

  return (
    <>
      <ScreenHeader
        title="그룹"
        right={<Button label="그룹 만들기" onPress={() => setDialog('root')} />}
      />
      {loading ? (
        <LoadingView />
      ) : error || !data ? (
        <ErrorView message={errorMessage(error)} onRetry={reload} />
      ) : (
        <ScreenBody>
          <View style={styles.intro}>
            <AppText variant="heading">내 그룹</AppText>
            <AppText variant="caption">
              {managed.length > 0
                ? '관리 권한이 있는 그룹과 하위 그룹을 확인하세요.'
                : '속한 그룹을 확인하세요.'}
            </AppText>
          </View>

          {managed.length === 0 && joined.length === 0 ? (
            <EmptyView
              title="아직 속한 그룹이 없어요"
              body="그룹을 만들거나, 관리자에게 이메일로 추가해 달라고 요청하세요."
            />
          ) : null}

          {managed.length > 0 ? (
            <Section
              title="관리하는 그룹"
              right={
                <Button
                  label="하위 그룹 만들기"
                  size="sm"
                  onPress={() => setDialog('sub')}
                />
              }
            >
              <View style={styles.list}>
                {managed.map(node => (
                  <GroupRow key={node.group.groupId} node={node} />
                ))}
              </View>
            </Section>
          ) : null}

          {joined.length > 0 ? (
            <Section title="속한 그룹">
              <View style={styles.list}>
                {joined.map(node => (
                  <GroupRow key={node.group.groupId} node={node} />
                ))}
              </View>
            </Section>
          ) : null}
        </ScreenBody>
      )}

      {dialog ? (
        <CreateGroupDialog
          userId={user.userId}
          parents={
            dialog === 'sub'
              ? managed.map(node => ({
                  groupId: node.group.groupId,
                  label: [...node.path, node.group.name].join(' / '),
                }))
              : undefined
          }
          onClose={() => setDialog(null)}
          onCreated={() => {
            setDialog(null);
            reload();
          }}
        />
      ) : null}
    </>
  );
}

function GroupRow({node}: {node: GroupNode}) {
  const {group, path, depth, memberCount, childCount, manageable} = node;
  const counts =
    childCount > 0
      ? `${memberCount}명 · 하위 그룹 ${childCount}개`
      : `${memberCount}명`;
  return (
    <View style={[styles.row, {paddingLeft: Spacing.md + depth * 16}]}>
      <View style={styles.rowInfo}>
        {path.length > 0 ? (
          <AppText variant="label" muted numberOfLines={1}>
            {path.join(' / ')}
          </AppText>
        ) : null}
        <View style={styles.rowTitle}>
          <AppText variant="bodyBold">
            {depth > 0 ? '└ ' : ''}
            {group.name}
          </AppText>
          <AppText variant="caption">{counts}</AppText>
        </View>
      </View>
      <View style={styles.rowActions}>
        <Chip label={manageable ? '관리자' : '단원'} />
        {manageable ? (
          <Button
            label="관리"
            size="sm"
            onPress={() => router.push(Routes.groupManage(group.groupId))}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: {gap: Spacing.xs},
  list: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.borderStrong,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.md,
    paddingVertical: Spacing.lg,
    paddingRight: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderStrong,
  },
  rowInfo: {flex: 1, minWidth: 180, gap: 2},
  rowTitle: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  rowActions: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
});
