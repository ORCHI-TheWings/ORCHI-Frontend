import type {PitchFrame} from '@/audio/frames';

export type MicStatus =
  'idle' | 'requesting' | 'listening' | 'denied' | 'unsupported' | 'error';

export type Microphone = {
  status: MicStatus;
  /** Opens the input. Call from a tap. Resolves false when the input could not open. */
  start: () => Promise<boolean>;
  stop: () => void;
  /** Analysis frames whose time falls in [fromMs, toMs] (performance.now() clock). */
  framesBetween: (fromMs: number, toMs: number) => PitchFrame[];
};

const NO_FRAMES: PitchFrame[] = [];

const UNSUPPORTED: Microphone = {
  status: 'unsupported',
  start: () => Promise.resolve(false),
  stop: () => {},
  framesBetween: () => NO_FRAMES,
};

/**
 * Microphone on iOS/Android.
 * TODO(needs confirmation: plan.md bundle 0, flow-10-microphone AUDIO-001): native input needs
 * an audio library that streams PCM (and a development build). Until it is added the native
 * app reports the microphone as unsupported and practice runs without judgment. The web
 * build (use-microphone.web.ts) has the working input.
 */
export function useMicrophone(): Microphone {
  return UNSUPPORTED;
}
