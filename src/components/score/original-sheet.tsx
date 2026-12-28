import {Image} from 'expo-image';
import {type ReactNode, useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {Button} from '@/components/ui/button';
import {AppText} from '@/components/ui/text';
import {Colors, Spacing} from '@/constants/theme';
import type {Sheet} from '@/score/sheets';

/** A4 portrait until the real size is known. */
export const DEFAULT_SHEET_ASPECT = 1.414;

export type SheetSize = {width: number; height: number};

/**
 * One page of the originals at `width`, exactly as uploaded, with `children` laid over it
 * (marks, notes, the practice position) in the same box. `onSize` reports the page's size
 * in its own pixels once the image is read: measure positions are given in those pixels.
 */
export function OriginalSheet({
  sheet,
  width,
  aspect,
  label,
  onSize,
  onReload,
  children,
}: {
  sheet: Sheet;
  width: number;
  aspect: number;
  label: string;
  onSize?: (size: SheetSize) => void;
  /** Fetches the files again, e.g. when a download URL has expired. */
  onReload?: () => void;
  children?: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  const height = width * aspect;
  if (failed) {
    return (
      <View style={[styles.failed, {width, height}]}>
        <AppText variant="caption">{label}을 불러오지 못했어요.</AppText>
        {onReload ? (
          <Button
            label="다시 불러오기"
            onPress={() => {
              setFailed(false);
              onReload();
            }}
          />
        ) : null}
      </View>
    );
  }
  return (
    <View style={{width, height}}>
      <Image
        source={{uri: sheet.file.downloadUrl}}
        style={{width, height}}
        contentFit="fill"
        accessibilityLabel={label}
        onLoad={event => {
          const {width: w, height: h} = event.source;
          if (w > 0 && h > 0) onSize?.({width: w, height: h});
        }}
        onError={() => setFailed(true)}
      />
      {children ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {children}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  failed: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.background,
  },
});
