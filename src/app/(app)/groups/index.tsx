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
import {ListRow} from '@/components/ui/list-row';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Radius} from '@/constants/theme';
import {type GroupNode, loadMyGroups} from '@/data/group-tree';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';

/**
 * Group list (mockups 악단 · 관리자 / 단원 / 개인).
 * Team decision #25: no joining in this MVP, so the header has only "그룹 만들기".
 * Subgroups are made on the management screen, where their leader is picked.
 * TODO(needs confirmation: mockup 악단 · 단원 "공유 악보"): there is no group score list in the
 * plan yet, so 공유 악보 is left out.
 */
export default function GroupsScreen() {
  const user = useCurrentUser();
  const {data, error, loading, reload} = useAsync(`groups|${user.userId}`, () =>
    loadMyGroups(user.userId),
  );
  useReloadOnFocus(reload);
  const [creating, setCreating] = useState(false);

  const managed = data?.managed ?? [];
  const joined = data?.joined ?? [];

  return (
    <>
      <ScreenHeader
        title="그룹"
        right={
          <Button
            label="그룹 만들기"
            variant="primary"
            onPress={() => setCreating(true)}
          />
        }
      />
      {loading ? (
        <LoadingView />
      ) : error || !data ? (
        <ErrorView message={errorMessage(error)} onRetry={reload} />
      ) : (
        <ScreenBody>
          {managed.length === 0 && joined.length === 0 ? (
            <EmptyView
              title="아직 속한 그룹이 없어요"
              body="그룹을 만들거나, 관리자에게 이메일로 추가해 달라고 요청하세요."
              action={
                <Button
                  label="그룹 만들기"
                  variant="primary"
                  onPress={() => setCreating(true)}
                />
              }
            />
          ) : null}

          {managed.length > 0 ? (
            <Section title="관리하는 그룹">
              <View>
                {managed.map(node => (
                  <GroupRow key={node.group.groupId} node={node} />
                ))}
              </View>
            </Section>
          ) : null}

          {joined.length > 0 ? (
            <Section title="속한 그룹">
              <View>
                {joined.map(node => (
                  <GroupRow key={node.group.groupId} node={node} />
                ))}
              </View>
            </Section>
          ) : null}
        </ScreenBody>
      )}

      {creating ? (
        <CreateGroupDialog
          onClose={() => setCreating(false)}
          onCreated={groupId => {
            setCreating(false);
            reload();
            // A new group starts empty, so go straight to adding members.
            router.push(Routes.groupManage(groupId));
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
    <ListRow
      indent={depth}
      leading={
        <View style={[styles.avatar, depth > 0 && styles.avatarSub]}>
          <AppText style={styles.avatarText}>{group.name.slice(0, 1)}</AppText>
        </View>
      }
      title={group.name}
      badge={<Chip label={manageable ? '관리자' : '단원'} />}
      subtitle={path.length > 0 ? `${path.join(' / ')} · ${counts}` : counts}
      onPress={() => router.push(Routes.groupManage(group.groupId))}
      actions={
        <Button
          label={manageable ? '관리' : '보기'}
          onPress={() => router.push(Routes.groupManage(group.groupId))}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  avatar: {
    width: 48,
    height: 48,
    borderRadius: Radius.lg,
    backgroundColor: Colors.fieldFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSub: {width: 40, height: 40, borderRadius: 10},
  avatarText: {fontSize: 17, fontWeight: '700'},
});
