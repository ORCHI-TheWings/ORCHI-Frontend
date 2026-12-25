import {
  cross,
  drawHairpin,
  DYNAMIC_LEVELS,
  line,
  scribble,
  seeded,
  writeLevel,
} from '@/score/pen/__fixtures__/synthetic-ink';
import {
  boundsOf,
  inkInBox,
  inked,
  isCross,
  readHairpin,
  readLetters,
} from '@/score/pen/recognizer';

/** Staff line spacing the sizes below are relative to. */
const UNIT = 7;

describe('readLetters', () => {
  it.each(DYNAMIC_LEVELS)('reads synthetic %s', level => {
    const random = seeded(DYNAMIC_LEVELS.indexOf(level) + 1);
    const misread: string[] = [];
    for (let i = 0; i < 10; i++) {
      const reading = readLetters(writeLevel(level, random));
      if (reading?.level !== level) misread.push(reading?.level ?? 'nothing');
    }
    expect(misread).toEqual([]);
  });

  it.each([
    ['an underline', [line({x: 100, y: 200}, {x: 220, y: 202})]],
    ['a vertical line', [line({x: 100, y: 200}, {x: 101, y: 240})]],
    ['a zigzag', scribble(150, 200, 96, 20)],
    ['an X', cross(115, 215, 30, 30)],
    [
      'two parallel lines',
      [
        line({x: 100, y: 200}, {x: 200, y: 200}),
        line({x: 100, y: 212}, {x: 200, y: 212}),
      ],
    ],
    [
      'a circle',
      [
        Array.from({length: 40}, (_, i) => ({
          x: 150 + 18 * Math.cos(i / 6.2),
          y: 200 + 18 * Math.sin(i / 6.2),
        })),
      ],
    ],
  ])('does not read %s as a level', (_name, ink) => {
    expect(readLetters(ink)).toBeNull();
  });

  it('does not read more than nine strokes', () => {
    const many = Array.from({length: 10}, (_, i) =>
      line({x: i * 10, y: 0}, {x: i * 10, y: 20}),
    );
    expect(readLetters(many)).toBeNull();
  });
});

describe('readHairpin', () => {
  it.each([
    ['crescendo', 1],
    ['crescendo', 2],
    ['decrescendo', 1],
    ['decrescendo', 2],
  ] as const)('reads a %s drawn with %d stroke(s)', (direction, strokes) => {
    const ink = drawHairpin(direction, 100, 190, 300, strokes);
    const box = boundsOf(ink);
    expect(readHairpin(ink, UNIT)).toEqual({
      kind: 'hairpin',
      direction,
      x1: box.minX,
      x2: box.maxX,
    });
  });

  it('rejects a single line, a short wedge and letters', () => {
    expect(
      readHairpin([line({x: 100, y: 300}, {x: 200, y: 300})], UNIT),
    ).toBeNull();
    // Narrower than three staff spaces.
    expect(
      readHairpin(drawHairpin('crescendo', 100, 115, 300, 1, 6), UNIT),
    ).toBeNull();
    expect(readHairpin(writeLevel('pp', seeded(3)), UNIT)).toBeNull();
    expect(readHairpin(writeLevel('mp', seeded(3)), UNIT)).toBeNull();
  });
});

describe('isCross', () => {
  it('accepts two straight strokes crossing near their middles', () => {
    expect(isCross(cross(160, 220, 120, 36), UNIT)).toBe(true);
  });

  it('rejects a two-stroke hairpin, parallel lines and one stroke', () => {
    expect(isCross(drawHairpin('crescendo', 100, 220, 220, 2), UNIT)).toBe(
      false,
    );
    expect(
      isCross(
        [
          line({x: 100, y: 200}, {x: 220, y: 200}),
          line({x: 100, y: 212}, {x: 220, y: 212}),
        ],
        UNIT,
      ),
    ).toBe(false);
    expect(isCross([line({x: 100, y: 200}, {x: 220, y: 236})], UNIT)).toBe(
      false,
    );
  });
});

describe('inkInBox and inked', () => {
  it('measures the ink inside a box', () => {
    const pass = [line({x: 100, y: 240}, {x: 200, y: 240})];
    const box = {minX: 140, maxX: 160, minY: 230, maxY: 250};
    // 20 units of the line cross the box.
    expect(inkInBox(pass, box, 2)).toBeCloseTo(20);
    // The same line sampled every 0.25 or as two end points measures the same, whatever
    // the step: a device that samples densely must not count more ink.
    const fine = [
      Array.from({length: 401}, (_, i) => ({x: 100 + i * 0.25, y: 240})),
    ];
    const coarse = [
      [
        {x: 100, y: 240},
        {x: 200, y: 240},
      ],
    ];
    expect(inkInBox(fine, box, 2)).toBeCloseTo(20);
    expect(inkInBox(fine, box, 8)).toBeCloseTo(20);
    expect(inkInBox(coarse, box, 2)).toBeCloseTo(20);
    expect(
      inkInBox(pass, {minX: 140, maxX: 160, minY: 250, maxY: 270}, 2),
    ).toBe(0);
  });

  it('drops taps and dots', () => {
    const dot = [
      {x: 10, y: 10},
      {x: 10.5, y: 10.5},
    ];
    const stroke = line({x: 0, y: 0}, {x: 30, y: 0});
    expect(inked([dot, stroke, [{x: 1, y: 1}]], UNIT)).toEqual([stroke]);
  });
});
