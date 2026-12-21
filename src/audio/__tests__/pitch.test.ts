import {centsBetween, detectPitch, pitchToFrequency} from '@/audio/pitch';

const RATE = 24_000;

function tone(hz: number, length = 2048, harmonics = [1, 0.5, 0.3]) {
  const buffer = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    let v = 0;
    harmonics.forEach((amp, h) => {
      v += amp * Math.sin((2 * Math.PI * hz * (h + 1) * i) / RATE);
    });
    buffer[i] = v * 0.2;
  }
  return buffer;
}

describe('pitchToFrequency', () => {
  it('reads note names with accidentals', () => {
    expect(pitchToFrequency('A4')).toBeCloseTo(440, 5);
    expect(pitchToFrequency('C4')).toBeCloseTo(261.63, 1);
    expect(pitchToFrequency('F#5')).toBeCloseTo(739.99, 1);
    expect(pitchToFrequency('Bb3')).toBeCloseTo(233.08, 1);
    expect(pitchToFrequency('H2')).toBeNull();
  });
});

describe('detectPitch', () => {
  it.each([
    ['C4', 261.63],
    ['A4', 440],
    ['D6', 1174.66],
    ['G2', 98],
  ])('finds %s within 10 cents, with overtones', (_, hz) => {
    const {f0, clarity} = detectPitch(tone(hz), RATE);
    expect(f0).not.toBeNull();
    expect(Math.abs(centsBetween(f0!, hz))).toBeLessThan(10);
    expect(clarity).toBeGreaterThan(0.85);
  });

  it.each([
    ['violin E7', 2637.02],
    ['flute C7', 2093],
    ['piccolo A7', 3520],
    ['piccolo C8', 4186.01],
  ])('finds the high %s within 15 cents', (_, hz) => {
    const {f0} = detectPitch(tone(hz, 2048, [1, 0.3]), RATE);
    expect(f0).not.toBeNull();
    expect(Math.abs(centsBetween(f0!, hz))).toBeLessThan(15);
  });

  it('reports no pitch for noise', () => {
    let seed = 7;
    const noise = new Float32Array(2048).map(() => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647 - 0.5) * 0.4;
    });
    const {f0, clarity} = detectPitch(noise, RATE);
    expect(f0 === null || clarity < 0.85).toBe(true);
  });
});
