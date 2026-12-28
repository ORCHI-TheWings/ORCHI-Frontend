import {parseRangeSnapshot, rangeDisplayNumbers} from '@/data/snapshots';

const base = {mode: 'MEASURES', startMeasureId: 'm1', endMeasureId: 'm9'};

describe('parseRangeSnapshot', () => {
  it('reads the saved display numbers', () => {
    expect(
      parseRangeSnapshot({
        ...base,
        startDisplayNumber: '9',
        endDisplayNumber: '48',
      }),
    ).toMatchObject({startDisplayNumber: '9', endDisplayNumber: '48'});
  });

  it('leaves them out for older sessions', () => {
    const range = parseRangeSnapshot({...base, startDisplayNumber: 9});
    expect(range?.startDisplayNumber).toBeUndefined();
    expect(range?.endDisplayNumber).toBeUndefined();
  });
});

describe('rangeDisplayNumbers', () => {
  const measures = [
    {measureId: 'm1', displayNumber: '1'},
    {measureId: 'm9', displayNumber: '9a'},
  ];

  it("prefers the server's numbers to the saved ones", async () => {
    const lookup = jest.fn(() => Promise.resolve(measures));
    const range = parseRangeSnapshot({
      ...base,
      startDisplayNumber: '9',
      endDisplayNumber: '48',
    })!;
    await expect(
      rangeDisplayNumbers(range, lookup, {start: '10', end: '20'}),
    ).resolves.toEqual({start: '10', end: '20'});
    expect(lookup).not.toHaveBeenCalled();
  });

  it('uses the saved numbers without looking them up', async () => {
    const lookup = jest.fn(() => Promise.resolve(measures));
    const range = parseRangeSnapshot({
      ...base,
      startDisplayNumber: '9',
      endDisplayNumber: '48',
    })!;
    await expect(rangeDisplayNumbers(range, lookup)).resolves.toEqual({
      start: '9',
      end: '48',
    });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('looks them up for older sessions', async () => {
    const range = parseRangeSnapshot(base)!;
    await expect(
      rangeDisplayNumbers(range, () => Promise.resolve(measures)),
    ).resolves.toEqual({start: '1', end: '9a'});
  });

  it('is null when a measure is not found', async () => {
    const range = parseRangeSnapshot({...base, endMeasureId: 'gone'})!;
    await expect(
      rangeDisplayNumbers(range, () => Promise.resolve(measures)),
    ).resolves.toBeNull();
  });
});
