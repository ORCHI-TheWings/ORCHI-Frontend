import type {Schemas} from '@/api/client';
import type {MeasureView} from '@/components/score/staff-system';
import {measureAt} from '@/score/memo-box';
import {systemGeometry} from '@/score/staff-geometry';

const view = (measureId: string): MeasureView => ({
  measure: {measureId} as Schemas['Measure'],
  elements: [],
});

describe('measureAt', () => {
  const gap = 6;
  const pageWidth = 600;
  const padding = 30;
  const systems = [
    [view('a1'), view('a2')],
    [view('b1'), view('b2')],
  ];
  const systemTops = {a1: 0, b1: 120};
  const geometry = systemGeometry(pageWidth - padding * 2, gap, 2);
  const options = {pageWidth, padding, gap, systemTops};

  it('picks the nearest staff, then the measure across', () => {
    const rightHalf = padding + geometry.xOf(1) + 10;
    expect(measureAt(systems, options, rightHalf, 20)).toBe('a2');
    expect(measureAt(systems, options, padding + 5, 150)).toBe('b1');
  });

  it('is null before the page is laid out', () => {
    expect(measureAt(systems, {...options, systemTops: {}}, 50, 50)).toBeNull();
  });
});
