import type {Schemas} from '@/api/client';
import type {MeasureView} from '@/components/score/staff-system';
import {notePitch, pitchToStaffStep} from '@/score/notation';
import {systemGeometry} from '@/score/staff-geometry';

type Element = Schemas['MusicElement'];

/** Notes the recognizer was unsure of (READ-008), in the order they are played. */
export function uncertainInPlayOrder(pages: MeasureView[][][]): Element[] {
  const result: Element[] = [];
  for (const systems of pages) {
    for (const system of systems) {
      for (const {elements} of system) {
        result.push(
          ...elements
            .filter(e => e.recognitionStatus === 'UNCERTAIN')
            .sort((a, b) => a.beatOffset - b.beatOffset),
        );
      }
    }
  }
  return result;
}

/** Where the "?" of an uncertain note is drawn on its page sheet. */
export type UncertainSpot = {element: Element; x: number; y: number};

/**
 * Page positions of the "?" marks of one page, so they can be tapped whatever tool is in use.
 * Uses the same geometry as StaffSystem: the ring around the note head and the "?" at its
 * upper right. `systemTops` holds each system's top on the sheet, by its first measure;
 * systems not laid out yet are skipped.
 */
export function uncertainSpots(
  systems: MeasureView[][],
  options: {
    pageWidth: number;
    padding: number;
    gap: number;
    systemTops: Record<string, number | undefined>;
  },
): UncertainSpot[] {
  const {pageWidth, padding, gap, systemTops} = options;
  const spots: UncertainSpot[] = [];
  for (const system of systems) {
    const top = systemTops[system[0]?.measure.measureId ?? ''];
    if (top === undefined) continue;
    const geometry = systemGeometry(
      pageWidth - padding * 2,
      gap,
      system.length,
    );
    system.forEach(({elements}, index) => {
      for (const element of elements) {
        if (
          element.recognitionStatus !== 'UNCERTAIN' ||
          element.elementType !== 'NOTE'
        ) {
          continue;
        }
        const pitch = notePitch(element);
        const step = pitch ? pitchToStaffStep(pitch) : null;
        if (step === null) continue;
        spots.push({
          element,
          // Between the note head and its "?".
          x: padding + geometry.noteX(index, element.beatOffset) + gap,
          y: top + geometry.stepY(step) - gap * 0.6,
        });
      }
    });
  }
  return spots;
}
