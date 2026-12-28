import type {Schemas} from '@/api/client';
import {
  measureBoxes,
  measureRanges,
  otherPartsPages,
  sheetIndexOf,
  sheetsOfPart,
  staffGapOf,
} from '@/score/sheets';

const file = (
  fileOrder: number,
  fileType: Schemas['FileType'] = 'IMAGE',
): Schemas['ScoreFile'] => ({
  fileId: `f${fileOrder}`,
  versionId: 'v1',
  fileUri: `u${fileOrder}`,
  fileType,
  fileOrder,
  downloadUrl: `https://example.invalid/${fileOrder}`,
  downloadUrlExpiresAt: '2026-12-31T00:00:00Z',
});

const measure = (
  n: number,
  at: Schemas['Measure']['sourcePosition'],
): Schemas['Measure'] => ({
  measureId: `m${n}`,
  versionId: 'v1',
  scorePartId: 'p1',
  stableKey: `k${n}`,
  displayNumber: String(n),
  playOrder: n,
  isExcluded: false,
  sourcePosition: at,
});

const box = (x: number, height = 40) => ({x, y: 100, width: 80, height});

describe('sheetsOfPart', () => {
  it('keeps only the pages holding the part, in file order', () => {
    const files = [file(2), file(0), file(1)];
    const measures = [
      measure(1, {fileOrder: 2, page: 0, bbox: box(0)}),
      measure(2, {fileOrder: 0, page: 0, bbox: null}),
    ];
    // Page 1 holds another part only.
    const others = new Set(['1:0']);
    expect(sheetsOfPart(files, measures, others).map(s => s.key)).toEqual([
      '0:0',
      '2:0',
    ]);
  });

  it('shows every photo when no measure has a place', () => {
    const measures = [measure(1, null)];
    expect(sheetsOfPart([file(1), file(0)], measures)).toHaveLength(2);
  });

  it('hides only the pages of other parts, and shows photos nobody is placed on', () => {
    const files = [file(0), file(1), file(2)];
    const mine = [measure(1, {fileOrder: 0, page: 0, bbox: box(0)})];
    const others = otherPartsPages({me: ['0:0'], cello: ['1:0']}, 'me');
    expect(sheetsOfPart(files, mine, others).map(s => s.key)).toEqual([
      '0:0',
      '2:0',
    ]);
  });

  it('leaves PDFs out until their page size is known', () => {
    expect(sheetsOfPart([file(0, 'PDF')], [])).toEqual([]);
  });
});

describe('measure boxes', () => {
  const measures = [
    measure(1, {fileOrder: 0, page: 0, bbox: box(0, 40)}),
    measure(2, {fileOrder: 0, page: 0, bbox: box(80, 44)}),
    measure(3, {fileOrder: 0, page: 0, bbox: null}),
    measure(4, {fileOrder: 1, page: 0, bbox: box(0, 36)}),
  ];
  const boxes = measureBoxes(measures);

  it('skips measures without a box', () => {
    expect(boxes.map(b => b.measure.displayNumber)).toEqual(['1', '2', '4']);
  });

  it('takes the staff gap from the measures on the page', () => {
    expect(staffGapOf(boxes, '0:0')).toBe(11);
    expect(staffGapOf(boxes, '9:0')).toBeNull();
  });

  it('gives each page its measure range', () => {
    expect(measureRanges(boxes)).toEqual({'0:0': '1–2', '1:0': '4'});
  });

  it('finds the page a measure is on', () => {
    const sheets = sheetsOfPart([file(0), file(1)], measures);
    expect(sheetIndexOf(sheets, measures[3])).toBe(1);
    expect(sheetIndexOf(sheets, measure(5, null))).toBe(-1);
  });
});
