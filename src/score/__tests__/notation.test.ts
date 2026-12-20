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
  it('updates pitch as a spec object and noteType/dots on duration change while preserving voice', () => {
    const element = elementWith({step: 'C', alter: 0, octave: 4}, 'NOTE', {
      noteType: 'quarter',
      voice: 1,
    });
    const result = noteCorrection(element, {pitch: 'D#5', duration: 2});

    expect(result).toEqual({
      valuePayload: {
        noteType: 'half',
        dots: 0,
        voice: 1,
        pitch: {step: 'D', alter: 1, octave: 5},
      },
      duration: 2,
    });
    expect(typeof result.valuePayload?.pitch).toBe('object');
  });

  it('retains existing payload (updating noteType/dots on duration change) when draft pitch is unchanged or null', () => {
    const element = elementWith({step: 'C', alter: null, octave: 4}, 'NOTE', {
      noteType: 'half',
      voice: 2,
      tie: 'start',
    });

    const sameDuration = noteCorrection(element, {pitch: 'C4', duration: 1});
    expect(sameDuration.duration).toBe(1);
    expect(sameDuration.valuePayload).toEqual(element.valuePayload);

    const unchanged = noteCorrection(element, {pitch: 'C4', duration: 2});
    expect(unchanged.duration).toBe(2);
    expect(unchanged.valuePayload).toEqual({
      ...element.valuePayload,
      noteType: 'half',
      dots: 0,
    });
    expect(typeof unchanged.valuePayload?.pitch).not.toBe('string');

    const nullPitch = noteCorrection(element, {pitch: null, duration: 1.5});
    expect(nullPitch.duration).toBe(1.5);
    expect(nullPitch.valuePayload).toEqual({
      ...element.valuePayload,
      noteType: 'quarter',
      dots: 1,
    });
    expect(nullPitch.valuePayload?.pitch).not.toBeNull();
  });

  it('maps quarter/0 at duration 1 to quarter/1 at duration 1.5', () => {
    const element = elementWith({step: 'G', alter: 0, octave: 4}, 'NOTE', {
      noteType: 'quarter',
      dots: 0,
    });

    expect(noteCorrection(element, {pitch: null, duration: 1.5})).toEqual({
      valuePayload: {
        pitch: {step: 'G', alter: 0, octave: 4},
        noteType: 'quarter',
        dots: 1,
      },
      duration: 1.5,
    });
  });

  it('maps dotted half/1 at duration 3 to half/0 at duration 2', () => {
    const element = {
      ...elementWith({step: 'A', alter: -1, octave: 4}, 'NOTE', {
        noteType: 'half',
        dots: 1,
      }),
      duration: 3,
    };

    expect(noteCorrection(element, {pitch: null, duration: 2})).toEqual({
      valuePayload: {
        pitch: {step: 'A', alter: -1, octave: 4},
        noteType: 'half',
        dots: 0,
      },
      duration: 2,
    });
  });

  it('maps each of the six table beat lengths to noteType and dots when duration changes', () => {
    const cases: {duration: number; noteType: string; dots: number}[] = [
      {duration: 0.5, noteType: 'eighth', dots: 0},
      {duration: 1, noteType: 'quarter', dots: 0},
      {duration: 1.5, noteType: 'quarter', dots: 1},
      {duration: 2, noteType: 'half', dots: 0},
      {duration: 3, noteType: 'half', dots: 1},
      {duration: 4, noteType: 'whole', dots: 0},
    ];

    for (const {duration, noteType, dots} of cases) {
      const element = {
        ...elementWith({step: 'C', alter: 0, octave: 4}, 'NOTE', {
          noteType: 'sixteenth',
          dots: 2,
        }),
        duration: duration === 1 ? 2 : 1,
      };

      expect(noteCorrection(element, {pitch: null, duration})).toEqual({
        valuePayload: {
          pitch: {step: 'C', alter: 0, octave: 4},
          noteType,
          dots,
        },
        duration,
      });
    }
  });

  it('updates both pitch object and noteType/dots while preserving voice, staff, tie, chord, and grace', () => {
    const element = elementWith({step: 'C', alter: 0, octave: 4}, 'NOTE', {
      noteType: 'quarter',
      dots: 0,
      voice: 1,
      staff: 2,
      tie: 'stop',
      chord: true,
      grace: false,
    });

    expect(noteCorrection(element, {pitch: 'F#4', duration: 3})).toEqual({
      valuePayload: {
        pitch: {step: 'F', alter: 1, octave: 4},
        noteType: 'half',
        dots: 1,
        voice: 1,
        staff: 2,
        tie: 'stop',
        chord: true,
        grace: false,
      },
      duration: 3,
    });
  });

  it('preserves inconsistent noteType and dots when duration is unchanged', () => {
    const element = elementWith({step: 'E', alter: 0, octave: 4}, 'NOTE', {
      noteType: 'whole',
      dots: 2,
    });

    expect(noteCorrection(element, {pitch: null, duration: 1})).toEqual({
      valuePayload: {
        pitch: {step: 'E', alter: 0, octave: 4},
        noteType: 'whole',
        dots: 2,
      },
      duration: 1,
    });
  });

  it('preserves noteType and dots for out-of-table duration 0.25', () => {
    const element = elementWith({step: 'D', alter: 0, octave: 4}, 'NOTE', {
      noteType: 'quarter',
      dots: 0,
    });

    expect(noteCorrection(element, {pitch: null, duration: 0.25})).toEqual({
      valuePayload: {
        pitch: {step: 'D', alter: 0, octave: 4},
        noteType: 'quarter',
        dots: 0,
      },
      duration: 0.25,
    });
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
