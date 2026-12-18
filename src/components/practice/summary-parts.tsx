import {StyleSheet, View} from 'react-native';

import {Chip} from '@/components/ui/controls';
import {AppText} from '@/components/ui/text';
import {Colors, Spacing} from '@/constants/theme';
import type {CoverageView} from '@/data/report-format';
import type {SessionSummary} from '@/data/session-summary';
import {formatDuration, percent} from '@/lib/format';

/** "18분 · 37–95마디 · BPM 108 · 최신 악보" chips. */
export function SessionChips({summary}: {summary: SessionSummary}) {
  const {session, rangeLabel, isLatest} = summary;
  return (
    <View style={styles.chips}>
      <Chip label={formatDuration(session.creditedSeconds)} />
      {rangeLabel ? <Chip label={rangeLabel} /> : null}
      <Chip label={`BPM ${session.bpm}`} />
      {/* TODO(needs confirmation: plan.md 5.1 #9): "엄격도" is not in judgmentSnapshot yet. */}
      <Chip label={isLatest ? '최신 악보' : '이전 악보 · 업데이트됨'} />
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
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm},
  coverage: {gap: Spacing.sm},
  bar: {
    flexDirection: 'row',
    height: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  judged: {backgroundColor: '#3d3d3d'},
  deferred: {backgroundColor: '#cfcfcf'},
  unsupported: {backgroundColor: Colors.background},
  legend: {flexDirection: 'row', gap: Spacing.lg, flexWrap: 'wrap'},
  legendItem: {flexDirection: 'row', alignItems: 'center', gap: 6},
  swatch: {
    width: 10,
    height: 10,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
});
