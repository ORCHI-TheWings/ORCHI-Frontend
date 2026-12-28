import {useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import {Icon} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';
import type {GroupCard, GroupNode} from '@/data/group-tree';

/**
 * Group list as one card per orchestra (group tab C2): the card's header is the top group
 * ("전체 단원 N명"), and the parts and sections under it are rows that fold under their parent.
 * `selectedId` marks the row shown in the detail pane on wide screens; on phones each row
 * shows a chevron and opens the group.
 */
export function GroupList({
  cards,
  selectedId,
  onSelect,
  chevrons,
}: {
  cards: GroupCard[];
  selectedId?: string | null;
  onSelect: (groupId: string) => void;
  chevrons: boolean;
}) {
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const toggleFold = (groupId: string) =>
    setFolded(previous => {
      const next = new Set(previous);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });

  return (
    <View style={styles.list}>
      {cards.map(card => (
        <View key={card.key} style={styles.card}>
          <CardHeader
            card={card}
            selected={
              card.header !== null && card.header.group.groupId === selectedId
            }
            chevron={chevrons}
            onSelect={onSelect}
          />
          {card.rows.length > 0 ? <View style={styles.cardLine} /> : null}
          {visibleRows(card.rows, folded).map(({node, level}) => (
            <GroupRow
              key={node.group.groupId}
              node={node}
              level={level}
              selected={node.group.groupId === selectedId}
              folded={folded.has(node.group.groupId)}
              onToggleFold={() => toggleFold(node.group.groupId)}
              chevron={chevrons}
              onSelect={onSelect}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

/** Rows whose parents are all open (rows come depth first, so a fold hides what follows). */
function visibleRows(
  rows: GroupCard['rows'],
  folded: Set<string>,
): GroupCard['rows'] {
  const visible: GroupCard['rows'] = [];
  let hideBelow: number | null = null;
  for (const row of rows) {
    if (hideBelow !== null && row.level > hideBelow) continue;
    hideBelow = null;
    visible.push(row);
    if (folded.has(row.node.group.groupId)) hideBelow = row.level;
  }
  return visible;
}

function CardHeader({
  card,
  selected,
  chevron,
  onSelect,
}: {
  card: GroupCard;
  selected: boolean;
  chevron: boolean;
  onSelect: (groupId: string) => void;
}) {
  const {header} = card;
  const content = (
    <>
      <View style={styles.badge}>
        <AppText style={styles.badgeText}>{card.title.slice(0, 1)}</AppText>
      </View>
      <View style={styles.headerText}>
        <AppText style={styles.headerTitle} numberOfLines={1}>
          {card.title}
        </AppText>
        {header ? (
          <AppText variant="caption" numberOfLines={1}>
            {header.path.length > 0 ? `${header.path.join(' › ')} · ` : ''}
            전체 단원 {header.memberCount}명
          </AppText>
        ) : null}
      </View>
      {header && chevron ? (
        <Icon name="next" size={18} color={Colors.textFaint} />
      ) : null}
    </>
  );
  if (!header) return <View style={styles.header}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{selected}}
      accessibilityLabel={`${card.title}, 전체 단원 ${header.memberCount}명`}
      onPress={() => onSelect(header.group.groupId)}
      style={({pressed}) => [
        styles.header,
        selected && styles.selected,
        pressed && styles.pressed,
      ]}
    >
      {content}
    </Pressable>
  );
}

function GroupRow({
  node,
  level,
  selected,
  folded,
  onToggleFold,
  chevron,
  onSelect,
}: {
  node: GroupNode;
  level: number;
  selected: boolean;
  folded: boolean;
  onToggleFold: () => void;
  chevron: boolean;
  onSelect: (groupId: string) => void;
}) {
  const name = node.group.name;
  const hasChildren = node.childCount > 0;
  const mine = node.myMembership?.role === 'MEMBER';
  return (
    <View
      style={[
        styles.row,
        {paddingLeft: Spacing.sm + (level - 1) * 20},
        selected && styles.selected,
      ]}
    >
      {hasChildren ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${name} 하위 그룹 ${folded ? '펼치기' : '접기'}`}
          accessibilityState={{expanded: !folded}}
          onPress={onToggleFold}
          hitSlop={{left: 8, right: 8}}
          style={({pressed}) => [styles.fold, pressed && styles.pressed]}
        >
          <Icon
            name={folded ? 'next' : 'down'}
            size={16}
            color={Colors.textFaint}
            strokeWidth={2}
          />
        </Pressable>
      ) : (
        <View style={styles.fold}>
          {level > 1 ? <View style={styles.branch} /> : null}
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{selected}}
        accessibilityLabel={`${name}, ${node.memberCount}명${mine ? ', 내 파트' : ''}`}
        onPress={() => onSelect(node.group.groupId)}
        style={({pressed}) => [styles.rowMain, pressed && styles.pressed]}
      >
        <AppText
          numberOfLines={1}
          style={[
            styles.rowName,
            level === 1 && styles.rowNameTop,
            selected && styles.rowNameSelected,
          ]}
        >
          {name}
        </AppText>
        {mine ? (
          <View style={styles.mine}>
            <AppText style={styles.mineText}>내 파트</AppText>
          </View>
        ) : null}
        <AppText variant="caption" style={styles.count}>
          {node.memberCount}
        </AppText>
        {chevron ? (
          <Icon name="next" size={16} color={Colors.textFaint} />
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  list: {gap: Spacing.md},
  card: {
    padding: 6,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radius.xl,
    backgroundColor: Colors.background,
  },
  cardLine: {
    height: 1,
    backgroundColor: Colors.line,
    marginHorizontal: Spacing.sm,
    marginVertical: Spacing.xs,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 56,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  badge: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {color: Colors.onPrimary, fontSize: 15, fontWeight: '700'},
  headerText: {flex: 1, minWidth: 0},
  headerTitle: {fontSize: 16, fontWeight: '700'},
  selected: {backgroundColor: Colors.navSelected},
  pressed: {opacity: 0.7},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingRight: Spacing.md,
    borderRadius: 10,
  },
  fold: {
    width: 28,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  branch: {width: 12, height: 1, backgroundColor: Colors.border},
  rowMain: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  rowName: {flex: 1, fontSize: 15, color: Colors.textSecondary},
  rowNameTop: {color: Colors.text, fontWeight: '500'},
  rowNameSelected: {color: Colors.text, fontWeight: '700'},
  mine: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  mineText: {fontSize: 11, fontWeight: '700', color: Colors.textSecondary},
  count: {fontVariant: ['tabular-nums']},
});
