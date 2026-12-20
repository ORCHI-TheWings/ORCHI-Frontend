import type {PitchFrame} from '@/audio/frames';
import {detectPitch, rms} from '@/audio/pitch';

/** Samples per frame step at the analysis rate (≈21 ms at 24 kHz). */
export const HOP = 512;
/** Analysis window (≈85 ms at 24 kHz), long enough for 60 Hz. */
export const WINDOW = 2048;

/**
 * Turns consecutive hops of mono audio into pitch frames over a sliding window. The level is
 * taken from the newest hop only, so note starts show up without the window's smearing.
 */
export function createFramer(sampleRate: number) {
  const window = new Float32Array(WINDOW);
  return (hop: Float32Array, t: number): PitchFrame => {
    window.copyWithin(0, HOP);
    window.set(hop.subarray(0, HOP), WINDOW - HOP);
    const {f0, clarity} = detectPitch(window, sampleRate);
    return {t, f0, clarity, rms: rms(window.subarray(WINDOW - HOP))};
  };
}
