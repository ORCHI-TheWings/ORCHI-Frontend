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
import {Icon} from '@/components/ui/icon';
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
  applyChanges,
  type ChangeFailure,
  describeChange,
  type GroupChange,
  type GroupChangeInput,
  stageChange,
} from '@/data/group-changes';
import {type GroupNode, loadManagedTree} from '@/data/group-tree';
import {
  deleteGroup,
  getUserSummary,
  groupErrorMessage,
  leaveGroup,
  listGroupMemberships,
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
      userName={user.displayName}
      initialGroupId={groupId}
      rows={tree.data.rows}
      onReloadTree={tree.reload}
    />
  );
}

function ManageGroups({
  userId,
  userName,
  initialGroupId,
  rows,
  onReloadTree,
}: {
  userId: string;
  userName: string;
  initialGroupId: string;
  rows: GroupNode[];
  onReloadTree: () => void;
}) {
  const {wide} = useShell();
  const [selectedId, setSelectedId] = useState(initialGroupId);
  const [changes, setChanges] = useState<GroupChange[]>([]);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{
    saved: number;
    failures: ChangeFailure[];
  } | null>(null);
  const [dialog, setDialog] = useState<
    'subgroup' | 'leaveUnsaved' | 'deleteRoot' | 'leave' | null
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

  const stage = (input: GroupChangeInput) => {
    setResult(null);
    setChanges(prev => stageChange(prev, input));
  };
  const unstage = (id: string) =>
    setChanges(prev => prev.filter(c => c.id !== id));

  const nameOf = (groupId: string) => {
    const rename = changes.find(
      c => c.kind === 'rename' && c.groupId === groupId,
    );
    if (rename?.kind === 'rename') return rename.name;
    return rows.find(r => r.group.groupId === groupId)?.group.name ?? '';
  };
  const deleting = (groupId: string) =>
    changes.some(c => c.kind === 'deleteGroup' && c.groupId === groupId);

  const save = async () => {
    setSaving(true);
    const depth = (groupId: string) =>
      rows.find(r => r.group.groupId === groupId)?.depth ?? 0;
    const outcome = await applyChanges(changes, depth);
    setSaving(false);
    setResult(outcome);
    // Failed changes stay staged so they can be fixed or tried again.
    setChanges(outcome.failures.map(f => f.change));
    if (outcome.saved > 0) {
      const selectedGone = changes.some(
        c =>
          c.kind === 'deleteGroup' &&
          c.groupId === selected.group.groupId &&
          !outcome.failures.some(f => f.change.id === c.id),
      );
      if (selectedGone) setSelectedId(root.group.groupId);
      members.reload();
      onReloadTree();
    }
  };

  const back = () => {
    if (changes.length > 0) setDialog('leaveUnsaved');
    else goToGroups();
  };

  const breadcrumb = [...selected.path, nameOf(selected.group.groupId)].join(
    ' / ',
  );
  const pendingSubgroups = changes.filter(c => c.kind === 'createSub');
  const isRoot = selected.group.groupId === root.group.groupId;

  return (
    <>
      <ScreenHeader
        title="그룹 관리"
        badge={<Chip label="관리자" />}
        onBack={back}
      />
      <ScreenBody>
        <AppText variant="caption">{breadcrumb}</AppText>
        <View style={styles.titleRow}>
          <AppText variant="heading">그룹 인원 관리</AppText>
          <Button
            label="하위 그룹 만들기"
            onPress={() => setDialog('subgroup')}
          />
        </View>

        {result ? <SaveResult result={result} /> : null}

        <View style={[styles.columns, !wide && styles.columnsStacked]}>
          <View style={[styles.treeColumn, !wide && styles.treeColumnStacked]}>
            <AppText style={styles.columnTitle}>그룹 구조</AppText>
            <View style={styles.tree}>
              {rows.map(node => (
                <View key={node.group.groupId}>
                  <TreeRow
                    name={nameOf(node.group.groupId)}
                    depth={node.depth}
                    count={node.memberCount}
                    renamed={nameOf(node.group.groupId) !== node.group.name}
                    deleting={deleting(node.group.groupId)}
                    selected={node.group.groupId === selected.group.groupId}
                    onPress={() => setSelectedId(node.group.groupId)}
                  />
                  {pendingSubgroups
                    .filter(
                      c =>
                        c.kind === 'createSub' &&
                        c.parentId === node.group.groupId,
                    )
                    .map(c =>
                      c.kind === 'createSub' ? (
                        <View
                          key={c.id}
                          style={[
                            styles.treeRow,
                            styles.treeRowPending,
                            {paddingLeft: Spacing.md + (node.depth + 1) * 16},
                          ]}
                        >
                          <AppText numberOfLines={1} style={styles.treeText}>
                            {c.name}
                          </AppText>
                          <AppText variant="caption">새 그룹</AppText>
                        </View>
                      ) : null,
                    )}
                </View>
              ))}
            </View>
          </View>

          <View style={styles.mainColumn}>
            <GroupPanel
              key={selected.group.groupId}
              node={selected}
              name={nameOf(selected.group.groupId)}
              isRoot={isRoot}
              deleting={deleting(selected.group.groupId)}
              moveTargets={rows
                .filter(
                  r =>
                    r.group.groupId !== selected.group.groupId &&
                    !deleting(r.group.groupId),
                )
                .map(r => ({
                  value: r.group.groupId,
                  label: [...r.path, nameOf(r.group.groupId)].join(' / '),
                }))}
              members={members.data}
              membersLoading={members.loading}
              membersError={members.error}
              onReloadMembers={members.reload}
              changes={changes}
              onStage={stage}
              onUnstage={unstage}
              onDeleteRoot={() => setDialog('deleteRoot')}
              onLeave={() => setDialog('leave')}
            />
          </View>
        </View>
      </ScreenBody>

      {changes.length > 0 ? (
        <ChangesBar
          changes={changes}
          saving={saving}
          onUnstage={unstage}
          onReset={() => {
            setChanges([]);
            setResult(null);
          }}
          onSave={save}
        />
      ) : null}

      {dialog === 'subgroup' ? (
        <SubgroupDialog
          userId={userId}
          userName={userName}
          parents={rows
            .filter(r => !deleting(r.group.groupId))
            .map(r => ({
              groupId: r.group.groupId,
              label: [...r.path, nameOf(r.group.groupId)].join(' / '),
              name: nameOf(r.group.groupId),
            }))}
          defaultParentId={selected.group.groupId}
          onClose={() => setDialog(null)}
          onStage={input => {
            stage(input);
            setDialog(null);
          }}
        />
      ) : null}
      {dialog === 'leaveUnsaved' ? (
        <ConfirmDialog
          title="저장하지 않고 나갈까요?"
          body={`저장하지 않은 변경 ${changes.length}건이 사라져요.`}
          confirmLabel="버리고 나가기"
          destructive
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            setDialog(null);
            goToGroups();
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
  renamed,
  deleting,
  selected,
  onPress,
}: {
  name: string;
  depth: number;
  count: number;
  renamed: boolean;
  deleting: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{selected}}
      accessibilityLabel={`${name}${deleting ? ', 삭제 예정' : ''}`}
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
        style={[styles.treeText, deleting && styles.struck]}
      >
        {name}
        {renamed ? ' *' : ''}
      </AppText>
      <AppText variant="caption" style={styles.treeCount}>
        {deleting ? '삭제 예정' : `${count}명`}
      </AppText>
    </Pressable>
  );
}

function GroupPanel({
  node,
  name,
  isRoot,
  deleting,
  moveTargets,
  members,
  membersLoading,
  membersError,
  onReloadMembers,
  changes,
  onStage,
  onUnstage,
  onDeleteRoot,
  onLeave,
}: {
  node: GroupNode;
  name: string;
  isRoot: boolean;
  deleting: boolean;
  moveTargets: {value: string; label: string}[];
  members: MemberRow[] | undefined;
  membersLoading: boolean;
  membersError: unknown;
  onReloadMembers: () => void;
  changes: GroupChange[];
  onStage: (input: GroupChangeInput) => void;
  onUnstage: (id: string) => void;
  onDeleteRoot: () => void;
  onLeave: () => void;
}) {
  const groupId = node.group.groupId;
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(name);
  const [nameError, setNameError] = useState<string | null>(null);

  const confirmRename = () => {
    const trimmed = draftName.trim();
    if (!trimmed) {
      setNameError('그룹 이름을 입력해 주세요.');
      return;
    }
    onStage({kind: 'rename', groupId, before: node.group.name, name: trimmed});
    setEditing(false);
    setNameError(null);
  };

  const memberCount = members?.length ?? node.memberCount;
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
              onPress={() => {
                setEditing(false);
                setDraftName(name);
                setNameError(null);
              }}
            />
            <Button label="확인" variant="primary" onPress={confirmRename} />
          </View>
        ) : (
          <View style={styles.panelHeader}>
            <View style={styles.flex}>
              <AppText
                variant="heading"
                style={deleting ? styles.struck : undefined}
              >
                {name}
              </AppText>
              <AppText variant="caption">
                현재 인원 {memberCount}명
                {node.childCount > 0 ? ` · 하위 그룹 ${node.childCount}개` : ''}
                {name !== node.group.name
                  ? ` · 저장하면 '${name}'(으)로 바뀌어요`
                  : ''}
              </AppText>
            </View>
            <Button
              label="이름 바꾸기"
              size="sm"
              disabled={deleting}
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
            label={deleting ? '삭제 취소' : '그룹 삭제'}
            size="sm"
            variant={deleting ? 'secondary' : 'danger'}
            onPress={() =>
              isRoot
                ? onDeleteRoot()
                : onStage({kind: 'deleteGroup', groupId, groupName: name})
            }
          />
        </View>
        {blocked && !deleting ? (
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
        changes={changes}
        onStage={onStage}
      />

      <MemberList
        groupId={groupId}
        groupName={name}
        members={members}
        loading={membersLoading}
        error={membersError}
        onReload={onReloadMembers}
        moveTargets={moveTargets}
        changes={changes}
        onStage={onStage}
        onUnstage={onUnstage}
      />
    </View>
  );
}

/**
 * Search by email and stage additions.
 * TODO(needs confirmation: plan.md 5.1 #28): the API matches one exact email only, so the
 * mockup's name search and the 소속 여부·상태 filters are left out.
 */
function MemberSearch({
  groupId,
  groupName,
  members,
  changes,
  onStage,
}: {
  groupId: string;
  groupName: string;
  members: MemberRow[];
  changes: GroupChange[];
  onStage: (input: GroupChangeInput) => void;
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
  const staged = (userId: string) =>
    changes.some(
      c => c.kind === 'add' && c.groupId === groupId && c.userId === userId,
    );
  const selectable = (results ?? []).filter(
    u => !memberIds.has(u.userId) && !staged(u.userId),
  );

  const stageChecked = () => {
    for (const u of selectable) {
      if (!checked.has(u.userId)) continue;
      onStage({
        kind: 'add',
        groupId,
        groupName,
        userId: u.userId,
        userName: u.displayName,
      });
    }
    setChecked(new Set());
  };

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
              const member = members.find(
                m => m.membership.userId === u.userId,
              );
              const disabled = !!member || staged(u.userId);
              return (
                <View
                  key={u.userId}
                  style={[
                    styles.tableRow,
                    checked.has(u.userId) && styles.tableRowChecked,
                  ]}
                >
                  <View style={[styles.checkCell, disabled && styles.dimmed]}>
                    <Checkbox
                      checked={checked.has(u.userId)}
                      onChange={value => {
                        if (disabled) return;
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
                    {member
                      ? '이미 소속'
                      : staged(u.userId)
                        ? '추가 예정'
                        : '미소속'}
                  </AppText>
                </View>
              );
            })
          )}
          <View style={styles.tableFooter}>
            <AppText variant="caption">{checked.size}명 선택</AppText>
            <Button
              label="추가 목록에 담기"
              variant="primary"
              onPress={stageChecked}
              disabled={checked.size === 0}
            />
          </View>
        </View>
      ) : null}
      <ErrorText message={error} />
    </View>
  );
}

function MemberList({
  groupId,
  groupName,
  members,
  loading,
  error,
  onReload,
  moveTargets,
  changes,
  onStage,
  onUnstage,
}: {
  groupId: string;
  groupName: string;
  members: MemberRow[] | undefined;
  loading: boolean;
  error: unknown;
  onReload: () => void;
  moveTargets: {value: string; label: string}[];
  changes: GroupChange[];
  onStage: (input: GroupChangeInput) => void;
  onUnstage: (id: string) => void;
}) {
  const pendingFor = (membershipId: string) =>
    changes.find(
      c =>
        (c.kind === 'remove' || c.kind === 'move' || c.kind === 'leader') &&
        c.membershipId === membershipId,
    );
  const additions = changes.filter(
    c => c.kind === 'add' && c.groupId === groupId,
  );
  const incoming = changes.filter(
    c => c.kind === 'move' && c.toGroupId === groupId,
  );
  const newLeader = changes.find(
    c => c.kind === 'leader' && c.groupId === groupId,
  );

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
          {members.length === 0 &&
          additions.length === 0 &&
          incoming.length === 0 ? (
            <AppText variant="caption" style={styles.emptyRow}>
              아직 인원이 없어요. 위에서 이메일로 추가하세요.
            </AppText>
          ) : null}
          {members.map(({membership, name}) => {
            const pending = pendingFor(membership.membershipId);
            const leader = membership.role === 'LEADER';
            const status =
              pending?.kind === 'remove'
                ? '제외 예정'
                : pending?.kind === 'move'
                  ? `${pending.toName}(으)로 옮길 예정`
                  : pending?.kind === 'leader'
                    ? '관리자 지정 예정'
                    : leader && newLeader
                      ? '단원이 될 예정'
                      : null;
            return (
              <View
                key={membership.membershipId}
                style={[styles.memberRow, pending && styles.tableRowChecked]}
              >
                <View style={styles.memberText}>
                  <AppText
                    numberOfLines={1}
                    style={pending?.kind === 'remove' ? styles.struck : null}
                  >
                    {name}
                  </AppText>
                  <AppText variant="caption">
                    {ROLE_LABELS[membership.role]}
                    {status ? ` · ${status}` : ''}
                  </AppText>
                </View>
                <View style={styles.memberActions}>
                  {pending ? (
                    <Button
                      label="되돌리기"
                      size="sm"
                      onPress={() => onUnstage(pending.id)}
                    />
                  ) : leader ? (
                    <AppText variant="caption" style={styles.leaderNote}>
                      관리자는 다른 관리자를 정한 뒤에 옮기거나 제외할 수 있어요
                    </AppText>
                  ) : (
                    <>
                      <Button
                        label="관리자로 지정"
                        size="sm"
                        onPress={() =>
                          onStage({
                            kind: 'leader',
                            groupId,
                            groupName,
                            membershipId: membership.membershipId,
                            userName: name,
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
                            onStage({
                              kind: 'move',
                              membershipId: membership.membershipId,
                              userName: name,
                              fromGroupId: groupId,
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
                          onStage({
                            kind: 'remove',
                            groupId,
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
          {[...additions, ...incoming].map(change => (
            <View
              key={change.id}
              style={[styles.memberRow, styles.tableRowChecked]}
            >
              <View style={styles.memberText}>
                <AppText numberOfLines={1}>
                  {change.kind === 'add' || change.kind === 'move'
                    ? change.userName
                    : ''}
                </AppText>
                <AppText variant="caption">
                  {change.kind === 'move'
                    ? `${change.fromName}에서 옮겨 올 예정`
                    : '추가 예정'}
                </AppText>
              </View>
              <Button
                label="되돌리기"
                size="sm"
                onPress={() => onUnstage(change.id)}
              />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function ChangesBar({
  changes,
  saving,
  onUnstage,
  onReset,
  onSave,
}: {
  changes: GroupChange[];
  saving: boolean;
  onUnstage: (id: string) => void;
  onReset: () => void;
  onSave: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.footer}>
      {open ? (
        <View style={styles.changeList}>
          {changes.map(change => (
            <View key={change.id} style={styles.changeRow}>
              <AppText style={styles.flex} numberOfLines={2}>
                {describeChange(change)}
              </AppText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${describeChange(change)} 빼기`}
                disabled={saving}
                onPress={() => onUnstage(change.id)}
                hitSlop={6}
                style={styles.iconButton}
              >
                <Icon name="close" size={18} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.footerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{expanded: open}}
          onPress={() => setOpen(o => !o)}
          style={styles.footerSummary}
        >
          <AppText style={styles.cardTitle}>
            저장하지 않은 변경 {changes.length}건
          </AppText>
          <Icon name={open ? 'down' : 'up'} size={18} />
        </Pressable>
        <Button label="되돌리기" onPress={onReset} disabled={saving} />
        <Button
          label="저장"
          variant="primary"
          onPress={onSave}
          loading={saving}
        />
      </View>
    </View>
  );
}

function SaveResult({
  result,
}: {
  result: {saved: number; failures: ChangeFailure[]};
}) {
  return (
    <View
      style={[styles.card, result.failures.length > 0 && styles.resultFailed]}
      accessibilityLiveRegion="polite"
    >
      <AppText style={styles.cardTitle}>
        {result.failures.length === 0
          ? `변경 ${result.saved}건을 저장했어요`
          : `${result.saved}건 저장 · ${result.failures.length}건은 저장하지 못했어요`}
      </AppText>
      {result.failures.map(({change, message}) => (
        <View key={change.id} style={styles.failure}>
          <AppText style={styles.bold}>{describeChange(change)}</AppText>
          <AppText variant="caption">{message}</AppText>
        </View>
      ))}
      {result.failures.length > 0 ? (
        <AppText variant="caption">
          저장하지 못한 변경은 아래 목록에 남아 있어요. 고친 뒤 다시 저장하거나
          빼 주세요.
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * Stages a new subgroup. The API needs a leader (createSubGroup name, leaderUserId); a leader
 * who is already in the same tree is moved into the new group (api-spec §5.2 G4).
 * TODO(needs confirmation: api-spec §5.2 G4): what happens to the parent's leadership when the
 * current leader picks themselves is not stated; the dialog warns about it.
 */
function SubgroupDialog({
  userId,
  userName,
  parents,
  defaultParentId,
  onClose,
  onStage,
}: {
  userId: string;
  userName: string;
  parents: {groupId: string; label: string; name: string}[];
  defaultParentId: string;
  onClose: () => void;
  onStage: (input: GroupChangeInput) => void;
}) {
  const [parentId, setParentId] = useState(
    parents.some(p => p.groupId === defaultParentId)
      ? defaultParentId
      : parents[0]?.groupId,
  );
  const [name, setName] = useState('');
  const [leaderId, setLeaderId] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const candidates = useAsync(
    parentId ? `group-members|${parentId}` : null,
    () => loadMembers(parentId ?? ''),
  );

  const options = [
    ...(candidates.data ?? [])
      .filter(m => m.membership.userId !== userId)
      .map(m => ({value: m.membership.userId, label: m.name})),
    {value: userId, label: `${userName} (나)`},
  ];
  const leader = leaderId ?? options[0]?.value;

  const submit = () => {
    const trimmed = name.trim();
    const parent = parents.find(p => p.groupId === parentId);
    if (!parent) {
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
    onStage({
      kind: 'createSub',
      parentId: parent.groupId,
      parentName: parent.name,
      name: trimmed,
      leaderUserId: leader,
      leaderName: options.find(o => o.value === leader)?.label ?? '',
    });
  };

  return (
    <Dialog
      visible
      title="하위 그룹 만들기"
      onClose={onClose}
      width={480}
      footer={
        <>
          <Button label="취소" size="lg" onPress={onClose} />
          <Button
            label="변경 목록에 담기"
            variant="primary"
            size="lg"
            onPress={submit}
            disabled={!name.trim()}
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
        ) : (
          <Select
            accessibilityLabel="하위 그룹 관리자"
            options={options}
            value={leader}
            onChange={setLeaderId}
          />
        )}
        <AppText variant="caption">
          {leader === userId
            ? '나를 고르면 내 소속이 새 하위 그룹으로 옮겨져요. 지금 관리하는 그룹을 계속 관리하려면 다른 사람을 고르세요.'
            : '고른 사람은 새 하위 그룹으로 옮겨져 관리자가 돼요.'}
        </AppText>
      </View>
      <ErrorText message={error} />
      <AppText variant="caption">저장을 눌러야 실제로 만들어져요.</AppText>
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
            구성원 {members.data?.length ?? node.memberCount}명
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
  struck: {textDecorationLine: 'line-through', color: Colors.textSecondary},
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
  treeRowPending: {opacity: 0.6},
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
  resultFailed: {borderColor: Colors.danger},
  failure: {gap: 2},
  cardTitle: {fontSize: 17, fontWeight: '700'},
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
  footer: {
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    backgroundColor: Colors.background,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    gap: Spacing.md,
  },
  footerRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  footerSummary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
  },
  changeList: {gap: Spacing.xs, maxHeight: 240},
  changeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 40,
  },
  iconButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: {gap: Spacing.sm},
  label: {fontSize: 14, fontWeight: '700'},
});
