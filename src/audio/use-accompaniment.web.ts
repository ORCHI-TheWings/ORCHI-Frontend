import {useFocusEffect} from 'expo-router';
import {useCallback, useEffect, useRef} from 'react';
import {AppState} from 'react-native';

import {planAhead, type AccompanimentTrack} from '@/audio/accompaniment';
import type {Accompaniment} from '@/audio/use-accompaniment';
import {BEATS_PER_MEASURE} from '@/hooks/use-practice-clock';
import type {ClockTimeline} from '@/hooks/use-practice-clock';

/** How far ahead sounds are handed to the audio engine, and how often it is topped up. */
const LOOKAHEAD_MS = 400;
const TICK_MS = 50;
const PART_VOLUME = 0.12;
const CLICK_VOLUME = 0.25;

type Engine = {
  context: AudioContext;
  master: GainNode;
  /** Oscillators not yet finished, so a pause or jump can silence them. */
  live: Set<OscillatorNode>;
  scheduled: Set<string>;
  epoch: number;
};

/**
 * Accompaniment and count-in clicks (web, Web Audio). Follows the practice clock through
 * `timeline`, scheduling a little ahead so notes land on time. Silences itself on pause,
 * when the screen loses focus, when the app goes to the background, and on unmount.
 */
export function useAccompaniment(options: {
  timeline: () => ClockTimeline;
  tracks: AccompanimentTrack[];
  /** Tracks that sound; the others are muted (ACC-002). Muting never moves the time. */
  enabledIds: ReadonlySet<string>;
}): Accompaniment {
  const engine = useRef<Engine | null>(null);
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  const silence = useCallback(() => {
    const e = engine.current;
    if (!e) return;
    const now = e.context.currentTime;
    for (const osc of e.live) {
      try {
        osc.stop(now);
      } catch {
        // Already stopped.
      }
    }
    e.live.clear();
    e.scheduled.clear();
  }, []);

  /** Call from a tap: browsers allow sound only after a user gesture. */
  const start = useCallback(() => {
    if (engine.current || typeof AudioContext === 'undefined') return;
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = 1;
    master.connect(context.destination);
    void context.resume().catch(() => {});
    engine.current = {
      context,
      master,
      live: new Set(),
      scheduled: new Set(),
      epoch: -1,
    };
  }, []);

  const close = useCallback(() => {
    silence();
    const e = engine.current;
    engine.current = null;
    if (e) void e.context.close().catch(() => {});
  }, [silence]);

  // A muted or unmuted part takes effect right away: drop what was planned and plan again.
  const enabledKey = [...options.enabledIds].sort().join(',');
  useEffect(() => {
    silence();
  }, [enabledKey, silence]);

  useEffect(() => {
    const id = setInterval(() => {
      const e = engine.current;
      if (!e) return;
      const {timeline, tracks, enabledIds} = latest.current;
      const t = timeline();
      if (t.status !== 'countIn' && t.status !== 'playing') {
        if (e.live.size > 0 || e.scheduled.size > 0) silence();
        return;
      }
      if (t.epoch !== e.epoch) {
        silence();
        e.epoch = t.epoch;
      }
      const nowMs = performance.now();
      // performance.now() → AudioContext time, measured now.
      const toContext = (ms: number) =>
        e.context.currentTime + (ms - nowMs) / 1000;
      const beatMs = t.measureMs / BEATS_PER_MEASURE;

      for (const sound of planAhead(t, nowMs, nowMs + LOOKAHEAD_MS)) {
        if (e.scheduled.has(sound.key)) continue;
        e.scheduled.add(sound.key);
        if (sound.kind === 'click') {
          tone(e, {
            at: toContext(sound.atMs),
            length: 0.04,
            frequency: sound.accent ? 1500 : 1000,
            volume: CLICK_VOLUME,
            wave: 'square',
          });
          continue;
        }
        for (const track of tracks) {
          if (!enabledIds.has(track.id)) continue;
          for (const note of track.notes[sound.index] ?? []) {
            const startMs = sound.atMs + note.beatOffset * beatMs;
            const endMs = startMs + note.duration * beatMs;
            if (endMs <= nowMs) continue;
            const from = Math.max(startMs, nowMs);
            tone(e, {
              at: toContext(from),
              length: (endMs - from) / 1000,
              frequency: note.frequency,
              volume: PART_VOLUME,
              wave: 'triangle',
            });
          }
        }
      }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [silence]);

  // Quiet in the background and when the screen loses focus; closed on unmount.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      if (next !== 'active') silence();
    });
    return () => subscription.remove();
  }, [silence]);
  useFocusEffect(useCallback(() => () => silence(), [silence]));
  useEffect(() => () => close(), [close]);

  return {start, supported: typeof AudioContext !== 'undefined'};
}

function tone(
  e: Engine,
  sound: {
    at: number;
    length: number;
    frequency: number;
    volume: number;
    wave: OscillatorType;
  },
) {
  const {context} = e;
  const at = Math.max(sound.at, context.currentTime);
  const attack = 0.01;
  const release = Math.min(0.08, sound.length / 2);
  const end = at + Math.max(sound.length, attack + release);
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = sound.wave;
  osc.frequency.value = sound.frequency;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(sound.volume, at + attack);
  gain.gain.setValueAtTime(sound.volume, end - release);
  gain.gain.linearRampToValueAtTime(0, end);
  osc.connect(gain);
  gain.connect(e.master);
  osc.start(at);
  osc.stop(end + 0.01);
  e.live.add(osc);
  osc.onended = () => {
    e.live.delete(osc);
    gain.disconnect();
  };
}
