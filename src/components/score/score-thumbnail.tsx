import {StyleSheet, View} from 'react-native';

import {StaffSystem} from '@/components/score/staff-system';
import {Colors} from '@/constants/theme';
import {useAsync} from '@/hooks/use-async';
import {loadPartNotation} from '@/data/scores';
import {layoutScore} from '@/components/score/score-page';

/**
 * Small drawn first page of a part, used as a score cover.
 * TODO(needs confirmation: plan.md 5.1 #7): Score has no thumbnail, so each card loads its
 * own measures (N+1 calls against the real API).
 */
export function ScoreThumbnail({
  versionId,
  scorePartId,
  width,
  framed = true,
}: {
  versionId: string | undefined;
  scorePartId: string | undefined;
  width: number;
  /** Draw the sheet's own thin border; off when a card around it already has one. */
  framed?: boolean;
}) {
  const key = versionId && scorePartId ? `${versionId}|${scorePartId}` : null;
  const {data} = useAsync(key, () =>
    loadPartNotation(versionId ?? '', scorePartId ?? ''),
  );
  const height = width * 1.4;
  const padding = width * 0.08;
  const systems = data
    ? (layoutScore(data.measures, data.elements, {
        perSystem: 4,
        systemsPerPage: 7,
      }).pages[0] ?? [])
    : [];
  return (
    <View
      style={[styles.sheet, framed && styles.frame, {width, height, padding}]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {systems.map(system => (
        <StaffSystem
          key={system[0]?.measure.measureId}
          measures={system}
          width={width - padding * 2}
          gap={Math.max(1.2, width / 95)}
          showMeasureNumber={false}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {backgroundColor: Colors.background, overflow: 'hidden'},
  frame: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
  },
});
