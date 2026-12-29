import type {Schemas} from '@/api/client';
import {judgedNotes} from '@/score/judged-notes';

type Element = Schemas['MusicElement'];

const element = (
  elementId: string,
  beatOffset: number,
  sourcePosition: Element['sourcePosition'] = {},
  extra: Partial<Element> = {},
): Element => ({
  elementId,
  measureId: 'm1',
  stableKey: elementId,
  elementType: 'NOTE',
  beatOffset,
  duration: 1,
  valuePayload: {},
  sourcePosition,
  recognitionStatus: 'RECOGNIZED',
  ...extra,
});

const sheet = {fileOrder: 0, page: 0};
const pitch = {kind: 'pitch', direction: 'HIGH'} as const;
const at = (fileOrder: number) => ({
  fileOrder,
  page: 0,
  bbox: {x: 10, y: 20, width: 4, height: 6},
});

describe('judgedNotes', () => {
  it('places a note that has a position, scaled to the screen', () => {
    const {notes, unplaced} = judgedNotes(
      [element('a', 0, at(0))],
      {a: pitch},
      sheet,
      2,
    );
    expect(notes).toEqual([{elementId: 'a', x: 24, y: 46, mark: pitch}]);
    expect(unplaced).toEqual({});
  });

  it('leaves out a note that is on another sheet', () => {
    const result = judgedNotes([element('a', 0, at(1))], {a: pitch}, sheet, 1);
    expect(result).toEqual({notes: [], unplaced: {}});
  });

  it('returns notes without a position by measure, in playing order', () => {
    const elements = [
      element('late', 3),
      element('rest', 0, {}, {elementType: 'REST'}),
      element('first', 1),
      // A chord: two notes on one beat count as one.
      element('chordLow', 2),
      element('chordHigh', 2),
      element('other', 0, {}, {measureId: 'm2'}),
    ];
    const {notes, unplaced} = judgedNotes(
      elements,
      {late: pitch, chordHigh: pitch, other: pitch},
      sheet,
      1,
    );
    expect(notes).toEqual([]);
    expect(unplaced).toEqual({
      m1: [
        {elementId: 'chordHigh', order: 2, mark: pitch},
        {elementId: 'late', order: 3, mark: pitch},
      ],
      m2: [{elementId: 'other', order: 1, mark: pitch}],
    });
  });
});
