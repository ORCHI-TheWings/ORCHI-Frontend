import type {Schemas} from '@/api/client';
import {hasBothNoteKinds, passesNoteFilter} from '@/score/annotations';

const note = (
  visibility: Schemas['AnnotationVisibility'],
): Schemas['Annotation'] => ({
  annotationId: visibility,
  versionId: 'v',
  authorId: 'u',
  measureId: 'm',
  sourcePosition: {},
  annotationType: 'MEMO',
  contentPayload: {text: '메모'},
  visibility,
  detached: false,
});

describe('note filter', () => {
  it('keeps private notes for 내 필기만 and shared ones for 공유 필기만', () => {
    expect(passesNoteFilter(note('PRIVATE'), 'MINE')).toBe(true);
    expect(passesNoteFilter(note('SHARED'), 'MINE')).toBe(false);
    expect(passesNoteFilter(note('SHARED'), 'SHARED')).toBe(true);
    expect(passesNoteFilter(note('PRIVATE'), 'ALL')).toBe(true);
    expect(passesNoteFilter(note('SHARED'), 'NONE')).toBe(false);
    expect(passesNoteFilter(note('PRIVATE'), 'NONE')).toBe(false);
  });

  it('is shown only when both kinds are there', () => {
    expect(hasBothNoteKinds([])).toBe(false);
    expect(hasBothNoteKinds([note('SHARED')])).toBe(false);
    expect(hasBothNoteKinds([note('SHARED'), note('PRIVATE')])).toBe(true);
  });
});
