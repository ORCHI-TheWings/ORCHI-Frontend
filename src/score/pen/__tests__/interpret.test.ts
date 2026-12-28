import type {Measure, MusicElement} from '@/score/notation';
import {
  cross,
  drawHairpin,
  scribble,
  seeded,
  writeLevel,
} from '@/score/pen/__fixtures__/synthetic-ink';
import {
  interpretInk,
  type PenMeasure,
  type PenSymbol,
  type PenSystem,
} from '@/score/pen/interpret';
import type {Ink} from '@/score/pen/recognizer';
import {systemGeometry} from '@/score/staff-geometry';

const GAP = 7;
const SYSTEM_WIDTH = 640;
const LEFT = 30;

function measure(n: number, isExcluded = false): Measure {
  return {
    measureId: `m${n}`,
    versionId: 'v1',
    scorePartId: 'part1',
    stableKey: `k${n}`,
    displayNumber: String(n),
    playOrder: n,
    isExcluded,
    sourcePosition: null,
  };
}

function element(
  measureId: string,
  beatOffset: number,
  rest: Partial<MusicElement> = {},
): MusicElement {
  return {
    elementId: `${measureId}-${rest.elementType ?? 'NOTE'}-${beatOffset}`,
    measureId,
    stableKey: `${measureId}-${beatOffset}`,
    elementType: 'NOTE',
    beatOffset,
    duration: 1,
    valuePayload: {pitch: {step: 'A', alter: 0, octave: 4}},
    sourcePosition: {},
    recognitionStatus: 'RECOGNIZED',
    ...rest,
  };
}

/** A measure with a quarter note on every beat. */
function quarters(
  n: number,
  symbols: PenSymbol[] = [],
  isExcluded = false,
): PenMeasure {
  const m = measure(n, isExcluded);
  return {
    measure: m,
    elements: [0, 1, 2, 3].map(beat => element(m.measureId, beat)),
    symbols,
  };
}

/** A system of two measures whose top-left corner is at (LEFT, top) on the page. */
function system(top: number, measures: PenMeasure[]): PenSystem {
  return {
    left: LEFT,
    top,
    geometry: systemGeometry(SYSTEM_WIDTH, GAP, measures.length),
    measures,
  };
}

const first = system(40, [quarters(17), quarters(18)]);
const second = system(40 + first.geometry.height + 20, [
  quarters(19),
  quarters(20),
]);
const systems = [first, second];

/** Page x of the note at a beat, and page y of the row where symbols are written. */
const noteX = (s: PenSystem, index: number, beat: number) =>
  s.left + s.geometry.noteX(index, beat);
const symbolY = (s: PenSystem) => s.top + s.geometry.symbolY;
const staffMiddle = (s: PenSystem) =>
  s.top + (s.geometry.staffTop + s.geometry.staffBottom) / 2;

function userSymbol(
  measureId: string,
  symbol: string,
  beatOffset: number,
  duration: number,
  recognitionStatus: MusicElement['recognitionStatus'] = 'USER_ADDED',
): PenSymbol {
  return {
    symbol: symbol as PenSymbol['symbol'],
    beatOffset,
    duration,
    element: element(measureId, beatOffset, {
      elementType: 'SYMBOL',
      duration,
      valuePayload: {symbol},
      recognitionStatus,
    }),
  };
}

describe('interpretInk', () => {
  it('puts a written level on the nearest note of the measure under it', () => {
    const ink = writeLevel(
      'mf',
      seeded(1),
      {x: noteX(first, 1, 2) + 6, y: symbolY(first)},
      20,
    );
    expect(interpretInk(ink, systems, GAP)).toEqual({
      kind: 'symbol',
      measure: first.measures[1].measure,
      symbol: 'mf',
      beatOffset: 2,
      duration: 0,
    });
  });

  it('uses the system the ink was written on', () => {
    const ink = writeLevel(
      'pp',
      seeded(2),
      {x: noteX(second, 0, 0), y: symbolY(second)},
      20,
    );
    expect(interpretInk(ink, systems, GAP)).toMatchObject({
      kind: 'symbol',
      measure: {measureId: 'm19'},
      symbol: 'pp',
      beatOffset: 0,
    });
  });

  it('uses the four beats when the measure has no notes', () => {
    const empty = system(40, [
      {measure: measure(30), elements: [], symbols: []},
      quarters(31),
    ]);
    const ink = writeLevel(
      'f',
      seeded(3),
      {x: noteX(empty, 0, 3), y: symbolY(empty)},
      20,
    );
    expect(interpretInk(ink, [empty], GAP)).toMatchObject({
      kind: 'symbol',
      measure: {measureId: 'm30'},
      beatOffset: 3,
    });
  });

  it.each([1, 2] as const)(
    'ends a hairpin on the notes it was drawn over, not the next one (%d stroke)',
    strokeCount => {
      // Over the 2nd and 3rd notes, overshooting each end by a third of the note spacing.
      const spacing = noteX(first, 0, 2) - noteX(first, 0, 1);
      const ink = drawHairpin(
        'crescendo',
        noteX(first, 0, 1) - spacing / 3,
        noteX(first, 0, 2) + spacing / 3,
        symbolY(first),
        strokeCount,
      );
      expect(interpretInk(ink, systems, GAP)).toEqual({
        kind: 'symbol',
        measure: first.measures[0].measure,
        symbol: 'crescendo',
        beatOffset: 1,
        duration: 1,
      });
    },
  );

  it('keeps a hairpin over a bar line or under one note as handwriting', () => {
    const across = drawHairpin(
      'decrescendo',
      noteX(first, 0, 2),
      noteX(first, 1, 1),
      symbolY(first),
      1,
    );
    expect(interpretInk(across, systems, GAP)).toEqual({
      kind: 'ink',
      reason: 'acrossMeasures',
    });
    const short = drawHairpin(
      'crescendo',
      noteX(first, 0, 1) - 12,
      noteX(first, 0, 1) + 12,
      symbolY(first),
      1,
    );
    expect(interpretInk(short, systems, GAP)).toEqual({
      kind: 'ink',
      reason: 'tooShort',
    });
  });

  it('reads an X across a measure as excluding it', () => {
    const {measureWidth} = first.geometry;
    const middle = first.left + first.geometry.xOf(1) + measureWidth / 2;
    const ink = cross(middle, staffMiddle(first), measureWidth * 0.8, GAP * 5);
    expect(interpretInk(ink, systems, GAP)).toEqual({
      kind: 'exclude',
      measure: first.measures[1].measure,
    });
  });

  it('does not exclude for a small X, and reads an X on an excluded measure as bringing it back', () => {
    const small = cross(noteX(first, 0, 1), staffMiddle(first), 16, 16);
    expect(interpretInk(small, systems, GAP)).toEqual({
      kind: 'ink',
      reason: 'unread',
    });
    const excluded = system(40, [quarters(40, [], true), quarters(41)]);
    const {measureWidth} = excluded.geometry;
    const ink = cross(
      excluded.left + excluded.geometry.xOf(0) + measureWidth / 2,
      staffMiddle(excluded),
      measureWidth * 0.8,
      GAP * 5,
    );
    expect(interpretInk(ink, [excluded], GAP)).toEqual({
      kind: 'include',
      measure: excluded.measures[0].measure,
    });
  });

  describe('scribbling over symbols', () => {
    const added = userSymbol('m50', 'pp', 1, 0);
    const hairpin = userSymbol('m50', 'crescendo', 2, 1);
    const recognized = userSymbol('m51', 'f', 0, 0, 'RECOGNIZED');
    const withSymbols = system(40, [
      quarters(50, [added, hairpin]),
      quarters(51, [recognized]),
    ]);
    const y = symbolY(withSymbols);
    const over = (ink: Ink) => interpretInk(ink, [withSymbols], GAP);

    it('removes a level the user added', () => {
      expect(
        over(scribble(noteX(withSymbols, 0, 1), y, GAP * 3, GAP * 2)),
      ).toEqual({kind: 'erase', elements: [added.element]});
    });

    it('takes only the level when a hairpin starts at the same note', () => {
      const level = userSymbol('m60', 'mf', 1, 0);
      const fromSameNote = userSymbol('m60', 'crescendo', 1, 2);
      const sameNote = system(40, [
        quarters(60, [level, fromSameNote]),
        quarters(61),
      ]);
      expect(
        interpretInk(
          scribble(noteX(sameNote, 0, 1), symbolY(sameNote), GAP * 4, GAP * 2),
          [sameNote],
          GAP,
        ),
      ).toEqual({kind: 'erase', elements: [level.element]});
    });

    it('removes a hairpin the user added', () => {
      const from = noteX(withSymbols, 0, 2);
      const to = noteX(withSymbols, 0, 3);
      expect(over(scribble((from + to) / 2, y, to - from, GAP * 1.6))).toEqual({
        kind: 'erase',
        elements: [hairpin.element],
      });
    });

    it('leaves a symbol recognized from the original score', () => {
      expect(
        over(scribble(noteX(withSymbols, 1, 0), y, GAP * 3, GAP * 2)),
      ).toEqual({kind: 'ink', reason: 'unread'});
    });

    it('does not remove a hairpin for one line drawn along it', () => {
      const from = noteX(withSymbols, 0, 2);
      const to = noteX(withSymbols, 0, 3);
      const underline: Ink = [
        [
          {x: from, y},
          {x: (from + to) / 2, y},
          {x: to, y},
        ],
      ];
      expect(over(underline)).toEqual({kind: 'ink', reason: 'unread'});
    });

    it('does not remove a level for an underline, however densely it is sampled', () => {
      const x = noteX(withSymbols, 0, 1);
      const underline: Ink = [
        Array.from({length: 17}, (_, i) => ({x: x - 8 + i, y: y + GAP * 1.1})),
      ];
      expect(over(underline)).toEqual({kind: 'ink', reason: 'unread'});
    });

    it('removes the level when it is struck out with slashes, instead of adding one', () => {
      const x = noteX(withSymbols, 0, 1);
      const slashes: Ink = [-5, 0, 5].map(dx => [
        {x: x + dx + 2, y: y - GAP},
        {x: x + dx - 2, y: y + GAP},
      ]);
      expect(over(slashes)).toEqual({kind: 'erase', elements: [added.element]});
    });

    it('removes the level when another one is written over it', () => {
      const ink = writeLevel(
        'f',
        seeded(7),
        {x: noteX(withSymbols, 0, 1), y},
        GAP * 2.6,
      );
      expect(over(ink)).toEqual({kind: 'erase', elements: [added.element]});
    });

    it.each([1, 2] as const)(
      'adds a hairpin drawn from the note that carries a level (%d stroke)',
      strokeCount => {
        // "pp" sits on the 2nd note; the hairpin starts a little before it.
        const level = userSymbol('m70', 'pp', 1, 0);
        const withLevel = system(40, [quarters(70, [level]), quarters(71)]);
        const spacing = noteX(withLevel, 0, 2) - noteX(withLevel, 0, 1);
        const ink = drawHairpin(
          'crescendo',
          noteX(withLevel, 0, 1) - spacing / 4,
          noteX(withLevel, 0, 3),
          symbolY(withLevel),
          strokeCount,
        );
        expect(interpretInk(ink, [withLevel], GAP)).toMatchObject({
          kind: 'symbol',
          symbol: 'crescendo',
          beatOffset: 1,
          duration: 2,
        });
      },
    );
  });

  describe('ink that is not where dynamics are written', () => {
    const plus = (x: number, yy: number): Ink => [
      [
        {x: x - 6, y: yy},
        {x: x + 6, y: yy},
      ],
      [
        {x, y: yy - 8},
        {x, y: yy + 8},
      ],
    ];
    const caesura = (x: number, yy: number): Ink => [
      [
        {x: x - 2, y: yy - 7},
        {x: x - 6, y: yy + 7},
      ],
      [
        {x: x + 4, y: yy - 7},
        {x, y: yy + 7},
      ],
    ];
    const unread = {kind: 'ink', reason: 'unread'};

    it.each([
      [
        'a level on the staff',
        () =>
          writeLevel(
            'mf',
            seeded(8),
            {x: noteX(first, 0, 1), y: staffMiddle(first)},
            20,
          ),
      ],
      [
        'a level above the staff',
        () =>
          writeLevel(
            'p',
            seeded(9),
            {x: noteX(first, 0, 1), y: first.top + 6},
            20,
          ),
      ],
      [
        'a level far below every system',
        () =>
          writeLevel(
            'mp',
            seeded(10),
            {x: noteX(second, 1, 2), y: second.top + 600},
            20,
          ),
      ],
      [
        'a level in the left margin, over the clef',
        () =>
          writeLevel(
            'f',
            seeded(11),
            {x: first.left + 8, y: symbolY(first)},
            20,
          ),
      ],
      [
        'a hairpin on the staff',
        () =>
          drawHairpin(
            'crescendo',
            noteX(first, 0, 1),
            noteX(first, 0, 3),
            staffMiddle(first),
            1,
          ),
      ],
      [
        'a plus sign on the staff',
        () => plus(noteX(first, 0, 2), staffMiddle(first)),
      ],
      [
        'a caesura on the top line',
        () => caesura(noteX(first, 0, 2), first.top + first.geometry.staffTop),
      ],
      [
        'writing four times the size of a dynamic',
        () =>
          writeLevel(
            'ff',
            seeded(12),
            {x: noteX(first, 0, 2), y: symbolY(first)},
            GAP * 8,
          ),
      ],
    ])('keeps %s as handwriting', (_name, draw) => {
      expect(interpretInk(draw(), systems, GAP)).toEqual(unread);
    });

    it('does not exclude for an X over a bar line, over the clef or a flat one', () => {
      const {measureWidth} = first.geometry;
      const barLine = first.left + first.geometry.xOf(1);
      expect(
        interpretInk(
          cross(barLine, staffMiddle(first), measureWidth * 0.8, GAP * 5),
          systems,
          GAP,
        ),
      ).toEqual(unread);
      expect(
        interpretInk(
          cross(
            first.left + 10,
            staffMiddle(first),
            measureWidth * 0.8,
            GAP * 5,
          ),
          systems,
          GAP,
        ),
      ).toEqual(unread);
      const middle = first.left + first.geometry.xOf(1) + measureWidth / 2;
      expect(
        interpretInk(
          cross(middle, staffMiddle(first), measureWidth * 0.8, GAP * 1.5),
          systems,
          GAP,
        ),
      ).toEqual(unread);
    });
  });

  it('keeps ink that reads as nothing, and no ink at all, as handwriting', () => {
    expect(
      interpretInk(scribble(300, symbolY(first), 90, 18), systems, GAP),
    ).toEqual({kind: 'ink', reason: 'unread'});
    expect(interpretInk([], systems, GAP)).toEqual({
      kind: 'ink',
      reason: 'unread',
    });
    expect(interpretInk(writeLevel('p', seeded(4)), [], GAP)).toEqual({
      kind: 'ink',
      reason: 'unread',
    });
  });
});
