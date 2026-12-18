import {StyleSheet, View} from 'react-native';

import {StaffSystem} from '@/components/score/staff-system';
import {AppText} from '@/components/ui/text';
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
  title,
  versionId,
  scorePartId,
  width,
}: {
  title: string;
  versionId: string | undefined;
  scorePartId: string | undefined;
  width: number;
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
      style={[styles.sheet, {width, height, padding}]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <AppText style={[styles.title, {fontSize: Math.max(6, width * 0.055)}]}>
        {title}
      </AppText>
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
  sheet: {
    backgroundColor: Colors.background,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    overflow: 'hidden',
  },
  title: {fontWeight: '700', textAlign: 'center'},
});
