import {router} from 'expo-router';
import {useState} from 'react';
import {Pressable, ScrollView, StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {CreateGroupDialog} from '@/components/groups/create-group-dialog';
import {GroupDetail} from '@/components/groups/group-detail';
import {GroupList} from '@/components/groups/group-list';
import {useShell} from '@/components/shell/app-shell';
import {Button} from '@/components/ui/button';
import {Icon} from '@/components/ui/icon';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenBody,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Radius, Spacing} from '@/constants/theme';
import {type GroupCard, groupCards, loadMyGroups} from '@/data/group-tree';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';

const LIST_PANE_WIDTH = 340;

/** The group the detail pane shows first: the given one, else the first openable group. */
function firstGroupId(cards: GroupCard[]): string | null {
  for (const card of cards) {
    if (card.header) return card.header.group.groupId;
    if (card.rows[0]) return card.rows[0].node.group.groupId;
  }
  return null;
}

/**
 * Group tab (C2). Wide screens (iPad) show the list and the chosen group side by side; phones
 * show the list, and a group opens as its own screen.
 * Team decision #25: no joining in this MVP, so the header has only "그룹 만들기".
 * TODO(needs confirmation: mockup 악단 · 단원 "공유 악보"): there is no group score list in the
 * plan yet, so 공유 악보 is left out.
 */
export function GroupsScreen({initialGroupId}: {initialGroupId?: string}) {
  const user = useCurrentUser();
  const {wide} = useShell();
  const {data, error, loading, reload} = useAsync(`groups|${user.userId}`, () =>
    loadMyGroups(user.userId),
  );
  useReloadOnFocus(reload);
  const [creating, setCreating] = useState(false);
  const [chosenId, setChosenId] = useState<string | null>(
    initialGroupId ?? null,
  );

  const cards = data ? groupCards(data) : [];
  const ids = new Set(
    cards.flatMap(c => [
      ...(c.header ? [c.header.group.groupId] : []),
      ...c.rows.map(r => r.node.group.groupId),
    ]),
  );
  // A chosen group that left the list (deleted, or I left it) falls back to the first one.
  const selectedId =
    chosenId && (ids.has(chosenId) || !data) ? chosenId : firstGroupId(cards);

  const open = (groupId: string) => {
    if (wide) setChosenId(groupId);
    else router.push(Routes.groupManage(groupId));
  };

  const listHeader = (
    <View style={styles.listHeader}>
      <AppText style={styles.listTitle}>그룹</AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="그룹 만들기"
        onPress={() => setCreating(true)}
        style={({pressed}) => [styles.addButton, pressed && styles.pressed]}
      >
        <Icon name="plus" size={20} strokeWidth={2} />
      </Pressable>
    </View>
  );

  const body =
    loading && !data ? (
      <LoadingView />
    ) : error || !data ? (
      <ErrorView message={errorMessage(error)} onRetry={reload} />
    ) : cards.length === 0 ? (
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
    ) : null;

  const list = (
    <GroupList
      cards={cards}
      selectedId={wide ? selectedId : null}
      onSelect={open}
      chevrons={!wide}
    />
  );

  return (
    <>
      {wide ? (
        <View style={styles.split}>
          <View style={styles.listPane}>
            {listHeader}
            {body ?? (
              <ScrollView contentContainerStyle={styles.listContent}>
                {list}
              </ScrollView>
            )}
          </View>
          <View style={styles.detailPane}>
            {selectedId && !body ? (
              <GroupDetail
                key={selectedId}
                groupId={selectedId}
                standalone={false}
                onSelectGroup={setChosenId}
                onChanged={reload}
              />
            ) : null}
          </View>
        </View>
      ) : (
        <>
          {listHeader}
          {body ?? <ScreenBody>{list}</ScreenBody>}
        </>
      )}

      {creating ? (
        <CreateGroupDialog
          onClose={() => setCreating(false)}
          onCreated={groupId => {
            setCreating(false);
            reload();
            // A new group starts empty, so go straight to adding members.
            open(groupId);
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  split: {flex: 1, flexDirection: 'row'},
  listPane: {
    width: LIST_PANE_WIDTH,
    borderRightWidth: 1,
    borderRightColor: Colors.line,
    backgroundColor: Colors.background,
  },
  listContent: {padding: Spacing.md, paddingTop: 0},
  detailPane: {flex: 1, minWidth: 0},
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 64,
    paddingLeft: Spacing.xl,
    paddingRight: Spacing.lg,
  },
  listTitle: {fontSize: 22, lineHeight: 30, fontWeight: '700'},
  addButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {opacity: 0.7},
});
