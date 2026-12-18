import {router, useLocalSearchParams} from 'expo-router';
import {useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {CreateGroupDialog} from '@/components/groups/create-group-dialog';
import {useShell} from '@/components/shell/app-shell';
import {Button} from '@/components/ui/button';
import {Checkbox, Chip, ErrorText, TextField} from '@/components/ui/controls';
import {
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Radius, Spacing} from '@/constants/theme';
import {type GroupNode, loadManagedTree} from '@/data/group-tree';
import {
  addMember,
  getUserSummary,
  listGroupMemberships,
  removeMember,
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
  return Promise.all(
    memberships.map(async membership => {
      const user = await getUserSummary(membership.userId).catch(() => null);
      return {membership, name: user?.displayName ?? '이름 없음'};
    }),
  );
}

/** Member management (mockup 관리자 · 그룹 인원 관리). Real API only. */
export default function GroupManageScreen() {
  const {groupId} = useLocalSearchParams<{groupId: string}>();
  const user = useCurrentUser();
  const {wide} = useShell();
  const [selectedId, setSelectedId] = useState(groupId);
  const [subDialog, setSubDialog] = useState(false);

  const tree = useAsync(
    groupId ? `group-tree|${user.userId}|${groupId}` : null,
    () => loadManagedTree(user.userId, groupId),
  );
  const members = useAsync(
    selectedId ? `group-members|${selectedId}` : null,
    () => loadMembers(selectedId),
  );

  const rows = tree.data?.rows ?? [];
  const selected = rows.find(r => r.group.groupId === selectedId);

  const refresh = () => {
    members.reload();
    tree.reload();
  };

  const header = (
    <ScreenHeader
      title="그룹 관리"
      badge={<Chip label="관리자" />}
      right={
        <Button
          label="악단으로"
          onPress={() => router.navigate(Routes.groups)}
        />
      }
    />
  );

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

  const root = rows[0];
  const breadcrumb = ['악단', ...(selected?.path ?? []), selected?.group.name]
    .filter(Boolean)
    .join(' / ');

  return (
    <>
      {header}
      <ScreenBody>
        <AppText variant="caption">{breadcrumb}</AppText>
        <View style={styles.titleRow}>
          <AppText variant="heading">그룹 인원 관리</AppText>
          <Button label="하위 그룹 만들기" onPress={() => setSubDialog(true)} />
        </View>

        <View style={[styles.columns, !wide && styles.columnsStacked]}>
          <View style={[styles.treeColumn, !wide && styles.treeColumnStacked]}>
            <AppText variant="bodyBold">그룹 구조</AppText>
            <View style={styles.tree}>
              {rows.map(node => (
                <TreeRow
                  key={node.group.groupId}
                  node={node}
                  selected={node.group.groupId === selectedId}
                  onPress={() => setSelectedId(node.group.groupId)}
                />
              ))}
            </View>
            {root ? (
              <AppText variant="label" muted>
                {root.group.name} 및 하위 그룹에 관리 권한이 있어요.
              </AppText>
            ) : null}
          </View>

          <View style={styles.mainColumn}>
            {selected ? (
              <SelectedGroup
                key={selected.group.groupId}
                node={selected}
                members={members.data}
                membersLoading={members.loading}
                membersError={members.error}
                onReloadMembers={members.reload}
                onChanged={refresh}
              />
            ) : (
              <AppText muted>왼쪽에서 그룹을 골라 주세요.</AppText>
            )}
          </View>
        </View>
      </ScreenBody>

      {subDialog ? (
        <CreateGroupDialog
          userId={user.userId}
          parents={rows.map(node => ({
            groupId: node.group.groupId,
            label: [...node.path, node.group.name].join(' / '),
          }))}
          defaultParentId={selectedId}
          onClose={() => setSubDialog(false)}
          onCreated={newId => {
            setSubDialog(false);
            setSelectedId(newId);
            tree.reload();
          }}
        />
      ) : null}
    </>
  );
}

function TreeRow({
  node,
  selected,
  onPress,
}: {
  node: GroupNode;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{selected}}
      onPress={onPress}
      style={[
        styles.treeRow,
        {paddingLeft: Spacing.md + node.depth * 14},
        selected && styles.treeRowSelected,
      ]}
    >
      <AppText
        variant={selected ? 'bodyBold' : 'body'}
        numberOfLines={1}
        style={styles.treeText}
      >
        {node.childCount > 0 ? '⌄ ' : ''}
        {node.group.name} · {node.memberCount}명
      </AppText>
    </Pressable>
  );
}

function SelectedGroup({
  node,
  members,
  membersLoading,
  membersError,
  onReloadMembers,
  onChanged,
}: {
  node: GroupNode;
  members: MemberRow[] | undefined;
  membersLoading: boolean;
  membersError: unknown;
  onReloadMembers: () => void;
  onChanged: () => void;
}) {
  const name = node.group.name;
  const memberByUser = new Map(
    (members ?? []).map(m => [m.membership.userId, m.membership]),
  );

  return (
    <View style={styles.selected}>
      <View style={styles.selectedHeader}>
        <View style={styles.flex}>
          <AppText variant="heading">{name}</AppText>
          <AppText variant="caption">
            선택한 그룹 · 현재 인원 {members?.length ?? node.memberCount}명
          </AppText>
        </View>
        <Chip label="관리자" />
      </View>

      <MemberSearch
        groupId={node.group.groupId}
        groupName={name}
        memberByUser={memberByUser}
        onAdded={onChanged}
      />

      <MemberList
        groupName={name}
        members={members}
        loading={membersLoading}
        error={membersError}
        onReload={onReloadMembers}
        onRemoved={onChanged}
      />
    </View>
  );
}

/**
 * Search by email and add.
 * TODO(needs confirmation: plan.md 5.1 #28): the API matches one exact email only, so the
 * mockup's name search and the 소속 여부·상태 filters are left out.
 */
function MemberSearch({
  groupId,
  groupName,
  memberByUser,
  onAdded,
}: {
  groupId: string;
  groupName: string;
  memberByUser: Map<string, S['Membership']>;
  onAdded: () => void;
}) {
  const [email, setEmail] = useState('');
  const [results, setResults] = useState<S['UserSummary'][] | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const search = async () => {
    const trimmed = email.trim();
    if (!trimmed) {
      setError('이메일을 입력해 주세요.');
      return;
    }
    setSearching(true);
    setError(null);
    setNotice(null);
    try {
      const found = await searchUsersByEmail(trimmed);
      setResults(found);
      setChecked(new Set());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSearching(false);
    }
  };

  const add = async () => {
    setAdding(true);
    setError(null);
    setNotice(null);
    const ids = [...checked];
    let added = 0;
    try {
      for (const userId of ids) {
        await addMember(groupId, userId);
        added += 1;
      }
      setNotice(`${added}명을 ${groupName}에 추가했어요.`);
      setChecked(new Set());
    } catch (e) {
      // TODO(needs confirmation: api-spec §5.3 생성): the 409 code for a user who already
      // belongs to this tree is not listed; the server's detail is shown.
      setError(
        (added > 0 ? `${added}명은 추가했어요. ` : '') +
          errorMessage(e, {byStatus: {409: '이미 이 악단에 속한 사용자예요.'}}),
      );
    } finally {
      setAdding(false);
      if (added > 0) onAdded();
    }
  };

  const selectable = (results ?? []).filter(u => !memberByUser.has(u.userId));

  return (
    <View style={styles.card}>
      <AppText variant="bodyBold">사용자 검색·추가</AppText>
      <AppText variant="caption">
        이메일로 사용자를 찾아 {groupName}에 추가하세요.
      </AppText>
      <View style={styles.searchRow}>
        <TextField
          value={email}
          onChangeText={setEmail}
          placeholder="이메일 주소 전체를 입력"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          onSubmitEditing={search}
          containerStyle={styles.flex}
        />
        <Button label="검색" onPress={search} loading={searching} />
      </View>

      {results ? (
        <View>
          <TableHeader
            allChecked={
              selectable.length > 0 &&
              selectable.every(u => checked.has(u.userId))
            }
            onToggleAll={value =>
              setChecked(
                value ? new Set(selectable.map(u => u.userId)) : new Set(),
              )
            }
            disabled={selectable.length === 0}
          />
          {results.length === 0 ? (
            <AppText variant="caption" style={styles.emptyRow}>
              이 이메일로 가입한 사용자가 없어요.
            </AppText>
          ) : (
            results.map(u => {
              const membership = memberByUser.get(u.userId);
              return (
                <TableRow
                  key={u.userId}
                  name={u.displayName}
                  role={membership ? ROLE_LABELS[membership.role] : '—'}
                  status={membership ? '이미 소속' : '미소속'}
                  checked={checked.has(u.userId)}
                  disabled={!!membership}
                  onToggle={value => {
                    const next = new Set(checked);
                    if (value) next.add(u.userId);
                    else next.delete(u.userId);
                    setChecked(next);
                  }}
                />
              );
            })
          )}
          <View style={styles.tableFooter}>
            <AppText variant="caption">{checked.size}명 선택</AppText>
            <Button
              label="선택 사용자 그룹에 추가"
              variant="primary"
              onPress={add}
              loading={adding}
              disabled={checked.size === 0}
            />
          </View>
        </View>
      ) : null}
      <ErrorText message={error} />
      {notice ? <AppText variant="caption">{notice}</AppText> : null}
    </View>
  );
}

function MemberList({
  groupName,
  members,
  loading,
  error,
  onReload,
  onRemoved,
}: {
  groupName: string;
  members: MemberRow[] | undefined;
  loading: boolean;
  error: unknown;
  onReload: () => void;
  onRemoved: () => void;
}) {
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [removing, setRemoving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const removable = (members ?? []).filter(m => m.membership.role !== 'LEADER');

  const remove = async () => {
    setRemoving(true);
    setActionError(null);
    let removed = 0;
    try {
      for (const membershipId of checked) {
        await removeMember(membershipId);
        removed += 1;
      }
      setChecked(new Set());
    } catch (e) {
      setActionError(
        errorMessage(e, {
          byCode: {
            LEADER_SUCCESSOR_REQUIRED:
              '관리자는 후임 관리자를 정한 뒤에 제외할 수 있어요.',
          },
        }),
      );
    } finally {
      setRemoving(false);
      if (removed > 0) onRemoved();
    }
  };

  return (
    <View style={styles.memberSection}>
      <AppText variant="heading">
        현재 그룹 인원 · {members?.length ?? 0}명
      </AppText>
      {loading && !members ? (
        <LoadingView />
      ) : error || !members ? (
        <ErrorView message={errorMessage(error)} onRetry={onReload} />
      ) : (
        <View>
          <TableHeader
            allChecked={
              removable.length > 0 &&
              removable.every(m => checked.has(m.membership.membershipId))
            }
            onToggleAll={value =>
              setChecked(
                value
                  ? new Set(removable.map(m => m.membership.membershipId))
                  : new Set(),
              )
            }
            disabled={removable.length === 0}
          />
          {members.length === 0 ? (
            <AppText variant="caption" style={styles.emptyRow}>
              아직 인원이 없어요. 위에서 이메일로 추가하세요.
            </AppText>
          ) : (
            members.map(({membership, name}) => (
              <TableRow
                key={membership.membershipId}
                name={name}
                role={ROLE_LABELS[membership.role]}
                status="그룹 소속"
                checked={checked.has(membership.membershipId)}
                // A leader needs a successor first (LEADER_SUCCESSOR_REQUIRED).
                disabled={membership.role === 'LEADER'}
                onToggle={value => {
                  const next = new Set(checked);
                  if (value) next.add(membership.membershipId);
                  else next.delete(membership.membershipId);
                  setChecked(next);
                }}
              />
            ))
          )}
          <View style={styles.tableFooter}>
            <AppText variant="caption">{checked.size}명 선택</AppText>
            <Button
              label="그룹에서 제외"
              onPress={remove}
              loading={removing}
              disabled={checked.size === 0}
            />
          </View>
          <ErrorText message={actionError} />
          <AppText variant="caption">
            선택한 사용자를 {groupName}에서만 제외합니다. 사용자 계정은 삭제되지
            않아요.
          </AppText>
        </View>
      )}
    </View>
  );
}

function TableHeader({
  allChecked,
  onToggleAll,
  disabled,
}: {
  allChecked: boolean;
  onToggleAll: (value: boolean) => void;
  disabled: boolean;
}) {
  return (
    <View style={[styles.tableRow, styles.tableHead]}>
      <View style={[styles.checkCell, disabled && styles.dimmed]}>
        <Checkbox
          checked={allChecked}
          onChange={value => {
            if (!disabled) onToggleAll(value);
          }}
          accessibilityLabel="전체 선택"
        />
      </View>
      <AppText variant="label" style={styles.nameCell}>
        이름
      </AppText>
      <AppText variant="label" style={styles.roleCell}>
        역할
      </AppText>
      <AppText variant="label" style={styles.statusCell}>
        소속 상태
      </AppText>
    </View>
  );
}

function TableRow({
  name,
  role,
  status,
  checked,
  disabled,
  onToggle,
}: {
  name: string;
  role: string;
  status: string;
  checked: boolean;
  disabled: boolean;
  onToggle: (value: boolean) => void;
}) {
  return (
    <View style={[styles.tableRow, checked && styles.tableRowChecked]}>
      <View style={[styles.checkCell, disabled && styles.dimmed]}>
        <Checkbox
          checked={checked}
          onChange={value => {
            if (!disabled) onToggle(value);
          }}
          accessibilityLabel={`${name} 선택`}
        />
      </View>
      <AppText style={styles.nameCell} numberOfLines={1}>
        {name}
      </AppText>
      <AppText variant="caption" style={styles.roleCell}>
        {role}
      </AppText>
      <AppText variant="caption" style={styles.statusCell}>
        {status}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  columns: {flexDirection: 'row', gap: Spacing.xl, alignItems: 'flex-start'},
  columnsStacked: {flexDirection: 'column', alignItems: 'stretch'},
  treeColumn: {width: 180, gap: Spacing.md},
  treeColumnStacked: {width: 'auto'},
  tree: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.xs,
  },
  treeRow: {paddingVertical: Spacing.md, paddingRight: Spacing.sm},
  treeRowSelected: {backgroundColor: Colors.surfaceStrong},
  treeText: {fontSize: 13},
  mainColumn: {flex: 1, minWidth: 0, alignSelf: 'stretch'},
  selected: {gap: Spacing.xl},
  selectedHeader: {flexDirection: 'row', alignItems: 'flex-start'},
  card: {
    gap: Spacing.md,
    padding: Spacing.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.sm,
  },
  searchRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  memberSection: {gap: Spacing.md},
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderStrong,
  },
  tableHead: {backgroundColor: Colors.surface},
  tableRowChecked: {backgroundColor: Colors.surface},
  checkCell: {width: 36},
  dimmed: {opacity: 0.35},
  nameCell: {flex: 1},
  roleCell: {width: 64},
  statusCell: {width: 72},
  emptyRow: {paddingVertical: Spacing.md, paddingHorizontal: Spacing.md},
  tableFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.md,
    gap: Spacing.md,
  },
});
