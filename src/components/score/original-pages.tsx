import {Image} from 'expo-image';
import {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import type {Schemas} from '@/api/client';
import {PdfFrame} from '@/components/score/pdf-frame';
import {Button} from '@/components/ui/button';
import {AppText} from '@/components/ui/text';
import {Colors, Spacing} from '@/constants/theme';

/** A4 portrait until the real size is known. */
const DEFAULT_ASPECT = 1.414;

/**
 * The uploaded originals exactly as they were sent: photos page by page, or the PDF.
 * TODO(needs confirmation: plan.md 5.0 #18): measure positions on the page are not defined
 * yet, so recognized measures and marks are not drawn over the originals.
 */
export function OriginalPages({
  files,
  width,
  viewportHeight,
  onReload,
}: {
  files: Schemas['ScoreFile'][];
  width: number;
  viewportHeight: number;
  /** Fetches the files again, e.g. when a download URL has expired. */
  onReload: () => void;
}) {
  const pdf = files.find(f => f.fileType === 'PDF');
  if (pdf) {
    return (
      <PdfFrame
        uri={pdf.downloadUrl}
        height={Math.max(viewportHeight - Spacing.xl * 2, 400)}
      />
    );
  }
  return (
    <View style={styles.pages}>
      {files.map((file, index) => (
        <OriginalImage
          key={file.fileId}
          file={file}
          width={width}
          pageNumber={index + 1}
          onReload={onReload}
        />
      ))}
    </View>
  );
}

function OriginalImage({
  file,
  width,
  pageNumber,
  onReload,
}: {
  file: Schemas['ScoreFile'];
  width: number;
  pageNumber: number;
  onReload: () => void;
}) {
  const [aspect, setAspect] = useState(DEFAULT_ASPECT);
  const [failed, setFailed] = useState(false);

  return (
    <View style={styles.page}>
      {failed ? (
        <View style={[styles.failed, {width, height: width * aspect}]}>
          <AppText variant="caption">
            {pageNumber}쪽을 불러오지 못했어요.
          </AppText>
          <Button
            label="다시 불러오기"
            onPress={() => {
              setFailed(false);
              onReload();
            }}
          />
        </View>
      ) : (
        <Image
          source={{uri: file.downloadUrl}}
          style={[styles.image, {width, height: width * aspect}]}
          contentFit="contain"
          accessibilityLabel={`원본 ${pageNumber}쪽`}
          onLoad={event => {
            const {width: w, height: h} = event.source;
            if (w > 0 && h > 0) setAspect(h / w);
          }}
          onError={() => setFailed(true)}
        />
      )}
      <AppText variant="caption">{pageNumber}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pages: {gap: Spacing.xl, alignItems: 'center'},
  page: {alignItems: 'center', gap: Spacing.sm},
  image: {backgroundColor: Colors.background},
  failed: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.background,
  },
});
