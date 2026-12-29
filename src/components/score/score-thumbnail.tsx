import {Image} from 'expo-image';
import {StyleSheet, View} from 'react-native';

import {Colors} from '@/constants/theme';
import {useAsync} from '@/hooks/use-async';
import {listMeasures, listScoreFiles} from '@/data/scores';
import {sheetsOfPart} from '@/score/sheets';

/**
 * The first uploaded page of a part, used as a score cover: the top of the page, as large
 * as the cover allows. A blank sheet until it is read, and for a score with no photo.
 * TODO(needs confirmation: plan.md 5.1 #7): Score has no thumbnail, so each card loads its
 * own files and measures (N+1 calls against the real API).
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
  const key =
    versionId && scorePartId ? `thumb|${versionId}|${scorePartId}` : null;
  const {data} = useAsync(key, async () => {
    const [files, measures] = await Promise.all([
      listScoreFiles(versionId ?? ''),
      listMeasures(versionId ?? '', scorePartId ?? ''),
    ]);
    return sheetsOfPart(files, measures)[0] ?? null;
  });
  const height = width * 1.4;
  return (
    <View
      style={[styles.sheet, framed && styles.frame, {width, height}]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {data ? (
        <Image
          source={{uri: data.file.downloadUrl}}
          style={{width, height}}
          contentFit="cover"
          contentPosition="top"
        />
      ) : null}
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
