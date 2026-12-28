import type {MeasureView} from '@/components/score/staff-system';
import {systemGeometry} from '@/score/staff-geometry';

/** Line height of a memo, as a multiple of its font size. */
export const MEMO_LINE = 1.3;
/** The smallest box a memo can be written in or resized to, in line gaps. */
export const MEMO_MIN_GAPS = 1.6;

/** A memo's box on its page, in page pixels: top-left corner and line height. */
export type MemoBox = {x: number; y: number; h: number};

export const memoFontSize = (h: number) => h / MEMO_LINE;

/**
 * The measure under a point of the page, for a memo written by dragging a box: the system
 * whose staff is nearest vertically, then the measure across. Null before the page is laid
 * out.
 */
export function measureAt(
  systems: MeasureView[][],
  options: {
    pageWidth: number;
    padding: number;
    gap: number;
    systemTops: Record<string, number | undefined>;
  },
  x: number,
  y: number,
): string | null {
  const {pageWidth, padding, gap, systemTops} = options;
  let best: {measureId: string; distance: number} | null = null;
  for (const system of systems) {
    const top = systemTops[system[0]?.measure.measureId ?? ''];
    if (top === undefined || system.length === 0) continue;
    const geometry = systemGeometry(
      pageWidth - padding * 2,
      gap,
      system.length,
    );
    const staffMiddle = top + (geometry.staffTop + geometry.staffBottom) / 2;
    const distance = Math.abs(y - staffMiddle);
    if (best && best.distance <= distance) continue;
    const index = geometry.measureIndexAt(x - padding);
    best = {measureId: system[index].measure.measureId, distance};
  }
  return best?.measureId ?? null;
}
