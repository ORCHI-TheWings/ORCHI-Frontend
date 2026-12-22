import type {PitchFrame} from '@/audio/frames';
import {createFramer, HOP} from '@/audio/framer';
import {pitchToFrequency} from '@/audio/pitch';
import {
  DYNAMIC_CHANGE_DB,
  judgeMeasureFromFrames,
  levelChangeDb,
} from '@/score/live-analyzer';
import type {Measure, MusicElement} from '@/score/notation';

/*
 * End to end without a microphone: synthesize a performance as audio, frame it the way the
 * web microphone does, and judge one measure against the written notes.
 */
const RATE = 24_000;
const BPM = 120;
const BEAT_MS = 60_000 / BPM;
/** The measure starts one second into the recording (a quiet lead-in). */
const MEASURE_START_MS = 1000;

const measure = {measureId: 'm1', playOrder: 1} as Measure;

function specPitch(pitch: string): {
  step: string;
  alter: number;
  octave: number;
} {
  const step = pitch[0];
  const octave = Number(pitch.slice(-1));
  const accidental = pitch.slice(1, -1);
  const alter =
    accidental === '#'
      ? 1
      : accidental === '##'
        ? 2
        : accidental === 'b'
          ? -1
          : accidental === 'bb'
            ? -2
            : 0;
  return {step, alter, octave};
}

function note(id: string, beat: number, pitch: string): MusicElement {
  return {
    elementId: id,
    elementType: 'NOTE',
    beatOffset: beat,
    duration: 1,
    valuePayload: {pitch: specPitch(pitch)},
  } as unknown as MusicElement;
}

const writtenFixtures = [
  {id: 'n1', beat: 0, pitch: 'C5'},
  {id: 'n2', beat: 1, pitch: 'D5'},
  {id: 'n3', beat: 2, pitch: 'E5'},
  {id: 'n4', beat: 3, pitch: 'G5'},
] as const;

const written = writtenFixtures.map(f => note(f.id, f.beat, f.pitch));

type Played = {
  pitch: string;
  atMs: number;
  lengthMs: number;
  cents?: number;
  /** Amplitude, 0.3 by default. */
  amp?: number;
};

/** Quarter notes as written, each released a little early (tonguing). */
function asWritten(): Played[] {
  return writtenFixtures.map(f => ({
    pitch: f.pitch,
    atMs: MEASURE_START_MS + f.beat * BEAT_MS,
    lengthMs: BEAT_MS * 0.85,
  }));
}

function framesOf(played: Played[]): PitchFrame[] {
  const totalMs = MEASURE_START_MS + 4 * BEAT_MS + 600;
  const samples = new Float32Array(Math.ceil((totalMs / 1000) * RATE));
  let seed = 3;
  for (let i = 0; i < samples.length; i++) {
    seed = (seed * 16807) % 2147483647;
    samples[i] = (seed / 2147483647 - 0.5) * 0.002; // room noise
  }
  for (const p of played) {
    const hz = pitchToFrequency(p.pitch)! * Math.pow(2, (p.cents ?? 0) / 1200);
    const from = Math.floor((p.atMs / 1000) * RATE);
    const to = Math.floor(((p.atMs + p.lengthMs) / 1000) * RATE);
    for (let i = from; i < to && i < samples.length; i++) {
      const k = i - from;
      const envelope = Math.min(1, k / (0.01 * RATE), (to - i) / (0.01 * RATE));
      const phase = (2 * Math.PI * hz * k) / RATE;
      samples[i] +=
        envelope *
        (p.amp ?? 0.3) *
        (Math.sin(phase) + 0.4 * Math.sin(2 * phase));
    }
  }
  const framer = createFramer(RATE);
  const frames: PitchFrame[] = [];
  const hopMs = (HOP / RATE) * 1000;
  for (let start = 0; start + HOP <= samples.length; start += HOP) {
    frames.push(
      framer(
        samples.subarray(start, start + HOP),
        (start / RATE) * 1000 + hopMs / 2,
      ),
    );
  }
  return frames;
}

function judge(played: Played[], previousWasRest = false) {
  const frames = framesOf(played);
  return judgeMeasureFromFrames({
    measure,
    elements: written,
    frames,
    timing: {startMs: MEASURE_START_MS, beatMs: BEAT_MS},
    previousWasRest,
    noiseFloor: 0.0006,
  });
}

const statusOf = (
  results: ReturnType<typeof judge>,
  elementId: string,
  metric: string,
) => results.find(r => r.elementId === elementId && r.metricType === metric);

describe('judgeMeasureFromFrames', () => {
  it('passes a performance played as written', () => {
    const results = judge(asWritten());
    expect(results).toHaveLength(8);
    expect(results.every(r => r.judgmentStatus === 'WITHIN')).toBe(true);
  });

  it('marks a note played a semitone sharp as high', () => {
    const played = asWritten();
    played[1] = {...played[1], cents: 100};
    const result = statusOf(judge(played), 'n2', 'PITCH');
    expect(result?.judgmentStatus).toBe('OUT_OF_RANGE');
    expect(result?.observationPayload).toMatchObject({direction: 'HIGH'});
  });

  it('accepts a slightly out-of-tune note', () => {
    const played = asWritten();
    played[2] = {...played[2], cents: -25};
    expect(statusOf(judge(played), 'n3', 'PITCH')?.judgmentStatus).toBe(
      'WITHIN',
    );
  });

  it('defers a note heard an octave away instead of passing it', () => {
    const played = asWritten();
    played[1] = {...played[1], pitch: 'D4'};
    const result = statusOf(judge(played), 'n2', 'PITCH');
    expect(result?.judgmentStatus).toBe('DEFERRED');
    expect(result?.observationPayload).toMatchObject({
      reason: 'OCTAVE_UNCERTAIN',
      octaveShift: -1,
    });
  });

  it('marks a late start', () => {
    const played = asWritten();
    played[2] = {...played[2], atMs: played[2].atMs + 200, lengthMs: 220};
    const result = statusOf(judge(played), 'n3', 'RHYTHM');
    expect(result?.judgmentStatus).toBe('OUT_OF_RANGE');
    expect(result?.observationPayload).toMatchObject({direction: 'LATE'});
  });

  it('marks an early entry after a rest', () => {
    const played = asWritten();
    played[0] = {...played[0], atMs: played[0].atMs - 200, lengthMs: 600};
    const result = statusOf(judge(played, true), 'n1', 'ENTRY');
    expect(result?.judgmentStatus).toBe('OUT_OF_RANGE');
    expect(result?.observationPayload).toMatchObject({direction: 'EARLY'});
  });

  it('marks a note that was not played as missed', () => {
    const played = asWritten().filter((_, i) => i !== 3);
    expect(statusOf(judge(played), 'n4', 'PITCH')?.judgmentStatus).toBe(
      'MISSED',
    );
  });
});

describe('exit (EVAL-002)', () => {
  const held = {...note('h1', 0, 'A4'), duration: 2} as MusicElement;
  const rest = {
    elementId: 'r1',
    elementType: 'REST',
    beatOffset: 2,
    duration: 2,
    valuePayload: {},
  } as unknown as MusicElement;

  const judgeHeld = (lengthMs: number) =>
    judgeMeasureFromFrames({
      measure,
      elements: [held, rest],
      frames: framesOf([{pitch: 'A4', atMs: MEASURE_START_MS, lengthMs}]),
      timing: {startMs: MEASURE_START_MS, beatMs: BEAT_MS},
      previousWasRest: false,
      noiseFloor: 0.0006,
    }).find(r => r.metricType === 'EXIT');

  it('passes a note released on time before a rest', () => {
    expect(judgeHeld(BEAT_MS * 2 - 40)?.judgmentStatus).toBe('WITHIN');
  });

  it('marks a note held into the rest as long', () => {
    const result = judgeHeld(BEAT_MS * 2.6);
    expect(result?.judgmentStatus).toBe('OUT_OF_RANGE');
    expect(result?.observationPayload).toMatchObject({direction: 'LONG'});
  });

  it('marks a note cut short as short', () => {
    const result = judgeHeld(BEAT_MS * 1.2);
    expect(result?.observationPayload).toMatchObject({direction: 'SHORT'});
  });
});

describe('dynamics (EVAL-005)', () => {
  const forte = {
    elementId: 's1',
    elementType: 'SYMBOL',
    beatOffset: 2,
    duration: 0,
    valuePayload: {symbol: 'f'},
  } as unknown as MusicElement;

  const judgeForte = (afterAmp: number, dynamicBefore: 'p' | 'f' | null) =>
    judgeMeasureFromFrames({
      measure,
      elements: [...written, forte],
      frames: framesOf(
        asWritten().map((p, i) => ({...p, amp: i < 2 ? 0.06 : afterAmp})),
      ),
      timing: {startMs: MEASURE_START_MS, beatMs: BEAT_MS},
      previousWasRest: false,
      noiseFloor: 0.0006,
      dynamicBefore,
    }).find(r => r.metricType === 'DYNAMICS');

  it('passes an f played clearly louder than the p before it', () => {
    expect(judgeForte(0.3, 'p')?.judgmentStatus).toBe('WITHIN');
  });

  it('marks an f that did not get louder as too soft', () => {
    const result = judgeForte(0.06, 'p');
    expect(result?.judgmentStatus).toBe('OUT_OF_RANGE');
    expect(result?.observationPayload).toMatchObject({direction: 'TOO_SOFT'});
  });

  it('does not judge the first mark without a level to compare with', () => {
    expect(judgeForte(0.3, null)?.judgmentStatus).toBe('UNSUPPORTED');
  });

  const mark = (symbol: string): MusicElement =>
    ({...forte, valuePayload: {symbol}}) as unknown as MusicElement;

  /** Beats 0-1 at `beforeAmp`, beats 2-3 at `afterAmp`, with `symbol` on beat 2. */
  const judgeMark = (
    symbol: string,
    amps: {before: number; after: number},
    dynamicBefore: Parameters<
      typeof judgeMeasureFromFrames
    >[0]['dynamicBefore'],
  ) =>
    judgeMeasureFromFrames({
      measure,
      elements: [...written, mark(symbol)],
      frames: framesOf(
        asWritten().map((p, i) => ({
          ...p,
          amp: i < 2 ? amps.before : amps.after,
        })),
      ),
      timing: {startMs: MEASURE_START_MS, beatMs: BEAT_MS},
      previousWasRest: false,
      noiseFloor: 0.0006,
      dynamicBefore,
    }).find(r => r.metricType === 'DYNAMICS');

  it('asks more of a wider step between levels', () => {
    expect(levelChangeDb('p', 'f')).toBe(DYNAMIC_CHANGE_DB);
    expect(levelChangeDb('f', 'p')).toBe(-DYNAMIC_CHANGE_DB);
    expect(levelChangeDb('ppp', 'fff')).toBeGreaterThan(
      levelChangeDb('mp', 'mf'),
    );
  });

  it('passes fff after ppp only when it is much louder', () => {
    // 0.03 → 0.3 is 20 dB; 0.03 → 0.06 is 6 dB, under what ppp → fff asks.
    const loud = judgeMark('fff', {before: 0.03, after: 0.3}, 'ppp');
    expect(loud?.judgmentStatus).toBe('WITHIN');
    const weak = judgeMark('fff', {before: 0.03, after: 0.06}, 'ppp');
    expect(weak?.judgmentStatus).toBe('OUT_OF_RANGE');
    expect(weak?.observationPayload).toMatchObject({direction: 'TOO_SOFT'});
  });

  it('judges ppp after mf as getting softer', () => {
    const soft = judgeMark('ppp', {before: 0.3, after: 0.03}, 'mf');
    expect(soft?.judgmentStatus).toBe('WITHIN');
    const same = judgeMark('ppp', {before: 0.3, after: 0.3}, 'mf');
    expect(same?.judgmentStatus).toBe('OUT_OF_RANGE');
    expect(same?.observationPayload).toMatchObject({direction: 'TOO_LOUD'});
  });

  it('skips a level that repeats the one in effect', () => {
    expect(judgeMark('mp', {before: 0.1, after: 0.1}, 'mp')).toBeUndefined();
  });

  it.each(['sf', 'sfz', 'fz'])(
    'judges %s as the marked beat standing out, with no level in effect',
    symbol => {
      const strong = judgeMark(symbol, {before: 0.06, after: 0.3}, null);
      expect(strong?.judgmentStatus).toBe('WITHIN');
      const flat = judgeMark(symbol, {before: 0.06, after: 0.06}, null);
      expect(flat?.judgmentStatus).toBe('OUT_OF_RANGE');
    },
  );

  it('judges fp as a drop after the start of the note', () => {
    const judgeFp = (laterAmp: number) =>
      judgeMeasureFromFrames({
        measure,
        elements: [...written, mark('fp')],
        frames: framesOf([
          ...asWritten().slice(0, 2),
          // Beat 2: a loud half beat, then the rest of the two beats at `laterAmp`.
          {
            pitch: 'E5',
            atMs: MEASURE_START_MS + 2 * BEAT_MS,
            lengthMs: BEAT_MS * 0.5,
            amp: 0.3,
          },
          {
            pitch: 'E5',
            atMs: MEASURE_START_MS + 2.5 * BEAT_MS,
            lengthMs: BEAT_MS * 1.4,
            amp: laterAmp,
          },
        ]),
        timing: {startMs: MEASURE_START_MS, beatMs: BEAT_MS},
        previousWasRest: false,
        noiseFloor: 0.0006,
        dynamicBefore: null,
      }).find(r => r.metricType === 'DYNAMICS');
    expect(judgeFp(0.05)?.judgmentStatus).toBe('WITHIN');
    expect(judgeFp(0.3)?.judgmentStatus).toBe('OUT_OF_RANGE');
  });
});
