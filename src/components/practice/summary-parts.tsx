import {StyleSheet, View} from 'react-native';

import {Chip} from '@/components/ui/controls';
import {AppText} from '@/components/ui/text';
import {Colors, Radius, Spacing} from '@/constants/theme';
import type {CoverageView} from '@/data/report-format';
import type {SessionSummary} from '@/data/session-summary';
import {formatDateTime, formatDuration, percent} from '@/lib/format';

/** "12월 18일 20:00 · 18분 · 9–48마디 · ♩=108 · 최신 악보" in one quiet line. */
export function SessionChips({summary}: {summary: SessionSummary}) {
  const {session, rangeLabel, isLatest} = summary;
  // TODO(needs confirmation: plan.md 5.1 #9): "엄격도" is not in judgmentSnapshot yet.
  const parts = [
    formatDateTime(session.startedAt),
    formatDuration(session.creditedSeconds),
    rangeLabel,
    `♩=${session.bpm}`,
    isLatest ? '최신 악보' : '이전 악보',
  ].filter(Boolean);
  return (
    <View style={styles.meta}>
      <AppText style={styles.metaText}>{parts.join(' · ')}</AppText>
      {isLatest ? null : <Chip label="업데이트됨" dark />}
    </View>
  );
}

/** Judged / deferred / unsupported bar with legend. */
export function CoverageBar({coverage}: {coverage: CoverageView}) {
  const total = coverage.judged + coverage.deferred + coverage.unsupported || 1;
  const judged = coverage.judged / total;
  const deferred = coverage.deferred / total;
  const unsupported = coverage.unsupported / total;
  return (
    <View style={styles.coverage}>
      <View
        style={styles.bar}
        accessibilityLabel={`판정함 ${percent(judged)}, 판정 보류 ${percent(deferred)}, 미지원 ${percent(unsupported)}`}
      >
        <View style={[styles.judged, {flex: judged}]} />
        <View style={[styles.deferred, {flex: deferred}]} />
        <View style={[styles.unsupported, {flex: unsupported}]} />
      </View>
      <View style={styles.legend}>
        <Legend swatch={styles.judged} label={`판정함 ${percent(judged)}`} />
        <Legend
          swatch={styles.deferred}
          label={`판정 보류 ${percent(deferred)}`}
        />
        <Legend
          swatch={styles.unsupported}
          label={`미지원 ${percent(unsupported)}`}
        />
      </View>
    </View>
  );
}

function Legend({swatch, label}: {swatch: object; label: string}) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.swatch, swatch]} />
      <AppText variant="caption">{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  metaText: {fontSize: 14, color: Colors.textSecondary},
  coverage: {gap: Spacing.sm},
  bar: {
    flexDirection: 'row',
    height: 8,
    borderRadius: Radius.pill,
    backgroundColor: Colors.line,
    overflow: 'hidden',
  },
  judged: {backgroundColor: Colors.text},
  deferred: {backgroundColor: '#A1A1AA'},
  unsupported: {backgroundColor: Colors.line},
  legend: {flexDirection: 'row', gap: Spacing.lg, flexWrap: 'wrap'},
  legendItem: {flexDirection: 'row', alignItems: 'center', gap: 6},
  swatch: {width: 10, height: 10, borderRadius: 3},
});
