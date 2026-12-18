import {useRef} from 'react';
import {StyleSheet, View} from 'react-native';

import {
  StaffSystem,
  type MeasureBadge,
  type MeasureMarks,
  type MeasureView,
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

type Props = {
  title: string;
  partName: string;
  tempo?: string | null;
  systems: MeasureView[][];
  width: number;
  gap?: number;
  pageNumber?: number;
  highlightMeasureId?: string | null;
  playhead?: number | null;
  badges?: Record<string, MeasureBadge | undefined>;
  marks?: Record<string, MeasureMarks | undefined>;
  selectedMeasureId?: string | null;
  /** Location is relative to the page sheet. */
  onMeasurePress?: (
    measureId: string,
    location: {x: number; y: number},
  ) => void;
};

/** One printed page: title block and systems, drawn on a white sheet. */
export function ScorePage({
  title,
  partName,
  tempo,
  systems,
  width,
  gap = 7,
  pageNumber,
  onMeasurePress,
  ...systemProps
}: Props) {
  const padding = Math.max(12, width * 0.05);
  const innerWidth = width - padding * 2;
  const systemTops = useRef(new Map<string, number>());
  return (
    <View style={[styles.page, {width, padding}]}>
      <AppText style={styles.title}>{title}</AppText>
      <View style={styles.meta}>
        <AppText variant="caption">{partName}</AppText>
      </View>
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
            onLayout={event =>
              systemTops.current.set(key, event.nativeEvent.layout.y)
            }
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
    borderWidth: 1,
    borderColor: Colors.border,
    alignSelf: 'center',
  },
  title: {fontSize: 20, fontWeight: '700', textAlign: 'center'},
  meta: {flexDirection: 'row', justifyContent: 'space-between', marginTop: 4},
  tempo: {color: Colors.text, marginTop: 4},
  pageNumber: {textAlign: 'center', marginTop: 8},
});
