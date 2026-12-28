import {useState} from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import {errorMessage} from '@/api/errors';
import {Button} from '@/components/ui/button';
import {ErrorText} from '@/components/ui/controls';
import {Icon} from '@/components/ui/icon';
import {LoadingView} from '@/components/ui/layout';
import {type Anchor, Popover} from '@/components/ui/menu';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';
import type {GroupNode} from '@/data/group-tree';
import {bringIntoGroup, type JoinPick} from '@/data/group-actions';
import {loadMembers, searchUsersByEmail} from '@/data/groups';
import {useAsync} from '@/hooks/use-async';

type Pick = JoinPick;

type Failure = {name: string; message: string};

const PANEL_WIDTH = 460;

/**
 * "+ 단원 추가" (mockup A, Notion-style invite): one panel under the button. People in the
 * other groups of this tree are listed by group and picked by a tap; people outside the tree
 * are found by their exact email (api-spec §5.1 U1, no name search). Picks gather as chips and
 * go in with one button.
 * Those that fail stay picked with the reason (bringIntoGroup).
 */
export function AddMembersPanel({
  anchor,
  groupId,
  groupName,
  rows,
  onClose,
  onAdded,
}: {
  anchor: Anchor | null;
  groupId: string;
  groupName: string;
  /** The managed tree; members of its other groups can be moved here. */
  rows: GroupNode[];
  onClose: () => void;
  /** Some people went in: the screen reloads; `done` when nobody is left to retry. */
  onAdded: (text: string, done: boolean) => void;
}) {
  const window = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [picks, setPicks] = useState<Pick[]>([]);
  const [found, setFound] = useState<Extract<Pick, {kind: 'add'}>[]>([]);
  const [searchNote, setSearchNote] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [sending, setSending] = useState(false);
  const [failures, setFailures] = useState<Failure[]>([]);

  const others = rows.filter(r => r.group.groupId !== groupId);
  const groups = useAsync(
    `add-candidates|${groupId}|${others.map(r => r.group.groupId).join(',')}`,
    () =>
      Promise.all(
        others.map(async node => ({
          node,
          // A leader can't be moved (409 LEADER_SUCCESSOR_REQUIRED), so leaders aren't offered.
          members: (await loadMembers(node.group.groupId)).filter(
            m => m.membership.role !== 'LEADER',
          ),
        })),
      ),
  );
  const here = useAsync(`group-members|${groupId}`, () => loadMembers(groupId));

  const picked = (userId: string) => picks.some(p => p.userId === userId);
  const toggle = (pick: Pick) =>
    setPicks(current =>
      current.some(p => p.userId === pick.userId)
        ? current.filter(p => p.userId !== pick.userId)
        : [...current, pick],
    );

  const isEmail = query.includes('@');
  const nameFilter = isEmail ? '' : query.trim().toLowerCase();
  const sections = (groups.data ?? [])
    .map(({node, members}) => ({
      node,
      members: members.filter(m => m.name.toLowerCase().includes(nameFilter)),
    }))
    .filter(s => s.members.length > 0);

  const searchEmail = async () => {
    const email = query.trim();
    if (!email.includes('@')) return;
    setSearching(true);
    setSearchNote(null);
    try {
      const users = await searchUsersByEmail(email);
      if (users.length === 0) {
        setSearchNote('이 이메일로 가입한 사람이 없어요.');
        return;
      }
      for (const user of users) {
        if (here.data?.some(m => m.membership.userId === user.userId)) {
          setSearchNote(`${user.displayName}님은 이미 ${groupName}에 있어요.`);
          continue;
        }
        const inTree = (groups.data ?? [])
          .flatMap(g => g.members)
          .find(m => m.membership.userId === user.userId);
        const pick: Pick = inTree
          ? {
              kind: 'move',
              userId: user.userId,
              name: inTree.name,
              membershipId: inTree.membership.membershipId,
            }
          : {kind: 'add', userId: user.userId, name: user.displayName, email};
        if (pick.kind === 'add') {
          setFound(current =>
            current.some(f => f.userId === pick.userId)
              ? current
              : [...current, pick],
          );
        }
        if (!picked(pick.userId)) setPicks(current => [...current, pick]);
      }
      setQuery('');
    } catch (e) {
      setSearchNote(errorMessage(e));
    } finally {
      setSearching(false);
    }
  };

  const send = async () => {
    setSending(true);
    setFailures([]);
    const {sent, failed} = await bringIntoGroup(groupId, picks);
    setSending(false);
    setPicks(failed.map(f => f.pick));
    setFailures(failed.map(f => ({name: f.pick.name, message: f.message})));
    if (sent > 0) {
      onAdded(`${sent}명을 ${groupName}에 넣었어요.`, failed.length === 0);
      groups.reload();
      here.reload();
    }
  };

  const moves = picks.filter(p => p.kind === 'move').length;
  const adds = picks.length - moves;
  const summary =
    picks.length === 0
      ? '넣을 사람을 골라 주세요.'
      : moves && adds
        ? `${moves}명은 옮기고, ${adds}명은 새로 넣어요.`
        : moves
          ? `${moves}명을 다른 그룹에서 옮겨요.`
          : `${adds}명을 새로 넣어요.`;

  return (
    <Popover
      anchor={anchor}
      onClose={sending ? () => {} : onClose}
      width={Math.min(PANEL_WIDTH, window.width - Spacing.md * 2)}
    >
      <View style={styles.top}>
        <AppText style={styles.title}>{groupName}에 단원 추가</AppText>
        <View style={styles.chipBox}>
          {picks.map(p => (
            <Pressable
              key={p.userId}
              accessibilityRole="button"
              accessibilityLabel={`${p.name} 빼기`}
              onPress={() => toggle(p)}
              style={styles.chip}
            >
              <Avatar name={p.name} small />
              <AppText style={styles.chipText}>{p.name}</AppText>
              <Icon name="close" size={14} color={Colors.textFaint} />
            </Pressable>
          ))}
          <TextInput
            value={query}
            onChangeText={text => {
              setQuery(text);
              setSearchNote(null);
            }}
            onSubmitEditing={searchEmail}
            placeholder={
              picks.length === 0 ? '이름이나 이메일 입력' : undefined
            }
            placeholderTextColor={Colors.textFaint}
            accessibilityLabel="이름이나 이메일"
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            style={styles.input}
          />
        </View>
      </View>

      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
      >
        {isEmail ? (
          <Pressable
            accessibilityRole="button"
            onPress={searchEmail}
            disabled={searching}
            style={({pressed}) => [styles.row, pressed && styles.rowPressed]}
          >
            <Icon name="search" size={18} color={Colors.textSecondary} />
            <AppText style={styles.flex} numberOfLines={1}>
              {searching ? '찾는 중…' : `'${query.trim()}' 이메일로 찾기`}
            </AppText>
          </Pressable>
        ) : null}
        {searchNote ? (
          <AppText variant="caption" style={styles.note}>
            {searchNote}
          </AppText>
        ) : null}

        {groups.loading && !groups.data ? (
          <LoadingView />
        ) : groups.error ? (
          <ErrorText message={errorMessage(groups.error)} />
        ) : (
          sections.map(({node, members}) => (
            <View key={node.group.groupId}>
              <AppText style={styles.header}>{node.group.name}</AppText>
              {members.map(m => (
                <PickRow
                  key={m.membership.membershipId}
                  name={m.name}
                  selected={picked(m.membership.userId)}
                  onPress={() =>
                    toggle({
                      kind: 'move',
                      userId: m.membership.userId,
                      name: m.name,
                      membershipId: m.membership.membershipId,
                    })
                  }
                />
              ))}
            </View>
          ))
        )}

        {found.length > 0 ? (
          <View>
            <AppText style={styles.header}>이메일로 찾은 사람</AppText>
            {found.map(f => (
              <PickRow
                key={f.userId}
                name={f.name}
                detail={f.email}
                selected={picked(f.userId)}
                onPress={() => toggle(f)}
              />
            ))}
          </View>
        ) : null}

        {!isEmail && sections.length === 0 && groups.data ? (
          <AppText variant="caption" style={styles.note}>
            {nameFilter
              ? `'${query.trim()}'(이)라는 단원이 없어요. 악단 밖 사람은 가입한 이메일로 찾아 주세요.`
              : '가입한 이메일을 입력해 사람을 찾아 주세요.'}
          </AppText>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {failures.map(f => (
          <AppText key={f.name} variant="caption" style={styles.failure}>
            {f.name}님은 넣지 못했어요 · {f.message}
          </AppText>
        ))}
        <View style={styles.footerRow}>
          <AppText variant="caption" style={styles.flex}>
            {summary}
          </AppText>
          <Button
            label={picks.length > 0 ? `${picks.length}명 추가` : '추가'}
            variant="primary"
            disabled={picks.length === 0}
            loading={sending}
            onPress={send}
          />
        </View>
      </View>
    </Popover>
  );
}

function PickRow({
  name,
  detail,
  selected,
  onPress,
}: {
  name: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{checked: selected}}
      accessibilityLabel={name}
      onPress={onPress}
      style={({pressed}) => [
        styles.row,
        selected && styles.rowSelected,
        pressed && styles.rowPressed,
      ]}
    >
      <Avatar name={name} />
      <View style={styles.flex}>
        <AppText numberOfLines={1}>{name}</AppText>
        {detail ? (
          <AppText variant="caption" numberOfLines={1}>
            {detail}
          </AppText>
        ) : null}
      </View>
      <View style={[styles.check, selected && styles.checkOn]}>
        {selected ? (
          <Icon name="check" size={14} color={Colors.onPrimary} />
        ) : null}
      </View>
    </Pressable>
  );
}

function Avatar({name, small}: {name: string; small?: boolean}) {
  return (
    <View style={[styles.avatar, small && styles.avatarSmall]}>
      <AppText style={[styles.avatarText, small && styles.avatarTextSmall]}>
        {name.slice(0, 1)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  top: {padding: Spacing.lg, paddingBottom: Spacing.md, gap: Spacing.sm},
  title: {fontSize: 15, fontWeight: '700'},
  chipBox: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderRadius: Radius.lg,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 30,
    paddingLeft: 4,
    paddingRight: 8,
    borderRadius: 15,
    backgroundColor: Colors.fieldFill,
  },
  chipText: {fontSize: 13},
  input: {
    flexGrow: 1,
    minWidth: 120,
    minHeight: 30,
    fontSize: 15,
    color: Colors.text,
  },
  list: {borderTopWidth: 1, borderTopColor: '#EEEEF0', flexShrink: 1},
  listContent: {padding: 6},
  header: {
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 4,
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textFaint,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 10,
    borderRadius: Radius.md,
  },
  rowSelected: {backgroundColor: Colors.sidebar},
  rowPressed: {backgroundColor: Colors.fieldFill},
  note: {paddingHorizontal: 10, paddingVertical: Spacing.sm},
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#C8C8CC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {backgroundColor: Colors.primary, borderColor: Colors.primary},
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.fieldFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSmall: {width: 22, height: 22, borderRadius: 11},
  avatarText: {fontSize: 13, fontWeight: '700', color: Colors.textSecondary},
  avatarTextSmall: {fontSize: 10},
  footer: {
    gap: Spacing.xs,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: '#EEEEF0',
  },
  footerRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  failure: {color: Colors.danger},
});
