import type {Schemas} from '@/api/client';
import type {MeasureView} from '@/components/score/staff-system';
import {systemGeometry} from '@/score/staff-geometry';
import {uncertainInPlayOrder, uncertainSpots} from '@/score/uncertain-notes';

const measure = (measureId: string) =>
  ({measureId, displayNumber: measureId}) as Schemas['Measure'];

const element = (
  elementId: string,
  options: {
    beat?: number;
    status?: Schemas['RecognitionStatus'];
    type?: Schemas['MusicElement']['elementType'];
  } = {},
) =>
  ({
    elementId,
    measureId: 'm',
    elementType: options.type ?? 'NOTE',
    recognitionStatus: options.status ?? 'UNCERTAIN',
    // E4 sits on the bottom staff line (step 0).
    valuePayload: {pitch: {step: 'E', octave: 4}},
    beatOffset: options.beat ?? 0,
    duration: 1,
  }) as unknown as Schemas['MusicElement'];

const view = (
  measureId: string,
  elements: Schemas['MusicElement'][],
): MeasureView => ({measure: measure(measureId), elements});

describe('uncertainInPlayOrder', () => {
  it('lists only uncertain notes, by page, system, measure and beat', () => {
    const pages = [
      [
        [
          view('1', [
            element('late', {beat: 2}),
            element('early', {beat: 0}),
            element('fine', {status: 'RECOGNIZED'}),
          ]),
          view('2', [element('second')]),
        ],
      ],
      [[view('3', [element('next-page')])]],
    ];
    expect(uncertainInPlayOrder(pages).map(e => e.elementId)).toEqual([
      'early',
      'late',
      'second',
      'next-page',
    ]);
  });
});

describe('uncertainSpots', () => {
  const options = {pageWidth: 600, padding: 30, gap: 7};

  it('places each "?" next to its note head, below the system top', () => {
    const system = [
      view('1', [element('a', {beat: 1})]),
      view('2', [element('b')]),
    ];
    const spots = uncertainSpots([system], {
      ...options,
      systemTops: {'1': 100},
    });
    const geometry = systemGeometry(540, 7, 2);
    expect(spots.map(s => s.element.elementId)).toEqual(['a', 'b']);
    expect(spots[0].x).toBeCloseTo(30 + geometry.noteX(0, 1) + 7);
    expect(spots[0].y).toBeCloseTo(100 + geometry.stepY(0) - 7 * 0.6);
    expect(spots[1].x).toBeCloseTo(30 + geometry.noteX(1, 0) + 7);
  });

  it('skips systems not laid out yet, rests and notes already checked', () => {
    const laidOut = [
      view('1', [
        element('rest', {type: 'REST'}),
        element('checked', {status: 'CORRECTED'}),
      ]),
    ];
    const notYet = [view('2', [element('waiting')])];
    expect(
      uncertainSpots([laidOut, notYet], {...options, systemTops: {'1': 0}}),
    ).toEqual([]);
  });
});
