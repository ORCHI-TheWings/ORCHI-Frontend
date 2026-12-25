import {router} from 'expo-router';
import {type ReactNode, useState} from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {Button} from '@/components/ui/button';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import {Checkbox, ErrorText, Select, TextField} from '@/components/ui/controls';
import {
  Dialog,
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {Icon} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Radius, Spacing} from '@/constants/theme';
import {
  type AddFailure,
  confirmTextOf,
  doneTextOf,
  type GroupAction,
  runAction,
} from '@/data/group-actions';
import {type GroupNode, loadManagedTree} from '@/data/group-tree';
import {
  createSubGroup,
  deleteGroup,
  getUserSummary,
  groupErrorMessage,
  leaveGroup,
  listGroupMemberships,
  renameGroup,
  searchUsersByEmail,
} from '@/data/groups';
import {useAsync} from '@/hooks/use-async';

type S = Schemas;

type MemberRow = {membership: S['Membership']; name: string};

const ROLE_LABELS: Record<S['MembershipRole'], string> = {
  LEADER: '관리자',
  MEMBER: '단원',
};

/**
 * Display names for a group's members.
 * TODO(needs confirmation: api-spec §5.3): memberships carry no name, so each member is read with
 * GET /users/{userId} (N+1).
 */
async function loadMembers(groupId: string): Promise<MemberRow[]> {
  const {memberships} = await listGroupMemberships(groupId);
  const rows = await Promise.all(
    memberships.map(async membership => {
      const user = await getUserSummary(membership.userId).catch(() => null);
      return {membership, name: user?.displayName ?? '이름 없음'};
    }),
  );
  // Leader first, then by name.
  return rows.sort(
    (a, b) =>
      Number(b.membership.role === 'LEADER') -
        Number(a.membership.role === 'LEADER') ||
      a.name.localeCompare(b.name, 'ko'),
  );
}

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
  const [adding, setAdding] = useState(false);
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
          role="관리자"
          onRenamed={name =>
            changed({text: `그룹 이름을 '${name}'(으)로 바꿨어요.`})
          }
          action={
            <Button
              label={adding ? '추가 닫기' : '단원 추가'}
              icon={adding ? undefined : 'plus'}
              variant={adding ? 'secondary' : 'primary'}
              onPress={() => {
                setNotice(null);
                setAdding(value => !value);
              }}
            />
          }
        />

        {notice ? <NoticeCard notice={notice} /> : null}

        {adding ? (
          <MemberSearch
            groupId={selected.group.groupId}
            groupName={selected.group.name}
            members={members.data ?? []}
            onAsk={ask}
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
        />

        <GroupSettings
          node={selected}
          blocked={selected.childCount > 0 || memberCount >= 2}
          onSubgroup={() => {
            setNotice(null);
            setDialog('subgroup');
          }}
          onLeave={selected.myMembership ? () => setDialog('leave') : undefined}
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
      </ScreenBody>

      {pending ? (
        <ActionDialog
          action={pending}
          onClose={() => setPending(null)}
          onDone={failures => {
            const action = pending;
            setPending(null);
            // The group shown here was deleted: its tree can't be read again, so show the
            // top group instead of reloading into an error.
            if (action.kind === 'deleteGroup' && failures.length === 0) {
              onChanged();
              onSelectGroup(root.group.groupId);
              return;
            }
            changed({text: doneTextOf(action), failures});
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

type Notice = {text: string; failures?: AddFailure[]};

/** Confirms one action and sends it; a failure keeps the dialog open with the reason. */
function ActionDialog({
  action,
  onClose,
  onDone,
}: {
  action: GroupAction;
  onClose: () => void;
  onDone: (failures: AddFailure[]) => void;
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
      onConfirm={async () => onDone(await runAction(action))}
    />
  );
}

function NoticeCard({notice}: {notice: Notice}) {
  const failures = notice.failures ?? [];
  return (
    <View
      style={[styles.notice, failures.length > 0 && styles.noticeFailed]}
      accessibilityLiveRegion="polite"
    >
      <AppText style={styles.bold}>{notice.text}</AppText>
      {failures.map(f => (
        <AppText key={f.userName} variant="caption">
          {f.userName}님은 추가하지 못했어요 · {f.message}
        </AppText>
      ))}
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
 * "단원 6명 · 하위 그룹 2개 · 관리자 김OO · 나는 관리자".
 */
function GroupTitle({
  node,
  memberCount,
  leaderName,
  role,
  onRenamed,
  action,
}: {
  node: GroupNode;
  memberCount: number;
  leaderName: string | null;
  role: string;
  /** Without it the name can't be changed (members). */
  onRenamed?: (name: string) => void;
  action?: ReactNode;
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
    `단원 ${memberCount}명`,
    node.childCount > 0 ? `하위 그룹 ${node.childCount}개` : null,
    leaderName ? `관리자 ${leaderName}` : null,
    `나는 ${role}`,
  ].filter(Boolean);

  return (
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
        <AppText style={styles.facts}>{facts.join(' · ')}</AppText>
      </View>
      {action}
    </View>
  );
}

/** Less frequent actions at the bottom: make a subgroup, leave, delete. */
function GroupSettings({
  node,
  blocked,
  onSubgroup,
  onLeave,
  onDelete,
}: {
  node: GroupNode;
  blocked: boolean;
  onSubgroup: () => void;
  onLeave?: () => void;
  onDelete: () => void;
}) {
  return (
    <View style={styles.settings}>
      <AppText style={styles.sectionLabel}>그룹 설정</AppText>
      <View style={styles.settingsActions}>
        <Button label="하위 그룹 만들기" icon="plus" onPress={onSubgroup} />
        {onLeave ? <Button label="그룹 나가기" onPress={onLeave} /> : null}
        <Button
          label="그룹 삭제"
          variant="danger"
          accessibilityLabel={`${node.group.name} 그룹 삭제`}
          onPress={onDelete}
        />
      </View>
      {blocked ? (
        <AppText variant="caption">
          하위 그룹이나 다른 구성원이 있으면 삭제할 수 없어요. 먼저 옮기거나
          정리해 주세요.
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * Search by email and add the checked people.
 * TODO(needs confirmation: plan.md 5.1 #28): the API matches one exact email only, so the
 * mockup's name search and the 소속 여부·상태 filters are left out.
 */
function MemberSearch({
  groupId,
  groupName,
  members,
  onAsk,
}: {
  groupId: string;
  groupName: string;
  members: MemberRow[];
  onAsk: (action: GroupAction) => void;
}) {
  const [email, setEmail] = useState('');
  const [results, setResults] = useState<S['UserSummary'][] | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async () => {
    const trimmed = email.trim();
    if (!trimmed) {
      setError('이메일을 입력해 주세요.');
      return;
    }
    setSearching(true);
    setError(null);
    try {
      setResults(await searchUsersByEmail(trimmed));
      setChecked(new Set());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSearching(false);
    }
  };

  const memberIds = new Set(members.map(m => m.membership.userId));
  const selectable = (results ?? []).filter(
    u => !memberIds.has(u.userId) && checked.has(u.userId),
  );

  return (
    <View style={styles.card}>
      <AppText style={styles.cardTitle}>단원 추가</AppText>
      <View style={styles.searchRow}>
        <TextField
          value={email}
          onChangeText={setEmail}
          placeholder="이메일 주소 전체를 입력"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          onSubmitEditing={search}
          accessibilityLabel="추가할 사람 이메일"
          containerStyle={styles.flex}
        />
        <Button label="검색" onPress={search} loading={searching} />
      </View>

      {results ? (
        <View>
          {results.length === 0 ? (
            <AppText variant="caption" style={styles.emptyRow}>
              이 이메일로 가입한 사용자가 없어요.
            </AppText>
          ) : (
            results.map(u => {
              const member = memberIds.has(u.userId);
              return (
                <View
                  key={u.userId}
                  style={[
                    styles.tableRow,
                    checked.has(u.userId) && styles.tableRowChecked,
                  ]}
                >
                  <View style={[styles.checkCell, member && styles.dimmed]}>
                    <Checkbox
                      checked={!member && checked.has(u.userId)}
                      onChange={value => {
                        if (member) return;
                        const next = new Set(checked);
                        if (value) next.add(u.userId);
                        else next.delete(u.userId);
                        setChecked(next);
                      }}
                      accessibilityLabel={`${u.displayName} 선택`}
                    />
                  </View>
                  <AppText style={styles.nameCell} numberOfLines={1}>
                    {u.displayName}
                  </AppText>
                  <AppText variant="caption">
                    {member ? '이미 소속' : '미소속'}
                  </AppText>
                </View>
              );
            })
          )}
          <View style={styles.tableFooter}>
            <AppText variant="caption">{selectable.length}명 선택</AppText>
            <Button
              label="추가"
              variant="primary"
              disabled={selectable.length === 0}
              onPress={() =>
                onAsk({
                  kind: 'add',
                  groupId,
                  groupName,
                  users: selectable.map(u => ({
                    userId: u.userId,
                    userName: u.displayName,
                  })),
                })
              }
            />
          </View>
        </View>
      ) : null}
      <ErrorText message={error} />
    </View>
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
}) {
  const leaderRow = members?.find(m => m.membership.role === 'LEADER');
  const menuOf = (membership: S['Membership'], name: string) => {
    const options = [
      {value: 'leader', label: '관리자로 지정'},
      ...moveTargets.map(t => ({
        value: `move:${t.value}`,
        label: `${t.label}(으)로 옮기기`,
      })),
      {value: 'remove', label: '그룹에서 제외'},
    ];
    const pick = (value: string) => {
      if (value === 'leader') {
        onAsk({
          kind: 'leader',
          groupId,
          groupName,
          membershipId: membership.membershipId,
          userName: name,
          formerLeaderName: leaderRow?.name ?? null,
          formerLeaderIsMe: leaderRow?.membership.userId === userId,
        });
      } else if (value === 'remove') {
        onAsk({
          kind: 'remove',
          groupName,
          membershipId: membership.membershipId,
          userName: name,
        });
      } else {
        const toGroupId = value.slice('move:'.length);
        onAsk({
          kind: 'move',
          membershipId: membership.membershipId,
          userName: name,
          fromName: groupName,
          toGroupId,
          toName:
            moveTargets
              .find(t => t.value === toGroupId)
              ?.label.split(' / ')
              .pop() ?? '',
        });
      }
    };
    return (
      <Select
        buttonLabel="관리"
        buttonSize="sm"
        accessibilityLabel={`${name} 관리`}
        options={options}
        value={undefined}
        onChange={pick}
      />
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
      trailing={({membership, name}) =>
        membership.role === 'LEADER' ? null : menuOf(membership, name)
      }
      footnote={
        leaderRow
          ? '관리자는 다른 관리자를 정한 뒤에 옮기거나 제외할 수 있어요.'
          : null
      }
    />
  );
}

const TWO_COLUMNS_MIN_WIDTH = 620;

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
}: {
  members: MemberRow[] | undefined;
  loading: boolean;
  error: unknown;
  onReload: () => void;
  emptyText: string;
  userId: string;
  trailing?: (row: MemberRow) => ReactNode;
  footnote?: string | null;
}) {
  const [query, setQuery] = useState('');
  const [width, setWidth] = useState(0);
  const twoColumns = width >= TWO_COLUMNS_MIN_WIDTH;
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
      <AppText style={styles.sectionLabel}>단원</AppText>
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
          <View style={styles.filter}>
            <Icon name="search" size={18} color={Colors.textFaint} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="단원 이름으로 찾기"
              placeholderTextColor={Colors.textFaint}
              accessibilityLabel="단원 이름으로 찾기"
              autoCorrect={false}
              style={styles.filterInput}
            />
          </View>
          {shown.length === 0 ? (
            <AppText variant="caption" style={styles.emptyRow}>
              &apos;{query.trim()}&apos;(이)라는 단원이 없어요.
            </AppText>
          ) : (
            <View
              style={[styles.memberGrid, twoColumns && styles.memberGridTwo]}
            >
              {shown.map(row => (
                <View
                  key={row.membership.membershipId}
                  style={[styles.memberRow, twoColumns && styles.memberRowHalf]}
                >
                  <View style={styles.avatar}>
                    <AppText style={styles.avatarText}>
                      {row.name.slice(0, 1)}
                    </AppText>
                  </View>
                  <AppText style={styles.memberName} numberOfLines={1}>
                    {row.name}
                    {row.membership.userId === userId ? (
                      <AppText variant="caption"> · 나</AppText>
                    ) : null}
                  </AppText>
                  {row.membership.role === 'LEADER' ? (
                    <View style={styles.roleTag}>
                      <AppText style={styles.roleTagText}>
                        {ROLE_LABELS.LEADER}
                      </AppText>
                    </View>
                  ) : null}
                  {trailing?.(row)}
                </View>
              ))}
            </View>
          )}
          {footnote ? <AppText variant="caption">{footnote}</AppText> : null}
        </>
      )}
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

  return (
    <>
      {header}
      <ScreenBody>
        <GroupTitle
          node={node}
          memberCount={members.data?.length ?? node.directMemberCount}
          leaderName={leaderNameOf(members.data)}
          role="단원"
        />
        <MemberSection
          members={members.data}
          loading={members.loading}
          error={members.error}
          onReload={members.reload}
          emptyText="아직 단원이 없어요."
          userId={user.userId}
          footnote="그룹 구성은 관리자만 바꿀 수 있어요."
        />
        {node.myMembership ? (
          <View style={styles.settings}>
            <AppText style={styles.sectionLabel}>그룹 설정</AppText>
            <View style={styles.settingsActions}>
              <Button label="그룹 나가기" onPress={() => setLeaving(true)} />
            </View>
          </View>
        ) : null}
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
  nameRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.xs},
  groupName: {fontSize: 28, lineHeight: 36, fontWeight: '700', flexShrink: 1},
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.lg,
  },
  facts: {fontSize: 15, color: Colors.textSecondary},
  renameRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  sectionLabel: {fontSize: 14, fontWeight: '700', color: Colors.textSecondary},
  card: {
    gap: Spacing.md,
    padding: Spacing.xl,
    borderWidth: 1.5,
    borderColor: Colors.line,
    borderRadius: Radius.xl,
  },
  cardTitle: {fontSize: 17, fontWeight: '700'},
  notice: {
    gap: Spacing.xs,
    padding: Spacing.lg,
    borderRadius: Radius.lg,
    backgroundColor: Colors.sidebar,
  },
  noticeFailed: {borderWidth: 1.5, borderColor: Colors.danger},
  searchRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  tableRowChecked: {backgroundColor: Colors.sidebar},
  checkCell: {width: 40},
  dimmed: {opacity: 0.35},
  nameCell: {flex: 1},
  emptyRow: {paddingVertical: Spacing.md},
  tableFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.md,
    gap: Spacing.md,
  },
  members: {gap: Spacing.sm},
  filter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: Colors.fieldFill,
  },
  filterInput: {flex: 1, minHeight: 44, fontSize: 15, color: Colors.text},
  memberGrid: {},
  memberGridTwo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: Spacing.xl,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 60,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  memberRowHalf: {width: '47%', flexGrow: 1},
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
  memberName: {flex: 1, fontSize: 15, fontWeight: '500'},
  roleTag: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radius.md,
    backgroundColor: Colors.navSelected,
  },
  roleTagText: {fontSize: 12, fontWeight: '700'},
  settings: {
    gap: Spacing.sm,
    paddingTop: Spacing.lg,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
  },
  settingsActions: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm},
  field: {gap: Spacing.sm},
  label: {fontSize: 14, fontWeight: '700'},
});
