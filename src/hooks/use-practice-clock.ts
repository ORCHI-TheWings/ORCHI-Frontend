import {useFocusEffect} from 'expo-router';
import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState} from 'react-native';

/**
 * Playback clock for the practice screen. Moves the current measure at the session BPM
 * (count-in, loop, jumps) and reports each finished measure, with when it ran, to the
 * analyzer. Stops when the
 * app goes to the background or the screen loses focus. The accompaniment reads timeline()
 * to schedule its notes on the same time base.
 */

export const BEATS_PER_MEASURE = 4; // TODO(needs confirmation: DEC-04): time signatures.
export const COUNT_IN_MEASURES = 2;
const SUBDIVISIONS = 8; // playhead steps per beat

export type ClockStatus =
  'ready' | 'countIn' | 'playing' | 'paused' | 'finished';

export type ClockState = {
  status: ClockStatus;
  index: number;
  /** 0–1 inside the current measure. */
  progress: number;
  /** 0-based beat inside the measure (or count-in). */
  beat: number;
  /** Count-in measures left (only while counting in). */
  countInMeasuresLeft: number;
  runNumber: number;
};

/** When a measure ran, on the performance.now() clock (the microphone frames use it too). */
export type MeasureSpan = {
  startMs: number;
  endMs: number;
  /** Paused partway: the notes did not sound at their expected times. */
  interrupted: boolean;
};

/**
 * Where the clock stands, for scheduling sound ahead of time. `epoch` changes whenever the
 * timing jumps (play, pause, jump, restart); sound planned under an older epoch is dropped.
 */
export type ClockTimeline = {
  status: ClockStatus;
  epoch: number;
  index: number;
  /** performance.now() at the start of the count-in (countIn) or of measure `index`. */
  anchorMs: number;
  measureMs: number;
  measureCount: number;
  loop: boolean;
};

type Callbacks = {
  onMeasureDone: (index: number, runNumber: number, span: MeasureSpan) => void;
  /** The count-in ended; the player was waiting during it (used for the room noise level). */
  onCountInDone?: (startMs: number, endMs: number) => void;
  onRunFinished: (runNumber: number, startedAt: Date, endedAt: Date) => void;
  onRunRestarted: (runNumber: number) => void;
};

export function usePracticeClock(options: {
  measureCount: number;
  bpm: number;
  loop: boolean;
  callbacks: Callbacks;
}) {
  const {measureCount, bpm, loop} = options;
  const callbacksRef = useRef(options.callbacks);
  useEffect(() => {
    callbacksRef.current = options.callbacks;
  });

  const engine = useRef({
    status: 'ready' as ClockStatus,
    index: 0,
    sub: 0,
    countInSub: COUNT_IN_MEASURES * BEATS_PER_MEASURE * SUBDIVISIONS,
    runNumber: 1,
    runStartedAt: new Date(),
    /** performance.now() at the start of the count-in or of the current measure. */
    anchorMs: 0,
    pausedAtMs: null as number | null,
    interrupted: false,
    epoch: 0,
  });
  const [state, setState] = useState<ClockState>(() => toState());

  function toState(): ClockState {
    const e = engine.current;
    const counting = e.status === 'countIn';
    const totalCountIn = COUNT_IN_MEASURES * BEATS_PER_MEASURE * SUBDIVISIONS;
    const countInElapsed = totalCountIn - e.countInSub;
    return {
      status: e.status,
      index: e.index,
      progress: counting ? 0 : e.sub / (BEATS_PER_MEASURE * SUBDIVISIONS),
      beat: counting
        ? Math.floor(countInElapsed / SUBDIVISIONS) % BEATS_PER_MEASURE
        : Math.floor(e.sub / SUBDIVISIONS),
      countInMeasuresLeft: counting
        ? Math.ceil(e.countInSub / (BEATS_PER_MEASURE * SUBDIVISIONS))
        : 0,
      runNumber: e.runNumber,
    };
  }

  const publish = useCallback(() => setState(toState()), []);

  const setStatus = useCallback(
    (status: ClockStatus) => {
      engine.current.status = status;
      engine.current.epoch += 1;
      publish();
    },
    [publish],
  );

  // The clock. Runs only while counting in or playing. Positions come from elapsed time, not
  // from counting ticks, so a late timer never makes the score drift from real time.
  useEffect(() => {
    if (state.status !== 'playing' && state.status !== 'countIn') return;
    const subMs = 60_000 / Math.max(1, bpm) / SUBDIVISIONS;
    const measureSubs = BEATS_PER_MEASURE * SUBDIVISIONS;
    const measureMs = subMs * measureSubs;
    const countInSubs = COUNT_IN_MEASURES * measureSubs;
    const id = setInterval(() => {
      const e = engine.current;
      const now = performance.now();
      if (e.status === 'countIn') {
        const elapsed = Math.floor((now - e.anchorMs) / subMs);
        e.countInSub = countInSubs - elapsed;
        if (e.countInSub > 0) {
          publish();
          return;
        }
        const countInEnd = e.anchorMs + countInSubs * subMs;
        callbacksRef.current.onCountInDone?.(e.anchorMs, countInEnd);
        e.countInSub = 0;
        e.status = 'playing';
        e.runStartedAt = new Date();
        e.anchorMs = countInEnd;
        e.sub = 0;
        e.interrupted = false;
      }
      if (e.status !== 'playing') return;
      let sub = Math.floor((now - e.anchorMs) / subMs);
      while (sub >= measureSubs && e.status === 'playing') {
        callbacksRef.current.onMeasureDone(e.index, e.runNumber, {
          startMs: e.anchorMs,
          endMs: e.anchorMs + measureMs,
          interrupted: e.interrupted,
        });
        e.anchorMs += measureMs;
        e.interrupted = false;
        sub -= measureSubs;
        e.index += 1;
        if (e.index >= measureCount) {
          const endedAt = new Date();
          callbacksRef.current.onRunFinished(
            e.runNumber,
            e.runStartedAt,
            endedAt,
          );
          if (loop) {
            e.runNumber += 1;
            e.index = 0;
            e.runStartedAt = endedAt;
          } else {
            e.index = measureCount - 1;
            sub = measureSubs;
            e.status = 'finished';
          }
        }
      }
      e.sub = sub;
      publish();
    }, subMs);
    return () => clearInterval(id);
  }, [state.status, bpm, loop, measureCount, publish]);

  const pause = useCallback(() => {
    const e = engine.current;
    if (e.status === 'playing' || e.status === 'countIn') {
      e.pausedAtMs = performance.now();
      if (e.status === 'playing') e.interrupted = true;
      setStatus('paused');
    }
  }, [setStatus]);

  // Stop when the app leaves the foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      if (next !== 'active') pause();
    });
    return () => subscription.remove();
  }, [pause]);

  // Stop when the screen loses focus.
  useFocusEffect(
    useCallback(() => {
      return () => pause();
    }, [pause]),
  );

  const play = useCallback(() => {
    const e = engine.current;
    const now = performance.now();
    if (e.status === 'ready') {
      e.countInSub = COUNT_IN_MEASURES * BEATS_PER_MEASURE * SUBDIVISIONS;
      e.anchorMs = now;
      setStatus('countIn');
    } else if (e.status === 'paused') {
      // Resume where it stopped: shift the anchor by the time spent paused.
      e.anchorMs += now - (e.pausedAtMs ?? now);
      e.pausedAtMs = null;
      setStatus(e.countInSub > 0 ? 'countIn' : 'playing');
    } else if (e.status === 'finished') {
      e.runNumber += 1;
      e.index = 0;
      e.sub = 0;
      e.countInSub = COUNT_IN_MEASURES * BEATS_PER_MEASURE * SUBDIVISIONS;
      e.anchorMs = now;
      callbacksRef.current.onRunRestarted(e.runNumber);
      setStatus('countIn');
    }
  }, [setStatus]);

  /** Back to the first measure; the unfinished run is dropped. */
  const restart = useCallback(() => {
    const e = engine.current;
    e.index = 0;
    e.sub = 0;
    e.countInSub = COUNT_IN_MEASURES * BEATS_PER_MEASURE * SUBDIVISIONS;
    e.anchorMs = performance.now();
    e.pausedAtMs = null;
    e.interrupted = false;
    if (e.status === 'finished') e.runNumber += 1;
    callbacksRef.current.onRunRestarted(e.runNumber);
    setStatus('countIn');
  }, [setStatus]);

  const jumpTo = useCallback(
    (index: number) => {
      const e = engine.current;
      const now = performance.now();
      e.index = Math.min(Math.max(0, index), Math.max(0, measureCount - 1));
      e.sub = 0;
      e.interrupted = false;
      e.anchorMs = now;
      if (e.status === 'paused') e.pausedAtMs = now;
      if (e.status === 'finished') {
        e.status = 'paused';
        e.pausedAtMs = now;
      }
      if (e.status === 'countIn') {
        // Skip the rest of the count-in and play from the chosen measure now.
        e.countInSub = 0;
        e.status = 'playing';
        e.runStartedAt = new Date();
      }
      e.epoch += 1;
      publish();
    },
    [measureCount, publish],
  );

  const timeline = useCallback(
    (): ClockTimeline => ({
      status: engine.current.status,
      epoch: engine.current.epoch,
      index: engine.current.index,
      anchorMs: engine.current.anchorMs,
      measureMs: (60_000 / Math.max(1, bpm)) * BEATS_PER_MEASURE,
      measureCount,
      loop,
    }),
    [bpm, measureCount, loop],
  );

  /**
   * The measure being played right now and how far into it, for judging the notes already
   * played when the practice ends midway. Null unless playing or paused in a measure.
   */
  const currentMeasure = useCallback((): {
    index: number;
    runNumber: number;
    span: MeasureSpan;
  } | null => {
    const e = engine.current;
    if (e.status !== 'playing' && e.status !== 'paused') return null;
    if (e.countInSub > 0) return null;
    const until =
      e.status === 'paused'
        ? (e.pausedAtMs ?? performance.now())
        : performance.now();
    if (until <= e.anchorMs) return null;
    return {
      index: e.index,
      runNumber: e.runNumber,
      // A pause right before ending is the stop itself, not a break inside the measure.
      span: {
        startMs: e.anchorMs,
        endMs: until,
        interrupted: e.status === 'playing' && e.interrupted,
      },
    };
  }, []);

  return {state, play, pause, restart, jumpTo, currentMeasure, timeline};
}
