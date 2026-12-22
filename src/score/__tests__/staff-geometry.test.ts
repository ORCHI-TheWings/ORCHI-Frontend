import {coversWholeMeasure, type PlacedSymbol} from '@/score/notation';
import {systemGeometry} from '@/score/staff-geometry';

const GAP = 7;
const geometry = systemGeometry(640, GAP, 4);

describe('systemGeometry', () => {
  it('lays measures out left to right after the clef', () => {
    expect(geometry.xOf(0)).toBeCloseTo(1 + GAP * 4.2);
    expect(geometry.xOf(1) - geometry.xOf(0)).toBeCloseTo(
      geometry.measureWidth,
    );
    expect(geometry.xOf(4)).toBeCloseTo(640 - 1);
  });

  it('finds the measure under an x and clamps outside the system', () => {
    expect(geometry.measureIndexAt(geometry.xOf(2) + 1)).toBe(2);
    expect(geometry.measureIndexAt(0)).toBe(0);
    expect(geometry.measureIndexAt(10000)).toBe(3);
  });

  it('spaces the four beats evenly inside a measure', () => {
    const step = geometry.noteX(1, 1) - geometry.noteX(1, 0);
    expect(step).toBeGreaterThan(0);
    expect(geometry.noteX(1, 3) - geometry.noteX(1, 2)).toBeCloseTo(step);
    expect(geometry.noteX(1, 0)).toBeGreaterThan(geometry.xOf(1));
    expect(geometry.noteX(1, 3)).toBeLessThan(geometry.xOf(2));
  });
});

describe('coversWholeMeasure', () => {
  it.each<[string, PlacedSymbol, boolean]>([
    [
      'a symbol button (beat 0, four beats)',
      {symbol: 'p', beatOffset: 0, duration: 4},
      true,
    ],
    ['an annotation symbol without a beat', {symbol: 'f'}, true],
    [
      'a level written on the first note',
      {symbol: 'p', beatOffset: 0, duration: 0},
      false,
    ],
    [
      'a hairpin over part of the measure',
      {symbol: 'crescendo', beatOffset: 0, duration: 3},
      false,
    ],
    [
      'a level on a later beat',
      {symbol: 'mf', beatOffset: 2, duration: 0},
      false,
    ],
  ])('%s', (_name, placed, expected) => {
    expect(coversWholeMeasure(placed)).toBe(expected);
  });
});

describe('symbolSlots', () => {
  it('puts whole-measure symbols side by side from the start of the measure', () => {
    const slots = geometry.symbolSlots(1, [
      {symbol: 'p', beatOffset: 0, duration: 4},
      {symbol: 'crescendo', beatOffset: 0, duration: 4},
    ]);
    expect(slots[0]).toMatchObject({
      x: geometry.xOf(1) + GAP * 1.2,
      centered: false,
    });
    expect(slots[1].x).toBeCloseTo(geometry.xOf(1) + GAP * 1.2 + GAP * 3.2);
    expect(slots[1].width).toBeCloseTo(GAP * 9);
  });

  it('centers a level on its note and spans a hairpin from note to note', () => {
    const [level, hairpin] = geometry.symbolSlots(0, [
      {symbol: 'mf', beatOffset: 2, duration: 0},
      {symbol: 'decrescendo', beatOffset: 1, duration: 2},
    ]);
    expect(level).toEqual({
      x: geometry.noteX(0, 2),
      width: GAP * 1.3 * 2,
      centered: true,
    });
    expect(hairpin.x).toBeCloseTo(geometry.noteX(0, 1));
    expect(hairpin.x + hairpin.width).toBeCloseTo(geometry.noteX(0, 3));
  });

  it('starts a hairpin after a level written on the same note', () => {
    const [level, hairpin] = geometry.symbolSlots(0, [
      {symbol: 'pp', beatOffset: 1, duration: 0},
      {symbol: 'crescendo', beatOffset: 1, duration: 2},
    ]);
    expect(hairpin.x).toBeGreaterThan(level.x + level.width / 2);
    expect(hairpin.x + hairpin.width).toBeCloseTo(geometry.noteX(0, 3));
  });

  it('does not place whole-measure symbols in the columns of placed ones', () => {
    const slots = geometry.symbolSlots(0, [
      {symbol: 'ff', beatOffset: 3, duration: 0},
      {symbol: 'f', beatOffset: 0, duration: 4},
    ]);
    expect(slots[1].x).toBeCloseTo(geometry.xOf(0) + GAP * 1.2);
  });
});
