import type {Measure} from '@/score/notation';
import {
  boxAt,
  elementBox,
  rowForInk,
  rowLayout,
  screenBoxes,
  staffRows,
  type ScreenBox,
} from '@/score/original-geometry';
import {
  cross,
  seeded,
  writeLevel,
} from '@/score/pen/__fixtures__/synthetic-ink';
import {interpretInk, type PenSystem} from '@/score/pen/interpret';
import type {MeasureBox} from '@/score/sheets';

function measure(n: number): Measure {
  return {
    measureId: `m${n}`,
    versionId: 'v1',
    scorePartId: 'part1',
    stableKey: `k${n}`,
    displayNumber: String(n),
    playOrder: n,
    isExcluded: false,
    sourcePosition: null,
  };
}

const box = (
  n: number,
  x: number,
  y: number,
  width: number,
  height = 28,
): ScreenBox => ({measure: measure(n), x, y, width, height});

// Two lines of a slightly tilted photo; the measures are not equally wide.
const top = [box(1, 60, 100, 120), box(2, 180, 101, 260), box(3, 440, 102, 90)];
const bottom = [box(4, 40, 200, 300), box(5, 340, 199, 220)];

describe('staffRows', () => {
  it('groups boxes into lines, top to bottom and left to right', () => {
    const rows = staffRows([bottom[1], top[2], top[0], bottom[0], top[1]]);
    expect(rows.map(r => r.map(b => b.measure.displayNumber))).toEqual([
      ['1', '2', '3'],
      ['4', '5'],
    ]);
  });
});

describe('boxAt', () => {
  const rows = staffRows([...top, ...bottom]);
  it('finds the measure under a point, or the nearest on the nearest line', () => {
    expect(boxAt(rows, 300, 110)?.measure.displayNumber).toBe('2');
    expect(boxAt(rows, 20, 215)?.measure.displayNumber).toBe('4');
    expect(boxAt(rows, 900, 150)?.measure.displayNumber).toBe('3');
    expect(boxAt([], 0, 0)).toBeNull();
  });
});

describe('rowLayout', () => {
  const layout = rowLayout(top);
  const {geometry} = layout;

  it('stretches each measure to the system width and back', () => {
    // The bar lines of measure 2 land on the system's bar lines.
    expect(layout.toSystem({x: 180, y: 101}).x).toBeCloseTo(geometry.xOf(1));
    expect(layout.toSystem({x: 439.9, y: 101}).x).toBeCloseTo(
      geometry.xOf(2),
      0,
    );
    // The staff top of each measure is the system's staff top.
    expect(layout.toSystem({x: 470, y: 102}).y).toBeCloseTo(geometry.staffTop);
    const back = layout.toSheet(1, layout.toSystem({x: 300, y: 140}));
    expect(back.x).toBeCloseTo(300);
    expect(back.y).toBeCloseTo(140);
  });

  it('gives ink between two lines to the upper one, written under its staff', () => {
    const layouts = [rowLayout(bottom), rowLayout(top)];
    const at = (y: number) => rowForInk(layouts, [[{x: 100, y}]])?.row;
    // Under the upper staff, nearer the lower one: still the upper line's.
    expect(at(172)).toBe(top);
    expect(at(190)).toBe(top);
    // Within a space above the lower staff, and on it: the lower line's.
    expect(at(197)).toBe(bottom);
    expect(at(214)).toBe(bottom);
    // Above the first line.
    expect(at(40)).toBe(top);
  });

  /** Reads ink drawn on the sheet as the editor does. */
  const read = (ink: {x: number; y: number}[][]) => {
    const row = rowForInk([rowLayout(top), rowLayout(bottom)], ink);
    if (!row) throw new Error('no row');
    const system: PenSystem = {
      left: 0,
      top: 0,
      geometry: row.geometry,
      measures: row.row.map(b => ({
        measure: b.measure,
        elements: [],
        symbols: [],
      })),
    };
    return interpretInk(
      ink.map(s => s.map(row.toSystem)),
      [system],
      row.gap,
    );
  };

  it('reads a level written under a measure of the original', () => {
    // Under the wide measure 2, near its third beat: the staff is 28 px tall (gap 7), and
    // levels are written about 2.6 gaps below it.
    const ink = writeLevel('mf', seeded(3), {x: 330, y: 101 + 28 + 18}, 20);
    expect(read(ink)).toMatchObject({
      kind: 'symbol',
      measure: {measureId: 'm2'},
      symbol: 'mf',
      beatOffset: 2,
    });
  });

  it('reads an X over a narrow measure of the lower line', () => {
    const ink = cross(450, 199 + 14, 180, 34);
    expect(read(ink)).toEqual({kind: 'exclude', measure: bottom[1].measure});
  });
});

describe('screenBoxes and elementBox', () => {
  it('scales the boxes of one sheet', () => {
    const boxes: MeasureBox[] = [
      {
        measure: measure(1),
        sheetKey: '0:0',
        x: 100,
        y: 50,
        width: 200,
        height: 40,
      },
      {measure: measure(2), sheetKey: '1:0', x: 0, y: 0, width: 10, height: 10},
    ];
    expect(screenBoxes(boxes, '0:0', 0.5)).toEqual([
      {measure: measure(1), x: 50, y: 25, width: 100, height: 20},
    ]);
  });

  it('reads an element position, or none', () => {
    const element = {
      sourcePosition: {
        fileOrder: 2,
        page: 0,
        bbox: {x: 1, y: 2, width: 3, height: 4},
      },
    } as never;
    expect(elementBox(element)).toEqual({
      fileOrder: 2,
      page: 0,
      x: 1,
      y: 2,
      width: 3,
      height: 4,
    });
    expect(elementBox({sourcePosition: {}} as never)).toBeNull();
  });
});
