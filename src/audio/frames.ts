/**
 * Analysis frames from the microphone and note-start (onset) detection over them.
 * Times are milliseconds on the same clock as `performance.now()`, the clock the practice
 * screen uses for measure timing.
 */

export type PitchFrame = {
  /** Time of the frame in ms (performance.now() clock, input latency removed). */
  t: number;
  f0: number | null;
  clarity: number;
  rms: number;
};

/** Frames with at least this clarity count as a pitched tone. */
export const VOICED_CLARITY = 0.85;
/**
 * Lowest level treated as sound. Raised with the room's noise floor (see soundThreshold).
 * TODO(needs confirmation: flow-10-microphone AUDIO-003·004): per-device and per-instrument
 * calibration. A fixed floor is used until calibration exists.
 */
const MIN_SOUND_RMS = 0.006;
/** Two onsets closer than this are one note start. */
const ONSET_MERGE_MS = 70;
/** Re-articulation: level jumps by this factor over the recent dip. */
const ATTACK_RATIO = 1.8;
/** Legato note change: pitch moves by more than this. */
const PITCH_CHANGE_CENTS = 70;

export function isVoiced(frame: PitchFrame): boolean {
  return frame.f0 !== null && frame.clarity >= VOICED_CLARITY;
}

/** Quiet level of the room: a low percentile of frames taken while the player waits. */
export function noiseFloorOf(frames: PitchFrame[]): number {
  if (frames.length === 0) return 0;
  const sorted = frames.map(f => f.rms).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * 0.2)];
}

/** Level that counts as sound: above a fixed floor and well above the room's noise. */
export function soundThreshold(noiseFloor: number): number {
  return Math.max(MIN_SOUND_RMS, noiseFloor * 3);
}

function cents(a: number, b: number): number {
  return Math.abs(1200 * Math.log2(a / b));
}

/**
 * Note starts in a run of frames (sorted by time): sound after silence, a re-attack
 * (tonguing or bowing: the level dips and rises again), or a legato pitch change.
 */
export function detectOnsets(
  frames: PitchFrame[],
  threshold: number,
): number[] {
  const found: number[] = [];
  const sounding = (i: number) => frames[i].rms >= threshold;

  for (let i = 1; i < frames.length; i++) {
    const frame = frames[i];
    if (!sounding(i)) continue;

    // Sound after silence.
    if (!sounding(i - 1)) {
      found.push(frame.t);
      continue;
    }
    // Re-attack: the level rises sharply from a dip in the last few frames.
    // The dip must be a real fall in level, so one slow attack does not count twice.
    let dipAt = Math.max(1, i - 4);
    for (let k = dipAt + 1; k < i; k++) {
      if (frames[k].rms < frames[dipAt].rms) dipAt = k;
    }
    const dip = frames[dipAt].rms;
    const fell = frames[dipAt - 1].rms > dip * 1.2;
    if (
      fell &&
      frame.rms >= dip * ATTACK_RATIO &&
      frames[i - 1].rms < frame.rms
    ) {
      found.push(frame.t);
      continue;
    }
    // Legato: a steady new pitch after a steady different one.
    const next = frames[i + 1];
    const before = frames.slice(Math.max(0, i - 3), i).filter(isVoiced);
    if (
      isVoiced(frame) &&
      next &&
      isVoiced(next) &&
      before.length >= 2 &&
      cents(frame.f0!, next.f0!) < PITCH_CHANGE_CENTS / 2
    ) {
      const previous = median(before.map(f => f.f0!));
      if (cents(frame.f0!, previous) > PITCH_CHANGE_CENTS) found.push(frame.t);
    }
  }

  // Merge starts that belong to one note.
  const merged: number[] = [];
  for (const t of found) {
    if (merged.length === 0 || t - merged[merged.length - 1] > ONSET_MERGE_MS) {
      merged.push(t);
    }
  }
  return merged;
}

export function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
