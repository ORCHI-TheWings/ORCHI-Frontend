import {useRef} from 'react';
import {StyleSheet, View} from 'react-native';

import {
  StaffSystem,
  systemHeight,
  type MeasureBadge,
  type MeasureMarks,
  type MeasureView,
  type NoteMark,
} from '@/components/score/staff-system';
import {AppText} from '@/components/ui/text';
import {Colors} from '@/constants/theme';
import {
  elementsByMeasure,
  sortByPlayOrder,
  tempoMarking,
  type Measure,
  type MusicElement,
} from '@/score/notation';

export type ScorePageLayout = {
  pages: MeasureView[][][];
  perSystem: number;
};

/** Splits measures (play order) into pages of systems. */
export function layoutScore(
  measures: Measure[],
  elements: MusicElement[],
  options: {perSystem: number; systemsPerPage: number},
): ScorePageLayout {
  const byMeasure = elementsByMeasure(elements);
  const views: MeasureView[] = sortByPlayOrder(measures).map(measure => ({
    measure,
    elements: byMeasure.get(measure.measureId) ?? [],
  }));
  const systems: MeasureView[][] = [];
  for (let i = 0; i < views.length; i += options.perSystem) {
    systems.push(views.slice(i, i + options.perSystem));
  }
  const pages: MeasureView[][][] = [];
  for (let i = 0; i < systems.length; i += options.systemsPerPage) {
    pages.push(systems.slice(i, i + options.systemsPerPage));
  }
  return {pages, perSystem: options.perSystem};
}

/** Index of the page containing the measure, or 0. */
export function pageOfMeasure(
  layout: ScorePageLayout,
  measureId: string,
): number {
  const index = layout.pages.findIndex(page =>
    page.some(system => system.some(v => v.measure.measureId === measureId)),
  );
  return Math.max(0, index);
}

export function tempoText(elements: MusicElement[]): string | null {
  for (const element of elements) {
    const tempo = tempoMarking(element);
    if (tempo) return `${tempo.text ? `${tempo.text} · ` : ''}♩ = ${tempo.bpm}`;
  }
  return null;
}

/** Portrait sheet (A4, 1 : √2). */
export const PAPER_RATIO = Math.SQRT2;

type Props = {
  tempo?: string | null;
  /**
   * Draw a real sheet: height = width × PAPER_RATIO, with the systems spread over it as on
   * a printed page sized for `paper.systemsPerPage` systems.
   */
  paper?: {systemsPerPage: number};
  systems: MeasureView[][];
  width: number;
  gap?: number;
  pageNumber?: number;
  /**
   * Part of one long sheet: no shadow or rounded corners of its own, so pages stacked
   * without a gap read as one continuous score.
   */
  seamless?: boolean;
  highlightMeasureId?: string | null;
  playhead?: number | null;
  badges?: Record<string, MeasureBadge | undefined>;
  noteMarks?: Record<string, NoteMark | undefined>;
  marks?: Record<string, MeasureMarks | undefined>;
  selectedMeasureId?: string | null;
  /** Location is relative to the page sheet. */
  onMeasurePress?: (
    measureId: string,
    location: {x: number; y: number},
  ) => void;
  /** Reports where a system sits on the sheet: its first measure and its top edge. */
  onSystemLayout?: (firstMeasureId: string, top: number) => void;
};

/** Blank margin around the systems of a sheet `width` wide. */
export function pagePadding(width: number): number {
  return Math.max(12, width * 0.05);
}

/**
 * One page of recognized measures, drawn on a white sheet. The score's title is list
 * metadata, not page content, so it is not drawn here; the original page carries its own.
 */
export function ScorePage({
  tempo,
  systems,
  width,
  gap = 7,
  pageNumber,
  seamless = false,
  onMeasurePress,
  onSystemLayout,
  paper,
  ...systemProps
}: Props) {
  const padding = pagePadding(width);
  const innerWidth = width - padding * 2;
  const systemTops = useRef(new Map<string, number>());
  const height = paper ? width * PAPER_RATIO : undefined;
  // Spare height of a full page shared between its systems; a short last page keeps the
  // same spacing and leaves the bottom empty, like print.
  const systemSpacing = paper
    ? Math.max(
        0,
        (width * PAPER_RATIO -
          padding * 2 -
          PAPER_CHROME -
          paper.systemsPerPage * systemHeight(gap)) /
          paper.systemsPerPage,
      )
    : 0;
  return (
    <View
      style={[
        seamless ? styles.seamless : styles.page,
        {width, height, padding},
      ]}
    >
      {tempo ? (
        <AppText variant="caption" style={styles.tempo}>
          {tempo}
        </AppText>
      ) : null}
      {systems.map(system => {
        const key = system[0]?.measure.measureId ?? '';
        return (
          <View
            key={key}
            style={systemSpacing ? {marginBottom: systemSpacing} : undefined}
            onLayout={event => {
              systemTops.current.set(key, event.nativeEvent.layout.y);
              onSystemLayout?.(key, event.nativeEvent.layout.y);
            }}
          >
            <StaffSystem
              measures={system}
              width={innerWidth}
              gap={gap}
              onMeasurePress={
                onMeasurePress
                  ? (measureId, location) =>
                      onMeasurePress(measureId, {
                        x: padding + location.x,
                        y: (systemTops.current.get(key) ?? 0) + location.y,
                      })
                  : undefined
              }
              {...systemProps}
            />
          </View>
        );
      })}
      {paper ? <View style={styles.fill} /> : null}
      {pageNumber ? (
        <AppText variant="caption" style={styles.pageNumber}>
          {pageNumber}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: Colors.background,
    borderRadius: 4,
    alignSelf: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: {width: 0, height: 1},
    elevation: 2,
  },
  seamless: {backgroundColor: Colors.background, alignSelf: 'center'},
  tempo: {color: Colors.text, marginTop: 4},
  pageNumber: {textAlign: 'center', marginTop: 8},
  fill: {flex: 1},
});

/** Tempo line and page number on a sheet, besides its padding and systems. */
const PAPER_CHROME = 56;
