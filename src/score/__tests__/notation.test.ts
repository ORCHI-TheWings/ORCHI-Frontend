import {
  noteCorrection,
  notePitch,
  parseSpecPitch,
  pitchFromName,
  pitchName,
  pitchToStaffStep,
  shiftPitch,
  type MusicElement,
  type SpecPitch,
} from '@/score/notation';

function elementWith(
  pitch: unknown,
  elementType: MusicElement['elementType'] = 'NOTE',
  extraPayload: Record<string, unknown> = {},
): MusicElement {
  const valuePayload: Record<string, unknown> = {...extraPayload};
  if (pitch !== undefined) valuePayload.pitch = pitch;
  return {
    elementId: 'e1',
    measureId: 'm1',
    stableKey: 's1',
    elementType,
    beatOffset: 0,
    duration: 1,
    valuePayload,
    sourcePosition: {},
    recognitionStatus: 'RECOGNIZED',
  };
}

describe('parseSpecPitch', () => {
  it('accepts valid normalized values and defaults missing or null alter to 0', () => {
    expect(parseSpecPitch({step: 'A', alter: 0, octave: 4})).toEqual({
      step: 'A',
      alter: 0,
      octave: 4,
    });
    expect(parseSpecPitch({step: 'D', octave: 5})).toEqual({
      step: 'D',
      alter: 0,
      octave: 5,
    });
    expect(parseSpecPitch({step: 'D', alter: null, octave: 5})).toEqual({
      step: 'D',
      alter: 0,
      octave: 5,
    });
    expect(parseSpecPitch({step: 'C', alter: -2, octave: 0})).toEqual({
      step: 'C',
      alter: -2,
      octave: 0,
    });
    expect(parseSpecPitch({step: 'B', alter: 2, octave: 9})).toEqual({
      step: 'B',
      alter: 2,
      octave: 9,
    });
  });

  it('rejects strings, primitives, null, and out-of-range fields', () => {
    expect(parseSpecPitch('C4')).toBeNull();
    expect(parseSpecPitch(null)).toBeNull();
    expect(parseSpecPitch(undefined)).toBeNull();
    expect(parseSpecPitch(440)).toBeNull();
    expect(parseSpecPitch(['C', 0, 4])).toBeNull();
    expect(parseSpecPitch({step: 'H', alter: 0, octave: 4})).toBeNull();
    expect(parseSpecPitch({step: 'c', alter: 0, octave: 4})).toBeNull();
    expect(parseSpecPitch({step: 'C', alter: 3, octave: 4})).toBeNull();
    expect(parseSpecPitch({step: 'C', alter: -3, octave: 4})).toBeNull();
    expect(parseSpecPitch({step: 'C', alter: 0.5, octave: 4})).toBeNull();
    expect(parseSpecPitch({step: 'C', alter: 0, octave: 10})).toBeNull();
    expect(parseSpecPitch({step: 'C', alter: 0, octave: -1})).toBeNull();
    expect(parseSpecPitch({step: 'C', alter: 0, octave: '4'})).toBeNull();
  });
});

describe('pitchName and pitchFromName', () => {
  it('formats double accidentals and roundtrips every alter', () => {
    expect(pitchName({step: 'B', alter: -2, octave: 3})).toBe('Bbb3');
    expect(pitchName({step: 'F', alter: 2, octave: 5})).toBe('F##5');

    for (const alter of [-2, -1, 0, 1, 2] as const) {
      const spec: SpecPitch = {step: 'E', alter, octave: 4};
      expect(pitchFromName(pitchName(spec))).toEqual(spec);
    }
  });

  it('returns null for invalid pitch names', () => {
    expect(pitchFromName('H4')).toBeNull();
    expect(pitchFromName('c4')).toBeNull();
    expect(pitchFromName('C###4')).toBeNull();
    expect(pitchFromName('Cbbb4')).toBeNull();
    expect(pitchFromName('C10')).toBeNull();
    expect(pitchFromName('C-1')).toBeNull();
    expect(pitchFromName('')).toBeNull();
  });
});

describe('notePitch', () => {
  it('reads natural, altered, missing/null alter, and boundary octaves', () => {
    expect(notePitch(elementWith({step: 'C', alter: 0, octave: 4}))).toBe('C4');
    expect(notePitch(elementWith({step: 'C', alter: -2, octave: 4}))).toBe(
      'Cbb4',
    );
    expect(notePitch(elementWith({step: 'C', alter: -1, octave: 4}))).toBe(
      'Cb4',
    );
    expect(notePitch(elementWith({step: 'C', alter: 1, octave: 4}))).toBe(
      'C#4',
    );
    expect(notePitch(elementWith({step: 'C', alter: 2, octave: 4}))).toBe(
      'C##4',
    );
    expect(notePitch(elementWith({step: 'C', octave: 4}))).toBe('C4');
    expect(notePitch(elementWith({step: 'C', alter: null, octave: 4}))).toBe(
      'C4',
    );
    expect(notePitch(elementWith({step: 'C', alter: 0, octave: 0}))).toBe('C0');
    expect(notePitch(elementWith({step: 'B', alter: 0, octave: 9}))).toBe('B9');
  });

  it('reads pitch regardless of elementType including CUE', () => {
    expect(
      notePitch(elementWith({step: 'G', alter: -1, octave: 5}, 'CUE')),
    ).toBe('Gb5');
    expect(
      notePitch(elementWith({step: 'A', alter: 0, octave: 4}, 'SYMBOL')),
    ).toBe('A4');
  });

  it('rejects string, null, missing, and invalid spec pitches', () => {
    expect(notePitch(elementWith('C4'))).toBeNull();
    expect(notePitch(elementWith(null))).toBeNull();
    expect(notePitch(elementWith(undefined))).toBeNull();
    expect(notePitch(elementWith({step: 'H', alter: 0, octave: 4}))).toBeNull();
    expect(notePitch(elementWith({step: 'c', alter: 0, octave: 4}))).toBeNull();
    expect(notePitch(elementWith({step: 'C', alter: 3, octave: 4}))).toBeNull();
    expect(
      notePitch(elementWith({step: 'C', alter: 0.5, octave: 4})),
    ).toBeNull();
    expect(
      notePitch(elementWith({step: 'C', alter: 0, octave: 10})),
    ).toBeNull();
    expect(
      notePitch(elementWith({step: 'C', alter: 0, octave: -1})),
    ).toBeNull();
    expect(
      notePitch(elementWith({step: 'C', alter: 0, octave: '4'})),
    ).toBeNull();
  });
});

describe('pitchToStaffStep', () => {
  it('computes diatonic steps including double accidentals', () => {
    expect(pitchToStaffStep('E4')).toBe(0);
    expect(pitchToStaffStep('F5')).toBe(8);
    expect(pitchToStaffStep('Fbb5')).toBe(pitchToStaffStep('F5'));
    expect(pitchToStaffStep('F##5')).toBe(8);
    expect(pitchToStaffStep('H4')).toBeNull();
  });
});

describe('shiftPitch', () => {
  it('supports double accidentals and normalizes to sharps', () => {
    expect(shiftPitch('Cbb4', 0)).toBe('A#3');
    expect(shiftPitch('F##5', 0)).toBe('G5');
    expect(shiftPitch('C4', 1)).toBe('C#4');
    expect(shiftPitch('B4', 1)).toBe('C5');
    expect(shiftPitch('C0', -1)).toBeNull();
    expect(shiftPitch('B9', 1)).toBeNull();
    expect(shiftPitch('H4', 1)).toBeNull();
  });
});

describe('noteCorrection', () => {
  it('updates pitch as a spec object while preserving noteType, voice, and duration', () => {
    const element = elementWith({step: 'C', alter: 0, octave: 4}, 'NOTE', {
      noteType: 'quarter',
      voice: 1,
    });
    const result = noteCorrection(element, {pitch: 'D#5', duration: 2});

    expect(result).toEqual({
      valuePayload: {
        noteType: 'quarter',
        voice: 1,
        pitch: {step: 'D', alter: 1, octave: 5},
      },
      duration: 2,
    });
    expect(typeof result.valuePayload?.pitch).toBe('object');
  });

  it('retains entire existing payload when draft pitch is unchanged or null', () => {
    const element = elementWith({step: 'C', alter: null, octave: 4}, 'NOTE', {
      noteType: 'half',
      voice: 2,
      tie: 'start',
    });

    const unchanged = noteCorrection(element, {pitch: 'C4', duration: 2});
    expect(unchanged.duration).toBe(2);
    expect(unchanged.valuePayload).toEqual(element.valuePayload);
    expect(typeof unchanged.valuePayload?.pitch).not.toBe('string');

    const nullPitch = noteCorrection(element, {pitch: null, duration: 1.5});
    expect(nullPitch.duration).toBe(1.5);
    expect(nullPitch.valuePayload).toEqual(element.valuePayload);
    expect(nullPitch.valuePayload?.pitch).not.toBeNull();
  });

  it('handles CUE and malformed payload edge cases', () => {
    const cue = elementWith({step: 'E', alter: -1, octave: 4}, 'CUE', {
      cueInstrument: 'Horn',
    });
    expect(noteCorrection(cue, {pitch: null, duration: 1})).toEqual({
      valuePayload: cue.valuePayload,
      duration: 1,
    });

    const malformed = elementWith('C4', 'NOTE', {voice: 1});
    expect(noteCorrection(malformed, {pitch: 'E4', duration: 1})).toEqual({
      valuePayload: {
        voice: 1,
        pitch: {step: 'E', alter: 0, octave: 4},
      },
      duration: 1,
    });
    expect(noteCorrection(malformed, {pitch: null, duration: 1})).toEqual({
      valuePayload: malformed.valuePayload,
      duration: 1,
    });
  });
});
