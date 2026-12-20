import type {AccompanimentTrack} from '@/audio/accompaniment';
import type {ClockTimeline} from '@/hooks/use-practice-clock';

export type Accompaniment = {
  /** Unlocks sound. Call from a tap. */
  start: () => void;
  /** False where this build cannot play the accompaniment. */
  supported: boolean;
};

/**
 * Accompaniment on iOS/Android.
 * TODO(needs confirmation: plan.md bundle 0, ACC-001): native playback needs an audio library
 * that can schedule tones (and a development build). Until it is added the native app plays
 * no accompaniment; the web build (use-accompaniment.web.ts) plays it.
 */
export function useAccompaniment(_options: {
  timeline: () => ClockTimeline;
  tracks: AccompanimentTrack[];
  enabledIds: ReadonlySet<string>;
}): Accompaniment {
  return NONE;
}

const NONE: Accompaniment = {start: () => {}, supported: false};
