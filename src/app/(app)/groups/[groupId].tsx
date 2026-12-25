import {router, useLocalSearchParams} from 'expo-router';
import {useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {useShell} from '@/components/shell/app-shell';
import {Button} from '@/components/ui/button';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import {
  Checkbox,
  Chip,
  ErrorText,
  Select,
  TextField,
} from '@/components/ui/controls';
import {
  Dialog,
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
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
 * One group: management (mockup 관리자 · 그룹 인원 관리) when the user leads it or an ancestor,
 * otherwise a read-only member list. Real API only.
 */
export default function GroupScreen() {
  const {groupId} = useLocalSearchParams<{groupId: string}>();
  const user = useCurrentUser();
  const tree = useAsync(
    groupId ? `group-tree|${user.userId}|${groupId}` : null,
    () => loadManagedTree(user.userId, groupId),
  );

  if (tree.loading && !tree.data) {
    return (
      <>
        <ScreenHeader title="그룹" onBack={goToGroups} />
        <LoadingView />
      </>
    );
  }
  if (tree.error || !tree.data) {
    return (
      <>
        <ScreenHeader title="그룹" onBack={goToGroups} />
        <ErrorView message={errorMessage(tree.error)} onRetry={tree.reload} />
      </>
    );
  }
  if (!tree.data.manageable) {
    return <ReadOnlyGroup node={tree.data.rows[0]} />;
  }
  return (
    <ManageGroups
      userId={user.userId}
      initialGroupId={groupId}
      rows={tree.data.rows}
      onReloadTree={tree.reload}
    />
  );
}

function ManageGroups({
  userId,
  initialGroupId,
  rows,
  onReloadTree,
}: {
  userId: string;
  initialGroupId: string;
  rows: GroupNode[];
  onReloadTree: () => void;
}) {
  const {wide} = useShell();
  const [selectedId, setSelectedId] = useState(initialGroupId);
  const [pending, setPending] = useState<GroupAction | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dialog, setDialog] = useState<
    'subgroup' | 'deleteRoot' | 'leave' | null
  >(null);

  const members = useAsync(
    selectedId ? `group-members|${selectedId}` : null,
    () => loadMembers(selectedId),
  );

  const selected =
    rows.find(r => r.group.groupId === selectedId) ??
    rows.find(r => r.group.groupId === initialGroupId) ??
    rows[0];
  const root = rows[0];
  const isRoot = selected.group.groupId === root.group.groupId;
  const labelOf = (node: GroupNode) =>
    [...node.path, node.group.name].join(' / ');

  /** After a change: fresh member list and tree, and a notice of what happened. */
  const changed = (next: Notice) => {
    setNotice(next);
    members.reload();
    onReloadTree();
  };

  const ask = (action: GroupAction) => {
    setNotice(null);
    setPending(action);
  };

  return (
    <>
      <ScreenHeader
        title="그룹 관리"
        badge={<Chip label="관리자" />}
        onBack={goToGroups}
      />
      <ScreenBody>
        <AppText variant="caption">{labelOf(selected)}</AppText>
        <View style={styles.titleRow}>
          <AppText variant="heading">그룹 인원 관리</AppText>
          <Button
            label="하위 그룹 만들기"
            onPress={() => {
              setNotice(null);
              setDialog('subgroup');
            }}
          />
        </View>

        {notice ? <NoticeCard notice={notice} /> : null}

        <View style={[styles.columns, !wide && styles.columnsStacked]}>
          <View style={[styles.treeColumn, !wide && styles.treeColumnStacked]}>
            <AppText style={styles.columnTitle}>그룹 구조</AppText>
            <View style={styles.tree}>
              {rows.map(node => (
                <TreeRow
                  key={node.group.groupId}
                  name={node.group.name}
                  depth={node.depth}
                  count={node.memberCount}
                  selected={node.group.groupId === selected.group.groupId}
                  onPress={() => {
                    setNotice(null);
                    setSelectedId(node.group.groupId);
                  }}
                />
              ))}
            </View>
          </View>

          <View style={styles.mainColumn}>
            <GroupPanel
              userId={userId}
              key={selected.group.groupId}
              node={selected}
              isRoot={isRoot}
              moveTargets={rows
                .filter(r => r.group.groupId !== selected.group.groupId)
                .map(r => ({value: r.group.groupId, label: labelOf(r)}))}
              members={members.data}
              membersLoading={members.loading}
              membersError={members.error}
              onReloadMembers={members.reload}
              onAsk={ask}
              onRenamed={name =>
                changed({text: `그룹 이름을 '${name}'(으)로 바꿨어요.`})
              }
              onDeleteRoot={() => setDialog('deleteRoot')}
              onLeave={() => setDialog('leave')}
            />
          </View>
        </View>
      </ScreenBody>

      {pending ? (
        <ActionDialog
          action={pending}
          onClose={() => setPending(null)}
          onDone={failures => {
            const action = pending;
            setPending(null);
            if (action.kind === 'deleteGroup') {
              // This screen was opened on the group just deleted: its tree can't be read
              // again, so open the top group instead of reloading into an error.
              if (action.groupId === initialGroupId && failures.length === 0) {
                router.replace(Routes.groupManage(root.group.groupId));
                return;
              }
              setSelectedId(root.group.groupId);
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
            router.replace(Routes.groups);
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

function TreeRow({
  name,
  depth,
  count,
  selected,
  onPress,
}: {
  name: string;
  depth: number;
  count: number;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{selected}}
      accessibilityLabel={name}
      onPress={onPress}
      style={({pressed}) => [
        styles.treeRow,
        {paddingLeft: Spacing.md + depth * 16},
        selected && styles.treeRowSelected,
        pressed && styles.pressed,
      ]}
    >
      <AppText
        variant={selected ? 'bodyBold' : 'body'}
        numberOfLines={1}
        style={styles.treeText}
      >
        {name}
      </AppText>
      <AppText variant="caption" style={styles.treeCount}>
        {count}명
      </AppText>
    </Pressable>
  );
}

function GroupPanel({
  userId,
  node,
  isRoot,
  moveTargets,
  members,
  membersLoading,
  membersError,
  onReloadMembers,
  onAsk,
  onRenamed,
  onDeleteRoot,
  onLeave,
}: {
  userId: string;
  node: GroupNode;
  isRoot: boolean;
  moveTargets: {value: string; label: string}[];
  members: MemberRow[] | undefined;
  membersLoading: boolean;
  membersError: unknown;
  onReloadMembers: () => void;
  onAsk: (action: GroupAction) => void;
  onRenamed: (name: string) => void;
  onDeleteRoot: () => void;
  onLeave: () => void;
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
      onRenamed(trimmed);
    } catch (e) {
      setNameError(groupErrorMessage(e));
    } finally {
      setRenaming(false);
    }
  };

  const memberCount = members?.length ?? node.directMemberCount;
  const blocked = node.childCount > 0 || memberCount >= 2;

  return (
    <View style={styles.selected}>
      <View style={styles.card}>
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
          <View style={styles.panelHeader}>
            <View style={styles.flex}>
              <AppText variant="heading">{name}</AppText>
              <AppText variant="caption">
                현재 인원 {memberCount}명
                {node.childCount > 0 ? ` · 하위 그룹 ${node.childCount}개` : ''}
              </AppText>
            </View>
            <Button
              label="이름 바꾸기"
              size="sm"
              onPress={() => {
                setDraftName(name);
                setEditing(true);
              }}
            />
          </View>
        )}
        <ErrorText message={nameError} />
        <View style={styles.panelActions}>
          {node.myMembership ? (
            <Button label="그룹 나가기" size="sm" onPress={onLeave} />
          ) : null}
          <Button
            label="그룹 삭제"
            size="sm"
            variant="danger"
            onPress={() =>
              isRoot
                ? onDeleteRoot()
                : onAsk({kind: 'deleteGroup', groupId, groupName: name})
            }
          />
        </View>
        {blocked ? (
          <AppText variant="caption">
            하위 그룹이나 다른 구성원이 있으면 삭제할 수 없어요. 먼저 옮기거나
            정리해 주세요.
          </AppText>
        ) : null}
      </View>

      <MemberSearch
        groupId={groupId}
        groupName={name}
        members={members ?? []}
        onAsk={onAsk}
      />

      <MemberList
        userId={userId}
        groupId={groupId}
        groupName={name}
        members={members}
        loading={membersLoading}
        error={membersError}
        onReload={onReloadMembers}
        moveTargets={moveTargets}
        onAsk={onAsk}
      />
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
  return (
    <View style={styles.card}>
      <AppText style={styles.cardTitle}>
        현재 인원 {members?.length ?? 0}명
      </AppText>
      {loading && !members ? (
        <LoadingView />
      ) : error || !members ? (
        <ErrorView message={errorMessage(error)} onRetry={onReload} />
      ) : (
        <View>
          {members.length === 0 ? (
            <AppText variant="caption" style={styles.emptyRow}>
              아직 인원이 없어요. 위에서 이메일로 추가하세요.
            </AppText>
          ) : null}
          {members.map(({membership, name}) => {
            const leader = membership.role === 'LEADER';
            return (
              <View key={membership.membershipId} style={styles.memberRow}>
                <View style={styles.memberText}>
                  <AppText numberOfLines={1}>{name}</AppText>
                  <AppText variant="caption">
                    {ROLE_LABELS[membership.role]}
                  </AppText>
                </View>
                <View style={styles.memberActions}>
                  {leader ? (
                    <AppText variant="caption" style={styles.leaderNote}>
                      관리자는 다른 관리자를 정한 뒤에 옮기거나 제외할 수 있어요
                    </AppText>
                  ) : (
                    <>
                      <Button
                        label="관리자로 지정"
                        size="sm"
                        onPress={() =>
                          onAsk({
                            kind: 'leader',
                            groupId,
                            groupName,
                            membershipId: membership.membershipId,
                            userName: name,
                            formerLeaderName: leaderRow?.name ?? null,
                            formerLeaderIsMe:
                              leaderRow?.membership.userId === userId,
                          })
                        }
                      />
                      {moveTargets.length > 0 ? (
                        <Select
                          buttonLabel="옮기기"
                          buttonSize="sm"
                          accessibilityLabel={`${name} 다른 그룹으로 옮기기`}
                          options={moveTargets}
                          value={undefined}
                          onChange={toGroupId =>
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
                            })
                          }
                        />
                      ) : null}
                      <Button
                        label="제외"
                        size="sm"
                        variant="danger"
                        onPress={() =>
                          onAsk({
                            kind: 'remove',
                            groupName,
                            membershipId: membership.membershipId,
                            userName: name,
                          })
                        }
                      />
                    </>
                  )}
                </View>
              </View>
            );
          })}
        </View>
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
function ReadOnlyGroup({node}: {node: GroupNode}) {
  const members = useAsync(`group-members|${node.group.groupId}`, () =>
    loadMembers(node.group.groupId),
  );
  const [leaving, setLeaving] = useState(false);

  return (
    <>
      <ScreenHeader
        title={node.group.name}
        badge={<Chip label="단원" />}
        onBack={goToGroups}
        right={
          node.myMembership ? (
            <Button label="그룹 나가기" onPress={() => setLeaving(true)} />
          ) : null
        }
      />
      <ScreenBody>
        {node.path.length > 0 ? (
          <AppText variant="caption">{node.path.join(' / ')}</AppText>
        ) : null}
        <View style={styles.card}>
          <AppText style={styles.cardTitle}>
            구성원 {members.data?.length ?? node.directMemberCount}명
          </AppText>
          {members.loading && !members.data ? (
            <LoadingView />
          ) : members.error || !members.data ? (
            <ErrorView
              message={errorMessage(members.error)}
              onRetry={members.reload}
            />
          ) : (
            members.data.map(({membership, name}) => (
              <View key={membership.membershipId} style={styles.memberRow}>
                <AppText style={styles.flex} numberOfLines={1}>
                  {name}
                </AppText>
                <AppText variant="caption">
                  {ROLE_LABELS[membership.role]}
                </AppText>
              </View>
            ))
          )}
        </View>
        <AppText variant="caption">
          그룹 구성은 관리자만 바꿀 수 있어요.
        </AppText>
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  columns: {flexDirection: 'row', gap: Spacing.xl, alignItems: 'flex-start'},
  columnsStacked: {flexDirection: 'column', alignItems: 'stretch'},
  treeColumn: {width: 220, gap: Spacing.sm},
  treeColumnStacked: {width: 'auto'},
  columnTitle: {fontSize: 14, fontWeight: '700', color: Colors.textSecondary},
  tree: {
    padding: 6,
    gap: 2,
    borderRadius: Radius.xl,
    backgroundColor: Colors.sidebar,
  },
  treeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
    paddingRight: Spacing.md,
    borderRadius: 10,
  },
  treeRowSelected: {backgroundColor: Colors.navSelected},
  treeText: {flex: 1, fontSize: 15},
  treeCount: {fontVariant: ['tabular-nums']},
  mainColumn: {flex: 1, minWidth: 0, alignSelf: 'stretch'},
  selected: {gap: Spacing.lg},
  panelHeader: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  panelActions: {flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap'},
  renameRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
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
  emptyRow: {paddingVertical: Spacing.md, paddingHorizontal: Spacing.md},
  tableFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.md,
    gap: Spacing.md,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    minHeight: 56,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  memberText: {flex: 1, minWidth: 120, gap: 2},
  memberActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  leaderNote: {maxWidth: 260},
  field: {gap: Spacing.sm},
  label: {fontSize: 14, fontWeight: '700'},
});
