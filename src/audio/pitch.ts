/**
 * Pitch detection for the on-device analyzer (api-spec revision 13: the app judges, the server
 * stores). YIN (de Cheveigné & Kawahara, 2002) on one mono window. Pure functions, no audio
 * API, so it runs the same on every platform and in tests.
 */

export type PitchEstimate = {
  /** Fundamental frequency in Hz, or null when the window has no clear pitch. */
  f0: number | null;
  /** 0–1. 1 − the YIN dip at the chosen lag; above ~0.85 is a clean tone. */
  clarity: number;
};

export type PitchOptions = {
  minHz?: number;
  maxHz?: number;
  /** YIN absolute threshold on the normalized difference. */
  threshold?: number;
};

// Cello C2 (65 Hz) up to the piccolo's C8 (4186 Hz). At the 24 kHz analysis rate the top note is
// under 6 samples per period, so the parabolic interpolation below carries the accuracy.
const DEFAULT_MIN_HZ = 60;
const DEFAULT_MAX_HZ = 4300;
const DEFAULT_THRESHOLD = 0.15;
/** A dip above this is noise rather than a tone. */
const UNVOICED_DIP = 0.4;

export function detectPitch(
  buffer: Float32Array,
  sampleRate: number,
  options: PitchOptions = {},
): PitchEstimate {
  const minHz = options.minHz ?? DEFAULT_MIN_HZ;
  const maxHz = options.maxHz ?? DEFAULT_MAX_HZ;
  const threshold = options.threshold ?? DEFAULT_THRESHOLD;
  const width = Math.floor(buffer.length / 2);
  const tauMin = Math.max(2, Math.floor(sampleRate / maxHz));
  const tauMax = Math.min(width - 1, Math.ceil(sampleRate / minHz));
  if (tauMax <= tauMin + 2) return {f0: null, clarity: 0};

  // Difference function, then cumulative mean normalized difference.
  const cmnd = new Float32Array(tauMax + 1);
  cmnd[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    let sum = 0;
    for (let j = 0; j < width; j++) {
      const delta = buffer[j] - buffer[j + tau];
      sum += delta * delta;
    }
    runningSum += sum;
    cmnd[tau] = runningSum > 0 ? (sum * tau) / runningSum : 1;
  }

  // First dip under the threshold, walked down to its local minimum.
  let tau = -1;
  for (let t = tauMin; t <= tauMax; t++) {
    if (cmnd[t] < threshold) {
      while (t + 1 <= tauMax && cmnd[t + 1] < cmnd[t]) t++;
      tau = t;
      break;
    }
  }
  // No dip under the threshold: take the global minimum if it is still tone-like.
  if (tau < 0) {
    let best = tauMin;
    for (let t = tauMin + 1; t <= tauMax; t++) {
      if (cmnd[t] < cmnd[best]) best = t;
    }
    if (cmnd[best] > UNVOICED_DIP) {
      return {f0: null, clarity: Math.max(0, 1 - cmnd[best])};
    }
    tau = best;
  }

  // Parabolic interpolation around the dip for sub-sample lag.
  let refined = tau;
  if (tau > 1 && tau < tauMax) {
    const a = cmnd[tau - 1];
    const b = cmnd[tau];
    const c = cmnd[tau + 1];
    const denominator = a + c - 2 * b;
    if (denominator !== 0) refined = tau + (a - c) / (2 * denominator);
  }
  return {f0: sampleRate / refined, clarity: Math.max(0, 1 - cmnd[tau])};
}

/** Root mean square level of a window (0–1 for normalized audio). */
export function rms(buffer: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) sum += buffer[i] * buffer[i];
  return Math.sqrt(sum / Math.max(1, buffer.length));
}

const STEP: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/**
 * "C5", "F#4", "Bb3", "C##4" → Hz, at A4 = 440.
 * TODO(needs confirmation: api-spec §5.12 valuePayload.pitch): whether the pitch is written or
 * concert pitch for transposing instruments (clarinet, horn, trumpet). Read as concert pitch.
 */
export function pitchToFrequency(pitch: string): number | null {
  const match = /^([A-G])(#{1,2}|b{1,2}|x)?(-?\d)$/.exec(pitch.trim());
  if (!match) return null;
  const [, letter, accidental = '', octave] = match;
  const shift =
    accidental === 'x'
      ? 2
      : accidental.startsWith('#')
        ? accidental.length
        : -accidental.length;
  const midi = 12 * (Number(octave) + 1) + STEP[letter] + shift;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Signed distance from `reference` to `frequency` in cents. */
export function centsBetween(frequency: number, reference: number): number {
  return 1200 * Math.log2(frequency / reference);
}
