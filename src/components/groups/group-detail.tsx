import {router} from 'expo-router';
import {type ComponentRef, type ReactNode, useRef, useState} from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {AddMembersPanel} from '@/components/groups/add-members-panel';
import {Button} from '@/components/ui/button';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import {ErrorText, Select, TextField} from '@/components/ui/controls';
import {
  Dialog,
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {Icon} from '@/components/ui/icon';
import {
  anchorAt,
  type Anchor,
  type MenuEntry,
  PopupMenu,
} from '@/components/ui/menu';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Radius, Spacing} from '@/constants/theme';
import {
  confirmTextOf,
  doneTextOf,
  type GroupAction,
  runAction,
} from '@/data/group-actions';
import {type GroupNode, loadManagedTree} from '@/data/group-tree';
import {
  createSubGroup,
  deleteGroup,
  groupErrorMessage,
  leaveGroup,
  loadMembers,
  type MemberRow,
  renameGroup,
} from '@/data/groups';
import {useAsync} from '@/hooks/use-async';

type S = Schemas;

const ROLE_LABELS: Record<S['MembershipRole'], string> = {
  LEADER: '관리자',
  MEMBER: '단원',
};

const goToGroups = () =>
  router.canGoBack() ? router.back() : router.navigate(Routes.groups);

/**
 * One group (group tab C2): management (mockup 관리자 · 그룹 인원 관리) when the user leads it
 * or an ancestor, otherwise a read-only member list. On wide screens it is the right pane next
 * to the group list, which also picks the subgroup; on phones it is its own screen
 * (`standalone`) with a back arrow. Real API only.
 */
export function GroupDetail({
  groupId,
  standalone,
  onSelectGroup,
  onChanged,
}: {
  groupId: string;
  standalone: boolean;
  /** Shows another group of the same tree; null goes back to the list (group deleted). */
  onSelectGroup: (groupId: string | null) => void;
  /** Something in the tree changed (names, members, subgroups): the list reloads. */
  onChanged: () => void;
}) {
  const user = useCurrentUser();
  const tree = useAsync(`group-tree|${user.userId}|${groupId}`, () =>
    loadManagedTree(user.userId, groupId),
  );
  const header = standalone ? (
    <ScreenHeader title="그룹" onBack={goToGroups} />
  ) : null;

  if (tree.loading && !tree.data) {
    return (
      <>
        {header}
        <LoadingView />
      </>
    );
  }
  if (tree.error || !tree.data) {
    return (
      <>
        {header}
        <ErrorView message={errorMessage(tree.error)} onRetry={tree.reload} />
      </>
    );
  }
  if (!tree.data.manageable) {
    return <ReadOnlyGroup header={header} node={tree.data.rows[0]} />;
  }
  return (
    <ManageGroups
      key={groupId}
      header={header}
      userId={user.userId}
      groupId={groupId}
      rows={tree.data.rows}
      onReloadTree={tree.reload}
      onSelectGroup={onSelectGroup}
      onChanged={onChanged}
    />
  );
}

function ManageGroups({
  header,
  userId,
  groupId,
  rows,
  onReloadTree,
  onSelectGroup,
  onChanged,
}: {
  header: ReactNode;
  userId: string;
  groupId: string;
  rows: GroupNode[];
  onReloadTree: () => void;
  onSelectGroup: (groupId: string | null) => void;
  onChanged: () => void;
}) {
  const [pending, setPending] = useState<GroupAction | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [addAnchor, setAddAnchor] = useState<Anchor | null>(null);
  const [query, setQuery] = useState('');
  const addButton = useRef<ComponentRef<typeof View>>(null);
  const window = useWindowDimensions();
  const [dialog, setDialog] = useState<
    'subgroup' | 'deleteRoot' | 'leave' | null
  >(null);

  const members = useAsync(`group-members|${groupId}`, () =>
    loadMembers(groupId),
  );

  const selected = rows.find(r => r.group.groupId === groupId) ?? rows[0];
  const root = rows[0];
  const isRoot = selected.group.groupId === root.group.groupId;
  const labelOf = (node: GroupNode) =>
    [...node.path, node.group.name].join(' / ');
  const memberCount = members.data?.length ?? selected.directMemberCount;

  /** After a change: fresh member list, tree and group list, and a notice of what happened. */
  const changed = (next: Notice) => {
    setNotice(next);
    members.reload();
    onReloadTree();
    onChanged();
  };

  const ask = (action: GroupAction) => {
    setNotice(null);
    setPending(action);
  };

  return (
    <>
      {header}
      <ScreenBody>
        <GroupTitle
          node={selected}
          memberCount={memberCount}
          leaderName={leaderNameOf(members.data)}
          search={
            members.data?.length ? (
              <MemberFilter value={query} onChange={setQuery} />
            ) : null
          }
          onRenamed={name =>
            changed({text: `그룹 이름을 '${name}'(으)로 바꿨어요.`})
          }
          action={
            <View style={styles.titleActions}>
              <View ref={addButton} collapsable={false}>
                <Button
                  label="단원 추가"
                  icon="plus"
                  variant="primary"
                  onPress={() => {
                    setNotice(null);
                    addButton.current?.measureInWindow((x, y, width, height) =>
                      setAddAnchor(anchorAt({x, y, width, height}, window)),
                    );
                  }}
                />
              </View>
              <GroupMenu
                groupName={selected.group.name}
                onSubgroup={() => {
                  setNotice(null);
                  setDialog('subgroup');
                }}
                onLeave={
                  selected.myMembership ? () => setDialog('leave') : undefined
                }
                onDelete={() =>
                  isRoot
                    ? setDialog('deleteRoot')
                    : ask({
                        kind: 'deleteGroup',
                        groupId: selected.group.groupId,
                        groupName: selected.group.name,
                      })
                }
              />
            </View>
          }
        />

        {notice ? <NoticeCard notice={notice} /> : null}

        {addAnchor ? (
          <AddMembersPanel
            anchor={addAnchor}
            groupId={selected.group.groupId}
            groupName={selected.group.name}
            rows={rows}
            onClose={() => setAddAnchor(null)}
            onAdded={(text, done) => {
              changed({text});
              if (done) setAddAnchor(null);
            }}
          />
        ) : null}

        <MemberList
          userId={userId}
          groupId={selected.group.groupId}
          groupName={selected.group.name}
          members={members.data}
          loading={members.loading}
          error={members.error}
          onReload={members.reload}
          moveTargets={rows
            .filter(r => r.group.groupId !== selected.group.groupId)
            .map(r => ({value: r.group.groupId, label: labelOf(r)}))}
          onAsk={ask}
          query={query}
        />
      </ScreenBody>

      {pending ? (
        <ActionDialog
          action={pending}
          onClose={() => setPending(null)}
          onDone={() => {
            const action = pending;
            setPending(null);
            // The group shown here was deleted: its tree can't be read again, so show the
            // top group instead of reloading into an error.
            if (action.kind === 'deleteGroup') {
              onChanged();
              onSelectGroup(root.group.groupId);
              return;
            }
            changed({text: doneTextOf(action)});
          }}
        />
      ) : null}
      {dialog === 'subgroup' ? (
        <SubgroupDialog
          userId={userId}
          parents={rows.map(r => ({
            groupId: r.group.groupId,
            label: labelOf(r),
          }))}
          defaultParentId={selected.group.groupId}
          onClose={() => setDialog(null)}
          onCreated={name => {
            setDialog(null);
            changed({text: `하위 그룹 ${name}을(를) 만들었어요.`});
          }}
        />
      ) : null}
      {dialog === 'deleteRoot' ? (
        <ConfirmDialog
          title={`${root.group.name}을(를) 삭제할까요?`}
          body="삭제하면 되돌릴 수 없어요. 하위 그룹이 있거나 다른 구성원이 있으면 삭제할 수 없어요."
          confirmLabel="그룹 삭제"
          destructive
          describeError={groupErrorMessage}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await deleteGroup(root.group.groupId);
            onChanged();
            onSelectGroup(null);
          }}
        />
      ) : null}
      {dialog === 'leave' && selected.myMembership ? (
        <LeaveDialog
          groupName={selected.group.name}
          membershipId={selected.myMembership.membershipId}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </>
  );
}

function leaderNameOf(members: MemberRow[] | undefined): string | null {
  return members?.find(m => m.membership.role === 'LEADER')?.name ?? null;
}

type Notice = {text: string};

/** Confirms one action and sends it; a failure keeps the dialog open with the reason. */
function ActionDialog({
  action,
  onClose,
  onDone,
}: {
  action: GroupAction;
  onClose: () => void;
  onDone: () => void;
}) {
  const text = confirmTextOf(action);
  return (
    <ConfirmDialog
      title={text.title}
      body={text.body}
      confirmLabel={text.confirmLabel}
      destructive={text.destructive}
      describeError={groupErrorMessage}
      onClose={onClose}
      onConfirm={async () => {
        await runAction(action);
        onDone();
      }}
    />
  );
}

function NoticeCard({notice}: {notice: Notice}) {
  return (
    <View style={styles.notice} accessibilityLiveRegion="polite">
      <AppText style={styles.bold}>{notice.text}</AppText>
    </View>
  );
}

function LeaveDialog({
  groupName,
  membershipId,
  onClose,
}: {
  groupName: string;
  membershipId: string;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      title={`${groupName}에서 나갈까요?`}
      body="나가면 이 그룹의 악보와 공지를 더 볼 수 없어요. 내 연습 기록은 남아요."
      confirmLabel="그룹 나가기"
      destructive
      describeError={groupErrorMessage}
      onClose={onClose}
      onConfirm={async () => {
        await leaveGroup(membershipId);
        router.replace(Routes.groups);
      }}
    />
  );
}

/**
 * Breadcrumb, the group name (the pencil renames it in place), and one line of facts:
 * 단원 6명, 하위 그룹 2개, 관리자 김OO (light label, bold value).
 */
function GroupTitle({
  node,
  memberCount,
  leaderName,
  onRenamed,
  action,
  search,
}: {
  node: GroupNode;
  memberCount: number;
  leaderName: string | null;
  /** Without it the name can't be changed (members). */
  onRenamed?: (name: string) => void;
  action?: ReactNode;
  /** The member filter, at the right end of the facts line. */
  search?: ReactNode;
}) {
  const groupId = node.group.groupId;
  const name = node.group.name;
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(name);
  const [nameError, setNameError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);

  const confirmRename = async () => {
    const trimmed = draftName.trim();
    if (!trimmed) {
      setNameError('그룹 이름을 입력해 주세요.');
      return;
    }
    if (trimmed === name) {
      setEditing(false);
      setNameError(null);
      return;
    }
    setRenaming(true);
    setNameError(null);
    try {
      await renameGroup(groupId, trimmed);
      setEditing(false);
      onRenamed?.(trimmed);
    } catch (e) {
      setNameError(groupErrorMessage(e));
    } finally {
      setRenaming(false);
    }
  };

  const facts = [
    {label: '단원', value: `${memberCount}명`},
    node.childCount > 0
      ? {label: '하위 그룹', value: `${node.childCount}개`}
      : null,
    leaderName ? {label: '관리자', value: leaderName} : null,
  ].filter(f => f !== null);

  return (
    <View style={styles.titleWrap}>
      <View style={styles.titleBlock}>
        <View style={styles.titleText}>
          {node.path.length > 0 ? (
            <AppText variant="caption" numberOfLines={1}>
              {node.path.join(' › ')}
            </AppText>
          ) : null}
          {editing ? (
            <View style={styles.renameRow}>
              <TextField
                accessibilityLabel="그룹 이름"
                value={draftName}
                onChangeText={setDraftName}
                maxLength={50}
                autoFocus
                onSubmitEditing={confirmRename}
                containerStyle={styles.flex}
              />
              <Button
                label="취소"
                disabled={renaming}
                onPress={() => {
                  setEditing(false);
                  setDraftName(name);
                  setNameError(null);
                }}
              />
              <Button
                label="바꾸기"
                variant="primary"
                loading={renaming}
                onPress={confirmRename}
              />
            </View>
          ) : (
            <View style={styles.nameRow}>
              <AppText style={styles.groupName} numberOfLines={2}>
                {name}
              </AppText>
              {onRenamed ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="그룹 이름 바꾸기"
                  onPress={() => {
                    setDraftName(name);
                    setEditing(true);
                  }}
                  style={({pressed}) => [
                    styles.iconButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Icon name="edit" size={20} color={Colors.textFaint} />
                </Pressable>
              ) : null}
            </View>
          )}
          <ErrorText message={nameError} />
        </View>
        {action}
      </View>
      <View style={styles.factsRow}>
        <View style={styles.facts}>
          {facts.map(f => (
            <View key={f.label} style={styles.fact}>
              <AppText style={styles.factLabel}>{f.label}</AppText>
              <AppText style={styles.factValue}>{f.value}</AppText>
            </View>
          ))}
        </View>
        {search}
      </View>
    </View>
  );
}

/**
 * "⋯" next to the title: the less frequent group actions (make a subgroup, leave, delete) in a
 * small menu under the button. Members get only 그룹 나가기.
 */
function GroupMenu({
  groupName,
  onSubgroup,
  onLeave,
  onDelete,
}: {
  groupName: string;
  onSubgroup?: () => void;
  onLeave?: () => void;
  onDelete?: () => void;
}) {
  const items: MenuEntry[] = [];
  if (onSubgroup) {
    items.push({
      kind: 'item',
      key: 'subgroup',
      label: '하위 그룹 만들기',
      onPress: onSubgroup,
    });
  }
  if (onLeave) {
    items.push({
      kind: 'item',
      key: 'leave',
      label: '그룹 나가기',
      onPress: onLeave,
    });
  }
  if (onDelete) {
    // Why it may be refused is in the confirm dialog that follows.
    items.push({
      kind: 'item',
      key: 'delete',
      label: '그룹 삭제',
      destructive: true,
      onPress: onDelete,
    });
  }
  if (items.length === 0) return null;
  const entries = items.flatMap((item, i): MenuEntry[] =>
    i === 0 ? [item] : [{kind: 'divider', key: `d${i}`}, item],
  );
  return (
    <PopupMenu accessibilityLabel={`${groupName} 그룹 메뉴`} entries={entries}>
      {open => (
        <View style={[styles.moreButton, open && styles.moreButtonOpen]}>
          <Icon name="more" size={22} color={Colors.text} />
        </View>
      )}
    </PopupMenu>
  );
}

/**
 * Members with a name filter; two columns when the pane is wide enough. Each non-leader has a
 * "관리" menu: make leader, move to another group of the tree, remove.
 */
function MemberList({
  userId,
  groupId,
  groupName,
  members,
  loading,
  error,
  onReload,
  moveTargets,
  onAsk,
  query,
}: {
  userId: string;
  groupId: string;
  groupName: string;
  members: MemberRow[] | undefined;
  loading: boolean;
  error: unknown;
  onReload: () => void;
  moveTargets: {value: string; label: string}[];
  onAsk: (action: GroupAction) => void;
  query: string;
}) {
  const leaderRow = members?.find(m => m.membership.role === 'LEADER');
  const menuOf = (membership: S['Membership'], name: string) => {
    const shortName = (label: string) => label.split(' / ').pop() ?? label;
    const names = moveTargets.map(t => shortName(t.label));
    const entries: MenuEntry[] = [
      {
        kind: 'item',
        key: 'leader',
        label: '관리자로 지정',
        onPress: () =>
          onAsk({
            kind: 'leader',
            groupId,
            groupName,
            membershipId: membership.membershipId,
            userName: name,
            formerLeaderName: leaderRow?.name ?? null,
            formerLeaderIsMe: leaderRow?.membership.userId === userId,
          }),
      },
    ];
    if (moveTargets.length > 0) {
      entries.push(
        {kind: 'divider', key: 'd1'},
        {kind: 'header', key: 'move', label: '다른 그룹으로 옮기기'},
        ...moveTargets.map((t, i): MenuEntry => {
          const label = names[i];
          // Two groups with the same name: tell them apart by where they sit.
          const twin = names.filter(n => n === label).length > 1;
          return {
            kind: 'item',
            key: `move:${t.value}`,
            label,
            note: twin
              ? t.label.split(' / ').slice(0, -1).join(' › ')
              : undefined,
            onPress: () =>
              onAsk({
                kind: 'move',
                membershipId: membership.membershipId,
                userName: name,
                fromName: groupName,
                toGroupId: t.value,
                toName: label,
              }),
          };
        }),
      );
    }
    entries.push(
      {kind: 'divider', key: 'd2'},
      {
        kind: 'item',
        key: 'remove',
        label: '그룹에서 제외',
        destructive: true,
        onPress: () =>
          onAsk({
            kind: 'remove',
            groupName,
            membershipId: membership.membershipId,
            userName: name,
          }),
      },
    );
    return (
      <PopupMenu accessibilityLabel={`${name} 관리`} entries={entries}>
        {open => (
          <View style={[styles.manageButton, open && styles.manageButtonOpen]}>
            <AppText style={styles.manageText}>관리</AppText>
          </View>
        )}
      </PopupMenu>
    );
  };

  return (
    <MemberSection
      members={members}
      loading={loading}
      error={error}
      onReload={onReload}
      emptyText="아직 단원이 없어요. 위의 '단원 추가'로 이메일을 찾아 넣어 주세요."
      userId={userId}
      query={query}
      trailing={({membership, name}) =>
        membership.role === 'LEADER' ? null : menuOf(membership, name)
      }
    />
  );
}

const TWO_COLUMNS_MIN_WIDTH = 620;

/** The small name filter at the right of the facts line (search layout 3). */
function MemberFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.filter}>
      <Icon name="search" size={16} color={Colors.textFaint} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="이름으로 찾기"
        placeholderTextColor={Colors.textFaint}
        accessibilityLabel="단원 이름으로 찾기"
        autoCorrect={false}
        style={styles.filterInput}
      />
    </View>
  );
}

/** The member list shared by managers and members: filter, rows, and the loading states. */
function MemberSection({
  members,
  loading,
  error,
  onReload,
  emptyText,
  userId,
  trailing,
  footnote,
  query,
}: {
  members: MemberRow[] | undefined;
  loading: boolean;
  error: unknown;
  onReload: () => void;
  emptyText: string;
  userId: string;
  trailing?: (row: MemberRow) => ReactNode;
  footnote?: string | null;
  /** The name filter from MemberFilter. */
  query: string;
}) {
  const [width, setWidth] = useState(0);
  const twoColumns = width >= TWO_COLUMNS_MIN_WIDTH;
  // Both columns keep the same width, also when the last row has one person.
  const cellWidth = twoColumns ? (width - Spacing.xl) / 2 : undefined;
  const shown = (members ?? []).filter(m =>
    m.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <View
      style={styles.members}
      onLayout={(event: LayoutChangeEvent) =>
        setWidth(event.nativeEvent.layout.width)
      }
    >
      {loading && !members ? (
        <LoadingView />
      ) : error || !members ? (
        <ErrorView message={errorMessage(error)} onRetry={onReload} />
      ) : members.length === 0 ? (
        <AppText variant="caption" style={styles.emptyRow}>
          {emptyText}
        </AppText>
      ) : (
        <>
          {shown.length === 0 ? (
            <AppText variant="caption" style={styles.emptyRow}>
              &apos;{query.trim()}&apos;(이)라는 단원이 없어요.
            </AppText>
          ) : (
            <View
              style={[styles.memberGrid, twoColumns && styles.memberGridTwo]}
            >
              {shown.map(row => (
                <MemberCell
                  key={row.membership.membershipId}
                  row={row}
                  me={row.membership.userId === userId}
                  width={cellWidth}
                  trailing={trailing?.(row)}
                />
              ))}
            </View>
          )}
          {footnote ? <AppText variant="caption">{footnote}</AppText> : null}
        </>
      )}
    </View>
  );
}

/** One member: avatar, name (mine after a round gray "나"), 관리자 tag, and the trailing menu. */
function MemberCell({
  row,
  me,
  width,
  trailing,
}: {
  row: MemberRow;
  me: boolean;
  width: number | undefined;
  trailing: ReactNode;
}) {
  return (
    <View style={[styles.memberRow, width !== undefined && {width}]}>
      <View style={styles.avatar}>
        <AppText style={styles.avatarText}>{row.name.slice(0, 1)}</AppText>
      </View>
      <View style={styles.memberNameRow}>
        {me ? (
          <View style={styles.meBadge}>
            <AppText style={styles.meBadgeText}>나</AppText>
          </View>
        ) : null}
        <AppText style={styles.memberName} numberOfLines={1}>
          {row.name}
        </AppText>
      </View>
      {row.membership.role === 'LEADER' ? (
        <View style={styles.roleTag}>
          <AppText style={styles.roleTagText}>{ROLE_LABELS.LEADER}</AppText>
        </View>
      ) : null}
      {trailing}
    </View>
  );
}

/**
 * Creates a subgroup. The API needs a leader (createSubGroup name, leaderUserId); a leader
 * who is already in the same tree is moved into the new group (api-spec §5.2 G4). Moving a
 * LEADER is refused with 409 LEADER_SUCCESSOR_REQUIRED (§5.3 move), so the choices are the
 * parent's non-leader members only: never me (I manage this tree) and never an existing leader.
 */
function SubgroupDialog({
  userId,
  parents,
  defaultParentId,
  onClose,
  onCreated,
}: {
  userId: string;
  parents: {groupId: string; label: string}[];
  defaultParentId: string;
  onClose: () => void;
  onCreated: (name: string) => void;
}) {
  const [parentId, setParentId] = useState(
    parents.some(p => p.groupId === defaultParentId)
      ? defaultParentId
      : parents[0]?.groupId,
  );
  const [name, setName] = useState('');
  const [leaderId, setLeaderId] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const candidates = useAsync(
    parentId ? `group-members|${parentId}` : null,
    () => loadMembers(parentId ?? ''),
  );

  const options = (candidates.data ?? [])
    .filter(
      m => m.membership.userId !== userId && m.membership.role !== 'LEADER',
    )
    .map(m => ({value: m.membership.userId, label: m.name}));
  const leader = leaderId ?? options[0]?.value;

  const submit = async () => {
    const trimmed = name.trim();
    if (!parentId) {
      setError('상위 그룹을 골라 주세요.');
      return;
    }
    if (!trimmed) {
      setError('하위 그룹 이름을 입력해 주세요.');
      return;
    }
    if (!leader) {
      setError('관리자를 골라 주세요.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      await createSubGroup(parentId, trimmed, leader);
      onCreated(trimmed);
    } catch (e) {
      setError(groupErrorMessage(e));
      setCreating(false);
    }
  };

  return (
    <Dialog
      visible
      title="하위 그룹 만들기"
      onClose={creating ? () => {} : onClose}
      width={480}
      footer={
        <>
          <Button
            label="취소"
            size="lg"
            onPress={onClose}
            disabled={creating}
          />
          <Button
            label="만들기"
            variant="primary"
            size="lg"
            onPress={submit}
            loading={creating}
            disabled={!name.trim() || !leader}
          />
        </>
      }
    >
      <View style={styles.field}>
        <AppText style={styles.label}>어느 그룹 아래에 만들까요?</AppText>
        <Select
          accessibilityLabel="상위 그룹"
          options={parents.map(p => ({value: p.groupId, label: p.label}))}
          value={parentId}
          onChange={value => {
            setParentId(value);
            setLeaderId(undefined);
          }}
        />
      </View>
      <View style={styles.field}>
        <AppText style={styles.label}>하위 그룹 이름</AppText>
        <TextField
          value={name}
          onChangeText={setName}
          placeholder="예: 플루트 1st"
          maxLength={50}
          autoFocus
          accessibilityLabel="하위 그룹 이름"
        />
      </View>
      <View style={styles.field}>
        <AppText style={styles.label}>관리자</AppText>
        {candidates.loading && !candidates.data ? (
          <LoadingView />
        ) : options.length > 0 ? (
          <Select
            accessibilityLabel="하위 그룹 관리자"
            options={options}
            value={leader}
            onChange={setLeaderId}
          />
        ) : null}
        <AppText variant="caption">
          {candidates.data && options.length === 0
            ? '관리자로 고를 수 있는 구성원이 없어요. 먼저 이 그룹에 구성원을 추가해 주세요.'
            : '고른 사람은 새 하위 그룹으로 옮겨져 관리자가 돼요. 이미 관리자인 사람은 관리를 넘긴 뒤에 고를 수 있어요.'}
        </AppText>
      </View>
      <ErrorText message={error} />
    </Dialog>
  );
}

/** A group the user belongs to but doesn't manage: members only, and leaving. */
function ReadOnlyGroup({header, node}: {header: ReactNode; node: GroupNode}) {
  const user = useCurrentUser();
  const members = useAsync(`group-members|${node.group.groupId}`, () =>
    loadMembers(node.group.groupId),
  );
  const [leaving, setLeaving] = useState(false);
  const [query, setQuery] = useState('');

  return (
    <>
      {header}
      <ScreenBody>
        <GroupTitle
          node={node}
          memberCount={members.data?.length ?? node.directMemberCount}
          leaderName={leaderNameOf(members.data)}
          search={
            members.data?.length ? (
              <MemberFilter value={query} onChange={setQuery} />
            ) : null
          }
          action={
            <GroupMenu
              groupName={node.group.name}
              onLeave={node.myMembership ? () => setLeaving(true) : undefined}
            />
          }
        />
        <MemberSection
          members={members.data}
          loading={members.loading}
          error={members.error}
          onReload={members.reload}
          emptyText="아직 단원이 없어요."
          userId={user.userId}
          query={query}
        />
      </ScreenBody>
      {leaving && node.myMembership ? (
        <LeaveDialog
          groupName={node.group.name}
          membershipId={node.myMembership.membershipId}
          onClose={() => setLeaving(false)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  bold: {fontWeight: '700'},
  pressed: {opacity: 0.7},
  titleBlock: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.md,
  },
  titleText: {flex: 1, minWidth: 240, gap: Spacing.xs},
  titleActions: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  moreButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: Colors.line,
  },
  moreButtonOpen: {backgroundColor: Colors.navSelected},
  nameRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.xs},
  groupName: {fontSize: 28, lineHeight: 36, fontWeight: '700', flexShrink: 1},
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.lg,
  },
  titleWrap: {gap: Spacing.sm},
  factsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    minHeight: 36,
  },
  facts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: Spacing.lg,
    rowGap: Spacing.xs,
  },
  fact: {flexDirection: 'row', alignItems: 'baseline', gap: 6},
  factLabel: {fontSize: 14, color: Colors.textSecondary},
  factValue: {fontSize: 15, fontWeight: '700', color: Colors.text},
  renameRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  notice: {
    gap: Spacing.xs,
    padding: Spacing.lg,
    borderRadius: Radius.lg,
    backgroundColor: Colors.sidebar,
  },
  emptyRow: {paddingVertical: Spacing.md},
  members: {gap: Spacing.sm},
  filter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    width: 240,
    maxWidth: '100%',
    height: 36,
    paddingHorizontal: Spacing.md,
    borderRadius: 10,
    backgroundColor: Colors.fieldFill,
  },
  filterInput: {flex: 1, height: 36, fontSize: 14, color: Colors.text},
  memberGrid: {},
  memberGridTwo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: Spacing.xl,
  },
  manageButton: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: Colors.line,
  },
  manageButtonOpen: {backgroundColor: Colors.navSelected},
  manageText: {fontSize: 13, fontWeight: '700', color: Colors.text},
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 60,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.fieldFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {fontSize: 14, fontWeight: '700', color: Colors.textSecondary},
  memberNameRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  memberName: {flexShrink: 1, fontSize: 15, fontWeight: '500'},
  meBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.navSelected,
  },
  meBadgeText: {fontSize: 11, fontWeight: '700', color: Colors.textSecondary},
  roleTag: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radius.md,
    backgroundColor: Colors.navSelected,
  },
  roleTagText: {fontSize: 12, fontWeight: '700'},
  field: {gap: Spacing.sm},
  label: {fontSize: 14, fontWeight: '700'},
});
