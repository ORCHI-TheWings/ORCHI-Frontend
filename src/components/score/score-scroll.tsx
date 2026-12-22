import {type ComponentProps, useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {GestureDetector, usePinchGesture} from 'react-native-gesture-handler';

import type {Schemas} from '@/api/client';
import {StrokeLayer} from '@/components/editor/stroke-layer';
import {layoutScore, ScorePage, tempoText} from '@/components/score/score-page';
import {AppText} from '@/components/ui/text';
import {
  Colors,
  Radius,
  Spacing,
  WIDE_LAYOUT_MIN_WIDTH,
} from '@/constants/theme';
import type {Stroke} from '@/score/annotations';

/** Pinch zoom range: half a page up to 4×, like common PDF and note apps. */
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;
const clampZoom = (value: number) =>
  Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));

type PageProps = ComponentProps<typeof ScorePage>;

/**
 * The score as one long sheet that scrolls down, the way every score screen but practice
 * shows it (score viewer, 악보에서 모아보기): pinch to zoom, "150%" badge to go back to fit
 * width, and "2 / 3쪽" while scrolling. Pages are 8-line blocks, the unit notes are stored
 * in, joined without a seam.
 */
export function ScoreScroll({
  measures,
  elements,
  marks,
  noteMarks,
  badges,
  strokes,
}: {
  measures: Schemas['Measure'][];
  elements: Schemas['MusicElement'][];
  marks?: PageProps['marks'];
  noteMarks?: PageProps['noteMarks'];
  badges?: PageProps['badges'];
  strokes?: Stroke[];
}) {
  const [area, setArea] = useState({width: 0, height: 0});
  const [pageHeights, setPageHeights] = useState<Record<number, number>>({});
  const [zoom, setZoom] = useState(1);
  const [pinchScale] = useState(() => new Animated.Value(1));

  const wideCanvas = area.width >= WIDE_LAYOUT_MIN_WIDTH - 120;
  const layout = useMemo(
    () =>
      layoutScore(measures, elements, {
        perSystem: wideCanvas ? 4 : 2,
        systemsPerPage: 8,
      }),
    [measures, elements, wideCanvas],
  );
  const scrollPage = useScrollPage(
    layout.pages.length,
    pageHeights,
    area.height,
  );

  const fitWidth = Math.min(Math.max(area.width - Spacing.xl * 2, 280), 760);
  const pageWidth = fitWidth * zoom;
  const gap = (wideCanvas ? 7 : 5) * zoom;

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

  return (
    <View
      style={styles.canvas}
      onLayout={(event: LayoutChangeEvent) => {
        const {width, height} = event.nativeEvent.layout;
        setArea({width, height});
      }}
    >
      <GestureDetector gesture={pinch}>
        <ScrollView
          style={styles.flex}
          scrollEventThrottle={32}
          onScroll={event =>
            scrollPage.onScroll(event.nativeEvent.contentOffset.y)
          }
        >
          <ScrollView
            horizontal
            contentContainerStyle={[
              styles.canvasContent,
              {minWidth: area.width},
            ]}
          >
            <Animated.View
              style={[styles.pages, {transform: [{scale: pinchScale}]}]}
            >
              {area.width > 0
                ? layout.pages.map((systems, pageIndex) => (
                    <View
                      key={systems[0]?.[0]?.measure.measureId ?? pageIndex}
                      // Overlap the previous page's bottom padding so the seam is as
                      // tall as one page padding, not two.
                      style={
                        pageIndex > 0
                          ? {marginTop: -Math.max(12, pageWidth * 0.05)}
                          : undefined
                      }
                      onLayout={(event: LayoutChangeEvent) => {
                        const height = event.nativeEvent.layout.height;
                        setPageHeights(prev =>
                          prev[pageIndex] === height
                            ? prev
                            : {...prev, [pageIndex]: height},
                        );
                      }}
                    >
                      <ScorePage
                        tempo={pageIndex === 0 ? tempoText(elements) : null}
                        systems={systems}
                        width={pageWidth}
                        gap={gap}
                        seamless
                        marks={marks}
                        noteMarks={noteMarks}
                        badges={badges}
                      />
                      {strokes && pageHeights[pageIndex] ? (
                        <StrokeLayer
                          width={pageWidth}
                          height={pageHeights[pageIndex]}
                          strokes={strokes.filter(s => s.page === pageIndex)}
                          drawTool={null}
                          onStrokeEnd={() => {}}
                        />
                      ) : null}
                    </View>
                  ))
                : null}
            </Animated.View>
          </ScrollView>
        </ScrollView>
      </GestureDetector>
      {layout.pages.length > 1 ? (
        <ScrollPageBadge
          page={scrollPage.page}
          pageCount={layout.pages.length}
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

/**
 * The page under the top third of the screen while scrolling, or null a moment after the
 * scroll stops. `pageHeights` are the laid-out heights of the pages, top to bottom.
 */
export function useScrollPage(
  pageCount: number,
  pageHeights: Record<number, number>,
  viewportHeight: number,
) {
  const [page, setPage] = useState<number | null>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (hide.current) clearTimeout(hide.current);
    },
    [],
  );
  const onScroll = (y: number) => {
    const probe = y + viewportHeight / 3;
    let top = 0;
    let current = 0;
    for (let i = 0; i < pageCount; i++) {
      top += pageHeights[i] ?? 0;
      current = i;
      if (probe < top) break;
    }
    setPage(current);
    if (hide.current) clearTimeout(hide.current);
    hide.current = setTimeout(() => setPage(null), 1200);
  };
  return {page, onScroll};
}

/** "2 / 3쪽" at the bottom centre, faded in while scrolling and out after. */
export function ScrollPageBadge({
  page,
  pageCount,
}: {
  page: number | null;
  pageCount: number;
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState(0);
  const visible = page !== null;
  useEffect(() => {
    const animation = Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: visible ? 120 : 300,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [visible, opacity]);
  if (page !== null && page !== shown) setShown(page);
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.pageBadge, {opacity}]}
      accessibilityLiveRegion="polite"
    >
      <AppText style={styles.badgeText}>
        {shown + 1} / {pageCount}쪽
      </AppText>
    </Animated.View>
  );
}

/** "150%" while pinching; when zoomed, tapping it goes back to fit width. */
function ZoomBadge({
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
      accessibilityLabel={`확대 ${percent}%, 눌러서 화면 폭에 맞추기`}
      disabled={live !== null}
      onPress={onReset}
      style={styles.zoomBadge}
    >
      <AppText style={styles.badgeText}>{percent}%</AppText>
      {live === null ? (
        <AppText style={styles.zoomHint}>· 폭 맞춤</AppText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  canvas: {flex: 1, backgroundColor: Colors.sidebar},
  canvasContent: {padding: Spacing.xl, justifyContent: 'center'},
  pages: {
    alignItems: 'center',
    transformOrigin: 'top',
    backgroundColor: Colors.background,
    borderRadius: 4,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: {width: 0, height: 1},
    elevation: 2,
  },
  pageBadge: {
    position: 'absolute',
    bottom: Spacing.lg,
    alignSelf: 'center',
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
});
