import {type ComponentProps, useEffect, useMemo, useRef, useState} from 'react';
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

import type {Schemas} from '@/api/client';
import {StrokeLayer} from '@/components/editor/stroke-layer';
import {MemoLayer} from '@/components/score/memo-layer';
import {usePageSwipe} from '@/components/score/page-pager';
import {layoutScore, ScorePage, tempoText} from '@/components/score/score-page';
import {systemHeight} from '@/components/score/staff-system';
import {AppText} from '@/components/ui/text';
import {
  Colors,
  Radius,
  Spacing,
  WIDE_LAYOUT_MIN_WIDTH,
} from '@/constants/theme';
import type {Memo, Stroke} from '@/score/annotations';

/** Pinch zoom range: the whole page up to 4×. */
const ZOOM_MAX = 4;
const clampZoom = (value: number) => Math.min(ZOOM_MAX, Math.max(1, value));
/** Lines per page: the unit notes are stored in, the same as the editor. */
const SYSTEMS_PER_PAGE = 8;
/** Share of the width on each side where a tap turns the page. */
const EDGE = 0.2;
/** How long the page number stays after a page turn or a tap. */
const PAGE_BADGE_MS = 1500;
const THUMB_WIDTH = 96;

type PageProps = ComponentProps<typeof ScorePage>;

/**
 * The score one page at a time, turned sideways like a printed part, on every score screen
 * but practice (score viewer, 악보에서 모아보기).
 * - Tap the left or right edge, or swipe, to turn the page.
 * - "3 / 12" shows briefly at the bottom after a turn; tap the middle of the page to see it.
 * - Tap it, or swipe up from the bottom edge, for a strip of page thumbnails to jump to.
 * - Pinch to zoom; while zoomed the page scrolls, and the edges and swipe turn nothing.
 * Pages are drawn exactly as in the editor (same width, line gap, 8 lines) and scaled down
 * to fit the screen, so notes drawn in the editor land in the same place.
 */
export function ScorePager({
  measures,
  elements,
  marks,
  noteMarks,
  badges,
  strokes,
  memos,
}: {
  measures: Schemas['Measure'][];
  elements: Schemas['MusicElement'][];
  marks?: PageProps['marks'];
  noteMarks?: PageProps['noteMarks'];
  badges?: PageProps['badges'];
  strokes?: Stroke[];
  /** Memos written where the page was tapped. */
  memos?: Memo[];
}) {
  const [area, setArea] = useState({width: 0, height: 0});
  const [requestedPage, setPage] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pinchScale] = useState(() => new Animated.Value(1));
  const [pageHeight, setPageHeight] = useState(0);
  const [thumbsOpen, setThumbsOpen] = useState(false);
  const badge = usePageBadge();

  const wide = area.width >= WIDE_LAYOUT_MIN_WIDTH - 120;
  const layout = useMemo(
    () =>
      layoutScore(measures, elements, {
        perSystem: wide ? 4 : 2,
        systemsPerPage: SYSTEMS_PER_PAGE,
      }),
    [measures, elements, wide],
  );
  const pageCount = layout.pages.length;
  const page = Math.min(requestedPage, Math.max(0, pageCount - 1));

  // The editor's page at 100%: width and line gap are the same as there.
  const baseWidth = Math.min(Math.max(area.width - Spacing.xl * 2, 280), 760);
  const baseGap = wide ? 7 : 5;
  // A full page's height, so a short last page is not drawn larger than the rest.
  const fullHeight = Math.max(
    pageHeight / zoom,
    Math.max(12, baseWidth * 0.05) * 2 +
      SYSTEMS_PER_PAGE * systemHeight(baseGap) +
      24,
  );
  const fit = Math.min(
    1,
    (area.height - Spacing.lg * 2) / fullHeight,
    (area.width - Spacing.lg * 2) / baseWidth,
  );
  const pageWidth = baseWidth * zoom;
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
      const {width, zoomed: isZoomed, turnPage: turn} = latest.current;
      const x = event.x;
      if (!isZoomed && x < width * EDGE) turn(-1);
      else if (!isZoomed && x > width * (1 - EDGE)) turn(1);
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
      if (!event.canceled && event.translationY < -30) {
        setThumbsOpen(true);
      }
    },
  });

  const systems = layout.pages[page];
  const sheet =
    area.width > 0 && systems ? (
      <View
        style={{
          width: pageWidth * fit,
          height: (pageHeight || fullHeight * zoom) * fit,
        }}
      >
        <Animated.View
          style={[
            styles.sheet,
            {
              width: pageWidth,
              transform: [{scale: Animated.multiply(pinchScale, fit)}],
            },
          ]}
          onLayout={(event: LayoutChangeEvent) =>
            setPageHeight(event.nativeEvent.layout.height)
          }
        >
          <ScorePage
            tempo={page === 0 ? tempoText(elements) : null}
            systems={systems}
            width={pageWidth}
            gap={baseGap * zoom}
            marks={marks}
            noteMarks={noteMarks}
            badges={badges}
          />
          {strokes && pageHeight ? (
            <StrokeLayer
              width={pageWidth}
              height={pageHeight}
              strokes={strokes.filter(s => s.page === page)}
              drawTool={null}
              onStrokeEnd={() => {}}
            />
          ) : null}
          {memos ? (
            <MemoLayer
              memos={memos.filter(m => m.at?.page === page)}
              width={pageWidth}
              gap={baseGap * zoom}
            />
          ) : null}
        </Animated.View>
      </View>
    ) : null;

  return (
    <View
      style={styles.canvas}
      onLayout={(event: LayoutChangeEvent) => {
        const {width, height} = event.nativeEvent.layout;
        setArea({width, height});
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
                {sheet}
              </ScrollView>
            </ScrollView>
          ) : (
            <View style={[styles.flex, styles.centered]}>{sheet}</View>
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
          <PageThumbnails
            pages={layout.pages}
            page={page}
            elements={elements}
            baseWidth={baseWidth}
            baseGap={baseGap}
            fullHeight={fullHeight}
            onPick={goTo}
          />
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

/** Shows the page number for a moment; `flash` shows it again. */
export function usePageBadge() {
  const [visible, setVisible] = useState(false);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (hide.current) clearTimeout(hide.current);
    },
    [],
  );
  const flash = () => {
    setVisible(true);
    if (hide.current) clearTimeout(hide.current);
    hide.current = setTimeout(() => setVisible(false), PAGE_BADGE_MS);
  };
  return {visible, flash};
}

/** "3 / 12" at the bottom centre; tapping it opens the page thumbnails. */
export function PageBadge({
  visible,
  label,
  onPress,
}: {
  visible: boolean;
  label: string;
  onPress: () => void;
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const animation = Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: visible ? 120 : 300,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [visible, opacity]);
  return (
    <Animated.View
      style={[styles.pageBadge, {opacity}]}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}쪽, 눌러서 쪽 고르기`}
        onPress={onPress}
        style={styles.badgeButton}
        hitSlop={8}
      >
        <AppText style={styles.badgeText}>{label}</AppText>
      </Pressable>
    </Animated.View>
  );
}

/** Pages as small thumbnails in a row over the bottom of the score; pick one to go there. */
function PageThumbnails({
  pages,
  page,
  elements,
  baseWidth,
  baseGap,
  fullHeight,
  onPick,
}: {
  pages: PageProps['systems'][];
  page: number;
  elements: Schemas['MusicElement'][];
  baseWidth: number;
  baseGap: number;
  fullHeight: number;
  onPick: (page: number) => void;
}) {
  const scale = THUMB_WIDTH / baseWidth;
  const thumbHeight = fullHeight * scale;
  const step = THUMB_WIDTH + Spacing.md;
  return (
    <View style={styles.thumbs}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.thumbRow}
        contentOffset={{x: Math.max(0, (page - 1) * step), y: 0}}
      >
        {pages.map((systems, index) => {
          const first = systems[0]?.[0]?.measure.displayNumber;
          const last = systems.at(-1)?.at(-1)?.measure.displayNumber;
          const range = first && last ? `${first}–${last}` : '';
          const current = index === page;
          return (
            <Pressable
              key={systems[0]?.[0]?.measure.measureId ?? index}
              accessibilityRole="button"
              accessibilityLabel={`${index + 1}쪽${range ? `, ${range}마디` : ''}`}
              accessibilityState={{selected: current}}
              onPress={() => onPick(index)}
              style={({pressed}) => [styles.thumb, pressed && styles.pressed]}
            >
              <View
                style={[
                  styles.thumbSheet,
                  {width: THUMB_WIDTH, height: thumbHeight},
                  current && styles.thumbCurrent,
                ]}
              >
                <View
                  pointerEvents="none"
                  style={[
                    styles.thumbInner,
                    {width: baseWidth, transform: [{scale}]},
                  ]}
                >
                  <ScorePage
                    tempo={index === 0 ? tempoText(elements) : null}
                    systems={systems}
                    width={baseWidth}
                    gap={baseGap}
                  />
                </View>
              </View>
              <AppText
                variant="caption"
                style={[styles.thumbLabel, current && styles.thumbLabelOn]}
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
  );
}

/** "150%" while pinching; when zoomed, tapping it goes back to the whole page. */
export function ZoomBadge({
  zoom,
  pinchScale,
  onReset,
}: {
  zoom: number;
  pinchScale: Animated.Value;
  onReset: () => void;
}) {
  const [live, setLive] = useState<number | null>(null);
  useEffect(() => {
    const id = pinchScale.addListener(({value}) =>
      setLive(value === 1 ? null : value),
    );
    return () => pinchScale.removeListener(id);
  }, [pinchScale]);
  const percent = Math.round(zoom * (live ?? 1) * 100);
  if (live === null && zoom === 1) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`확대 ${percent}%, 눌러서 쪽 전체 보기`}
      disabled={live !== null}
      onPress={onReset}
      style={styles.zoomBadge}
    >
      <AppText style={styles.badgeText}>{percent}%</AppText>
      {live === null ? (
        <AppText style={styles.zoomHint}>· 쪽 맞춤</AppText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  canvas: {flex: 1, backgroundColor: Colors.sidebar, overflow: 'hidden'},
  centered: {alignItems: 'center', justifyContent: 'center'},
  sheet: {
    transformOrigin: 'top left',
    backgroundColor: Colors.background,
    borderRadius: 4,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: {width: 0, height: 1},
    elevation: 2,
  },
  pullStrip: {position: 'absolute', left: 0, right: 0, bottom: 0, height: 28},
  pageBadge: {
    position: 'absolute',
    bottom: Spacing.lg,
    alignSelf: 'center',
  },
  badgeButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(17,17,17,0.82)',
  },
  zoomBadge: {
    position: 'absolute',
    right: Spacing.lg,
    bottom: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(17,17,17,0.82)',
  },
  badgeText: {
    color: Colors.onPrimary,
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  zoomHint: {color: Colors.onPrimary, fontSize: 13},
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
  thumbSheet: {
    overflow: 'hidden',
    backgroundColor: Colors.background,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  thumbCurrent: {borderWidth: 2, borderColor: Colors.text},
  thumbInner: {transformOrigin: 'top left'},
  thumbLabel: {marginTop: 4, color: Colors.textSecondary},
  thumbLabelOn: {color: Colors.text, fontWeight: '600'},
  thumbRange: {color: Colors.textSecondary, fontVariant: ['tabular-nums']},
  pressed: {opacity: 0.7},
});
