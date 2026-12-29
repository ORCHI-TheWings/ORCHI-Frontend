import {Image} from 'expo-image';
import {type ReactNode, useEffect, useRef, useState} from 'react';
import {
  Animated,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';

import {
  DEFAULT_SHEET_ASPECT,
  OriginalSheet,
  type SheetSize,
} from '@/components/score/original-sheet';
import {usePageSwipe} from '@/components/score/page-pager';
import {
  PageBadge,
  usePageBadge,
  ZoomBadge,
} from '@/components/score/page-badges';
import {AppText} from '@/components/ui/text';
import {Colors, Spacing} from '@/constants/theme';
import type {Sheet} from '@/score/sheets';

const ZOOM_MAX = 4;
const clampZoom = (value: number) => Math.min(ZOOM_MAX, Math.max(1, value));
/** Share of the width on each side where a tap turns the page. */
const EDGE = 0.2;
const THUMB_WIDTH = 96;

/** Where an overlay is drawn: the page's size on screen, and screen px per page pixel. */
export type SheetFrame = {width: number; height: number; scale: number};

/**
 * The uploaded originals one page at a time, turned sideways like a printed part: the same
 * gestures as the score pages before (edge tap or swipe turns, "3 / 12" badge, thumbnails
 * from the bottom, pinch to zoom). `renderOverlay` draws over each page, in screen px.
 */
export function OriginalPager({
  sheets,
  renderOverlay,
  ranges,
  page: controlledPage,
  onPageChange,
  onReload,
}: {
  sheets: Sheet[];
  renderOverlay?: (sheet: Sheet, frame: SheetFrame) => ReactNode;
  /** Measure range per sheet key, e.g. "41–60", under its thumbnail. */
  ranges?: Record<string, string>;
  /** The page shown, when the screen turns pages itself (practice). */
  page?: number;
  onPageChange?: (page: number) => void;
  onReload?: () => void;
}) {
  const [area, setArea] = useState({width: 0, height: 0});
  const [ownPage, setOwnPage] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pinchScale] = useState(() => new Animated.Value(1));
  const [thumbsOpen, setThumbsOpen] = useState(false);
  const [sizes, setSizes] = useState<Record<string, SheetSize>>({});
  const badge = usePageBadge();

  const pageCount = sheets.length;
  const page = Math.min(controlledPage ?? ownPage, Math.max(0, pageCount - 1));
  const setPage = (target: number) => {
    setOwnPage(target);
    onPageChange?.(target);
  };
  const sheet = sheets[page];
  const size = sheet ? sizes[sheet.key] : undefined;
  const aspect = size ? size.height / size.width : DEFAULT_SHEET_ASPECT;
  const baseWidth = Math.max(area.width - Spacing.lg * 2, 200);
  const fit = Math.min(
    1,
    (area.height - Spacing.lg * 2) / (baseWidth * aspect),
  );
  const width = baseWidth * fit * zoom;
  const zoomed = zoom > 1;

  const turnPage = (delta: number) => {
    const target = page + delta;
    if (target < 0 || target >= pageCount) return;
    setPage(target);
    badge.flash();
  };
  const goTo = (target: number) => {
    setPage(target);
    setThumbsOpen(false);
    badge.flash();
  };

  // Gestures run on the JS thread and read the latest state through a ref.
  const latest = useRef({turnPage, width: area.width, zoomed, badge});
  useEffect(() => {
    latest.current = {turnPage, width: area.width, zoomed, badge};
  });
  const swipe = usePageSwipe(delta => {
    if (!latest.current.zoomed) latest.current.turnPage(delta);
  });
  const tap = useTapGesture({
    runOnJS: true,
    maxDistance: 12,
    onActivate: event => {
      const {width: w, zoomed: isZoomed, turnPage: turn} = latest.current;
      if (!isZoomed && event.x < w * EDGE) turn(-1);
      else if (!isZoomed && event.x > w * (1 - EDGE)) turn(1);
      else latest.current.badge.flash();
    },
  });
  const pinch = usePinchGesture({
    runOnJS: true,
    onUpdate: event => {
      pinchScale.setValue(clampZoom(zoom * event.scale) / zoom);
    },
    onDeactivate: event => {
      setZoom(clampZoom(zoom * event.scale));
    },
    onFinalize: () => pinchScale.setValue(1),
  });
  const gesture = useSimultaneousGestures(
    pinch,
    useExclusiveGestures(swipe, tap),
  );
  const pullUp = usePanGesture({
    runOnJS: true,
    activeOffsetY: [-16, 16],
    onDeactivate: event => {
      if (!event.canceled && event.translationY < -30) setThumbsOpen(true);
    },
  });

  const label = `원본 ${page + 1}쪽`;
  const sheetView =
    area.width > 0 && sheet ? (
      <Animated.View style={[styles.sheet, {transform: [{scale: pinchScale}]}]}>
        <OriginalSheet
          key={sheet.key}
          sheet={sheet}
          width={width}
          aspect={aspect}
          label={label}
          onReload={onReload}
          onSize={next =>
            setSizes(prev =>
              prev[sheet.key]?.width === next.width &&
              prev[sheet.key]?.height === next.height
                ? prev
                : {...prev, [sheet.key]: next},
            )
          }
        >
          {size && renderOverlay
            ? renderOverlay(sheet, {
                width,
                height: width * aspect,
                scale: width / size.width,
              })
            : null}
        </OriginalSheet>
      </Animated.View>
    ) : null;

  return (
    <View
      style={styles.canvas}
      onLayout={(event: LayoutChangeEvent) => {
        const {width: w, height: h} = event.nativeEvent.layout;
        setArea({width: w, height: h});
      }}
    >
      <GestureDetector gesture={gesture}>
        <View
          style={styles.flex}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`악보 ${page + 1} / ${pageCount}쪽`}
          accessibilityHint="양옆을 누르거나 옆으로 밀면 쪽을 넘겨요"
          accessibilityActions={[
            {name: 'increment', label: '다음 쪽'},
            {name: 'decrement', label: '이전 쪽'},
          ]}
          onAccessibilityAction={event =>
            turnPage(event.nativeEvent.actionName === 'increment' ? 1 : -1)
          }
        >
          {zoomed ? (
            <ScrollView style={styles.flex}>
              <ScrollView
                horizontal
                contentContainerStyle={[
                  styles.centered,
                  {minWidth: area.width, minHeight: area.height},
                ]}
              >
                {sheetView}
              </ScrollView>
            </ScrollView>
          ) : (
            <View style={[styles.flex, styles.centered]}>{sheetView}</View>
          )}
        </View>
      </GestureDetector>

      {thumbsOpen ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="쪽 고르기 닫기"
            style={StyleSheet.absoluteFill}
            onPress={() => setThumbsOpen(false)}
          />
          <View style={styles.thumbs}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbRow}
              contentOffset={{
                x: Math.max(0, (page - 1) * (THUMB_WIDTH + Spacing.md)),
                y: 0,
              }}
            >
              {sheets.map((s, index) => {
                const current = index === page;
                const range = ranges?.[s.key] ?? '';
                const thumbSize = sizes[s.key];
                const thumbAspect = thumbSize
                  ? thumbSize.height / thumbSize.width
                  : DEFAULT_SHEET_ASPECT;
                return (
                  <Pressable
                    key={s.key}
                    accessibilityRole="button"
                    accessibilityLabel={`${index + 1}쪽${range ? `, ${range}마디` : ''}`}
                    accessibilityState={{selected: current}}
                    onPress={() => goTo(index)}
                    style={({pressed}) => [
                      styles.thumb,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Image
                      source={{uri: s.file.downloadUrl}}
                      style={[
                        styles.thumbSheet,
                        {
                          width: THUMB_WIDTH,
                          height: THUMB_WIDTH * thumbAspect,
                        },
                        current && styles.thumbCurrent,
                      ]}
                      contentFit="fill"
                    />
                    <AppText
                      variant="caption"
                      style={[styles.thumbLabel, current && styles.thumbOn]}
                    >
                      {index + 1}쪽
                    </AppText>
                    {range ? (
                      <AppText variant="caption" style={styles.thumbRange}>
                        {range}
                      </AppText>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </>
      ) : (
        <GestureDetector gesture={pullUp}>
          <View style={styles.pullStrip} />
        </GestureDetector>
      )}

      {pageCount > 1 && !thumbsOpen ? (
        <PageBadge
          visible={badge.visible}
          label={`${page + 1} / ${pageCount}`}
          onPress={() => setThumbsOpen(true)}
        />
      ) : null}
      <ZoomBadge
        zoom={zoom}
        pinchScale={pinchScale}
        onReset={() => setZoom(1)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  canvas: {flex: 1, backgroundColor: Colors.sidebar, overflow: 'hidden'},
  centered: {alignItems: 'center', justifyContent: 'center'},
  sheet: {
    backgroundColor: Colors.background,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: {width: 0, height: 1},
    elevation: 2,
  },
  pullStrip: {position: 'absolute', left: 0, right: 0, bottom: 0, height: 28},
  thumbs: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: Colors.background,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: {width: 0, height: -2},
    elevation: 8,
  },
  thumbRow: {
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  thumb: {alignItems: 'center', gap: 2},
  thumbSheet: {borderRadius: 3, borderWidth: 1, borderColor: Colors.line},
  thumbCurrent: {borderWidth: 2, borderColor: Colors.text},
  thumbLabel: {marginTop: 4, color: Colors.textSecondary},
  thumbOn: {color: Colors.text, fontWeight: '600'},
  thumbRange: {color: Colors.textSecondary, fontVariant: ['tabular-nums']},
  pressed: {opacity: 0.7},
});
