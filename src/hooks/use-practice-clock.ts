import {useFocusEffect} from 'expo-router';
import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState} from 'react-native';

/**
 * Playback clock for the practice screen. Moves the current measure at the session BPM
 * (count-in, loop, jumps) and reports each finished measure to the analyzer. Stops when the
 * app goes to the background or the screen loses focus.
 *
 * TODO(needs confirmation: plan.md bundle 0): drive accompaniment playback from this clock
 * once the audio library is chosen.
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

type Callbacks = {
  onMeasureDone: (index: number, runNumber: number) => void;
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
      publish();
    },
    [publish],
  );

  // The clock. Runs only while counting in or playing.
  useEffect(() => {
    if (state.status !== 'playing' && state.status !== 'countIn') return;
    const intervalMs = 60_000 / Math.max(1, bpm) / SUBDIVISIONS;
    const id = setInterval(() => {
      const e = engine.current;
      if (e.status === 'countIn') {
        e.countInSub -= 1;
        if (e.countInSub <= 0) {
          e.status = 'playing';
          e.runStartedAt = new Date();
        }
        publish();
        return;
      }
      if (e.status !== 'playing') return;
      e.sub += 1;
      if (e.sub >= BEATS_PER_MEASURE * SUBDIVISIONS) {
        callbacksRef.current.onMeasureDone(e.index, e.runNumber);
        e.sub = 0;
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
            e.sub = BEATS_PER_MEASURE * SUBDIVISIONS;
            e.status = 'finished';
          }
        }
      }
      publish();
    }, intervalMs);
    return () => clearInterval(id);
  }, [state.status, bpm, loop, measureCount, publish]);

  const pause = useCallback(() => {
    const status = engine.current.status;
    if (status === 'playing' || status === 'countIn') setStatus('paused');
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
    if (e.status === 'ready') {
      e.countInSub = COUNT_IN_MEASURES * BEATS_PER_MEASURE * SUBDIVISIONS;
      setStatus('countIn');
    } else if (e.status === 'paused') {
      setStatus(e.countInSub > 0 ? 'countIn' : 'playing');
    } else if (e.status === 'finished') {
      e.runNumber += 1;
      e.index = 0;
      e.sub = 0;
      e.countInSub = COUNT_IN_MEASURES * BEATS_PER_MEASURE * SUBDIVISIONS;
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
    if (e.status === 'finished') e.runNumber += 1;
    callbacksRef.current.onRunRestarted(e.runNumber);
    setStatus('countIn');
  }, [setStatus]);

  const jumpTo = useCallback(
    (index: number) => {
      const e = engine.current;
      e.index = Math.min(Math.max(0, index), Math.max(0, measureCount - 1));
      e.sub = 0;
      if (e.status === 'finished') e.status = 'paused';
      if (e.status === 'countIn') e.countInSub = 0;
      publish();
    },
    [measureCount, publish],
  );

  return {state, play, pause, restart, jumpTo};
}
