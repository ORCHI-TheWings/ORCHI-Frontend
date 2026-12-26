import {ApiError} from '@/api/errors';
import {createScorePart} from '@/mocks/api';

describe('mock createScorePart', () => {
  it('rejects a second part with the same trimmed name (E-26)', async () => {
    const scoreId = 'mock-score-dup-test';
    const first = await createScorePart(scoreId, {partName: ' Flute 1 '});
    expect(first.partName).toBe('Flute 1');

    await expect(
      createScorePart(scoreId, {partName: 'Flute 1'}),
    ).rejects.toMatchObject({status: 409, code: 'PART_NAME_DUPLICATED'});
    await expect(
      createScorePart(scoreId, {partName: 'Flute 1'}),
    ).rejects.toBeInstanceOf(ApiError);
  });
});
