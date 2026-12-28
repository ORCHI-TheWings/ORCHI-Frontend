import {ApiError} from '@/api/errors';
import {createFirstVersion, createScorePart} from '@/mocks/api';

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

describe('mock createFirstVersion', () => {
  it('rejects a second first version while a draft is open (V2)', async () => {
    const scoreId = 'mock-score-draft-test';
    const first = await createFirstVersion(scoreId);
    expect(first.versionStatus).toBe('DRAFT');
    await expect(createFirstVersion(scoreId)).rejects.toMatchObject({
      status: 409,
      code: 'DRAFT_ALREADY_OPEN',
    });
  });
});
