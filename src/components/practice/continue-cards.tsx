import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import {Icon} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';
import type {PracticeListItem} from '@/data/practice-list';
import {formatRelativeDay} from '@/lib/format';

/** How many recent practices "이어서 연습" offers. */
export const CONTINUE_CARD_COUNT = 5;

/**
 * "이어서 연습": the latest practices as cards in a row that scrolls sideways, each a
 * distinct setting. Tapping one starts it again with the same settings.
 */
export function ContinueCards({
  items,
  startingKey,
  onStart,
}: {
  items: PracticeListItem[];
  startingKey: string | null;
  onStart: (item: PracticeListItem) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {items.slice(0, CONTINUE_CARD_COUNT).map(item => (
        <ContinueCard
          key={item.session.sessionId}
          item={item}
          starting={startingKey === item.session.sessionId}
          busy={startingKey !== null}
          onPress={() => onStart(item)}
        />
      ))}
    </ScrollView>
  );
}

function ContinueCard({
  item,
  starting,
  busy,
  onPress,
}: {
  item: PracticeListItem;
  starting: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const {session, score} = item;
  const blocked = item.blockedReason !== null;
  const settings = [
    `♩${session.bpm}`,
    item.loop ? '반복' : null,
    item.accompanimentCount > 0 ? `반주 ${item.accompanimentCount}` : '무반주',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${score.title} ${item.partName} ${item.rangeLabel} 같은 조건으로 연습하기`}
      accessibilityState={{disabled: blocked || busy, busy: starting}}
      disabled={blocked || busy}
      onPress={onPress}
      style={({pressed}) => [
        styles.card,
        blocked && styles.cardBlocked,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.cardTop}>
        <AppText style={styles.title} numberOfLines={1}>
          {score.title}
        </AppText>
        <View style={[styles.play, blocked && styles.playBlocked]}>
          {starting ? (
            <ActivityIndicator size="small" color={Colors.onPrimary} />
          ) : (
            <Icon name="play" size={16} color={Colors.onPrimary} />
          )}
        </View>
      </View>
      <AppText style={styles.line} numberOfLines={1}>
        {item.partName} · {item.rangeLabel}
      </AppText>
      <AppText variant="caption" numberOfLines={1}>
        {settings}
      </AppText>
      <AppText variant="caption" style={styles.when} numberOfLines={1}>
        {item.blockedReason ??
          `${formatRelativeDay(session.startedAt)} 연습${
            item.count > 1 ? ` · ${item.count}번` : ''
          }`}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {gap: Spacing.md, paddingVertical: Spacing.xs},
  card: {
    width: 248,
    gap: 4,
    padding: Spacing.lg,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.background,
  },
  cardBlocked: {opacity: 0.55},
  pressed: {opacity: 0.7},
  cardTop: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  title: {flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '700'},
  play: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
  },
  playBlocked: {backgroundColor: Colors.textSecondary},
  line: {fontSize: 14, fontWeight: '600'},
  when: {marginTop: Spacing.xs, color: Colors.textSecondary},
});
