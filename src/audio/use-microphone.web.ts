import {useFocusEffect} from 'expo-router';
import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState} from 'react-native';

import type {PitchFrame} from '@/audio/frames';
import {createFramer, HOP} from '@/audio/framer';
import type {Microphone, MicStatus} from '@/audio/use-microphone';

/** Frames kept for judging (a measure at slow tempo plus slack). */
const KEEP_MS = 20_000;
/**
 * Delay from the sound reaching the microphone to the frame's timestamp being taken, removed
 * from every frame.
 * TODO(needs confirmation: flow-10-microphone AUDIO-005): measure and calibrate per device.
 * A fixed estimate is used until calibration exists.
 */
const INPUT_LATENCY_MS = 30;

type Engine = {
  context: AudioContext;
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  processor: ScriptProcessorNode;
  sink: GainNode;
};

/**
 * Microphone for the on-device analyzer (web). Opens the input on start() — call it from a
 * tap so the browser allows audio — and turns every hop into a pitch frame. Closes when the
 * screen loses focus, the app goes to the background, or the component unmounts.
 */
export function useMicrophone(): Microphone {
  // 'idle' until start(): the page is also rendered on the server, where there is no
  // navigator, and that first state must not stick after hydration.
  const [status, setStatus] = useState<MicStatus>('idle');
  const engine = useRef<Engine | null>(null);
  const frames = useRef<PitchFrame[]>([]);
  const starting = useRef<Promise<boolean> | null>(null);
  /** Bumped by stop(): a start() still waiting for the permission prompt sees it and backs out. */
  const generation = useRef(0);

  const stop = useCallback(() => {
    generation.current += 1;
    const e = engine.current;
    engine.current = null;
    if (!e) return;
    e.processor.onaudioprocess = null;
    e.processor.disconnect();
    e.source.disconnect();
    e.sink.disconnect();
    e.stream.getTracks().forEach(track => track.stop());
    void e.context.close().catch(() => {});
    frames.current = [];
    setStatus(current =>
      current === 'listening' || current === 'requesting' ? 'idle' : current,
    );
  }, []);

  const start = useCallback((): Promise<boolean> => {
    if (engine.current) return Promise.resolve(true);
    if (starting.current) return starting.current;
    if (!inputAvailable()) {
      setStatus('unsupported');
      return Promise.resolve(false);
    }
    // Created inside the tap: Safari only lets audio start from a user gesture.
    const context = new AudioContext();
    setStatus('requesting');
    const startedIn = generation.current;
    const attempt = (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            // Raw input: processing made for calls bends pitch and cuts note attacks.
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
        // The screen was left (or stop() called) while the permission prompt was open: release
        // the microphone the browser just granted instead of listening with no one there.
        if (generation.current !== startedIn) {
          stream.getTracks().forEach(track => track.stop());
          void context.close().catch(() => {});
          return false;
        }
        // Not awaited: without an output device resume() can stay pending, and the input
        // works regardless once the graph is connected.
        void context.resume().catch(() => {});
        const source = context.createMediaStreamSource(stream);
        const processor = context.createScriptProcessor(
          decimation(context.sampleRate) * HOP,
          1,
          1,
        );
        // A silent sink keeps the processor running without playing the input back.
        const sink = context.createGain();
        sink.gain.value = 0;
        source.connect(processor);
        processor.connect(sink);
        sink.connect(context.destination);

        const factor = decimation(context.sampleRate);
        const rate = context.sampleRate / factor;
        const framer = createFramer(rate);
        const hop = new Float32Array(HOP);
        const hopMs = (HOP / rate) * 1000;
        processor.onaudioprocess = event => {
          const input = event.inputBuffer.getChannelData(0);
          // Average `factor` input samples into one analysis sample.
          for (let i = 0; i < HOP; i++) {
            let sum = 0;
            for (let k = 0; k < factor; k++) sum += input[i * factor + k];
            hop[i] = sum / factor;
          }
          // The hop just ended; its middle is half a hop ago.
          const t = performance.now() - INPUT_LATENCY_MS - hopMs / 2;
          const list = frames.current;
          list.push(framer(hop, t));
          if (list.length > 0 && t - list[0].t > KEEP_MS) {
            const cut = list.findIndex(f => t - f.t <= KEEP_MS);
            list.splice(0, Math.max(0, cut));
          }
        };
        engine.current = {context, stream, source, processor, sink};
        setStatus('listening');
        return true;
      } catch (error) {
        void context.close().catch(() => {});
        const name = error instanceof DOMException ? error.name : '';
        setStatus(
          name === 'NotAllowedError' || name === 'SecurityError'
            ? 'denied'
            : name === 'NotFoundError'
              ? 'unsupported'
              : 'error',
        );
        return false;
      } finally {
        starting.current = null;
      }
    })();
    starting.current = attempt;
    return attempt;
  }, []);

  const framesBetween = useCallback(
    (fromMs: number, toMs: number) =>
      frames.current.filter(f => f.t >= fromMs && f.t <= toMs),
    [],
  );

  // Close on unmount and when the app leaves the foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      if (next !== 'active') stop();
    });
    return () => {
      subscription.remove();
      stop();
    };
  }, [stop]);

  // Close when the screen loses focus.
  useFocusEffect(useCallback(() => () => stop(), [stop]));

  return {status, start, stop, framesBetween};
}

/** Microphone input exists only in secure pages (https or localhost) of modern browsers. */
function inputAvailable(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  );
}

/** 44.1/48 kHz input is averaged down 2:1; pitch detection does not need the top octave. */
function decimation(sampleRate: number): number {
  return sampleRate >= 32_000 ? 2 : 1;
}
