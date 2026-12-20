/**
 * Accompaniment planning: which sounds fall in the next stretch of the practice clock.
 *
 * The accompaniment is played from the notes of the selected accompaniment parts, aligned to
 * the practice clock (ACC-001~004). The count-in gets metronome clicks.
 *
 * TODO(needs confirmation: api-spec §5.B′ AccompanimentPart.playbackDataRef): the format of
 * the server's playback data (audio or MIDI) is not specified, so the app synthesizes the
 * parts from their notes. Switch to the server file once its format is fixed.
 */
import {pitchToFrequency} from '@/audio/pitch';
import {BEATS_PER_MEASURE, COUNT_IN_MEASURES} from '@/hooks/use-practice-clock';
import type {ClockTimeline} from '@/hooks/use-practice-clock';
import {notePitch, type Measure, type MusicElement} from '@/score/notation';

export type ToneNote = {
  /** Beat inside the measure. */
  beatOffset: number;
  /** Beats. */
  duration: number;
  frequency: number;
};

/** One accompaniment part: its notes per play-list position. */
export type AccompanimentTrack = {
  id: string;
  /** notes[i] are the notes of the i-th measure of the practice play list. */
  notes: ToneNote[][];
};

/**
 * Lines a part up with the practice play list. Parts of one score share their measure
 * structure, so measures are matched by play order.
 */
export function buildTrack(
  id: string,
  playList: Measure[],
  partMeasures: Measure[],
  partElements: MusicElement[],
): AccompanimentTrack {
  const byOrder = new Map(partMeasures.map(m => [m.playOrder, m.measureId]));
  const byMeasure = new Map<string, ToneNote[]>();
  for (const element of partElements) {
    if (element.elementType !== 'NOTE') continue;
    const pitch = notePitch(element);
    const frequency = pitch ? pitchToFrequency(pitch) : null;
    if (!frequency) continue;
    const list = byMeasure.get(element.measureId) ?? [];
    list.push({
      beatOffset: element.beatOffset,
      duration: element.duration,
      frequency,
    });
    byMeasure.set(element.measureId, list);
  }
  return {
    id,
    notes: playList.map(m => {
      const partMeasureId = byOrder.get(m.playOrder);
      return partMeasureId ? (byMeasure.get(partMeasureId) ?? []) : [];
    }),
  };
}

export type PlannedSound =
  | {kind: 'click'; key: string; atMs: number; accent: boolean}
  | {kind: 'measure'; key: string; atMs: number; index: number};

/**
 * Sounds that start before `untilMs`: the count-in clicks still ahead and every measure whose
 * start falls in the window (the current one included). Keys are stable within one epoch so
 * a caller can skip what it already scheduled.
 */
export function planAhead(
  timeline: ClockTimeline,
  nowMs: number,
  untilMs: number,
): PlannedSound[] {
  const {status, epoch, anchorMs, measureMs, measureCount, loop} = timeline;
  if (status !== 'countIn' && status !== 'playing') return [];
  if (measureCount === 0 || measureMs <= 0) return [];
  const beatMs = measureMs / BEATS_PER_MEASURE;
  const sounds: PlannedSound[] = [];

  let index = timeline.index;
  let measureStart = anchorMs;
  if (status === 'countIn') {
    const beats = COUNT_IN_MEASURES * BEATS_PER_MEASURE;
    for (let beat = 0; beat < beats; beat += 1) {
      const atMs = anchorMs + beat * beatMs;
      if (atMs >= untilMs) break;
      if (atMs < nowMs - beatMs / 2) continue;
      sounds.push({
        kind: 'click',
        key: `${epoch}:c${beat}`,
        atMs,
        accent: beat % BEATS_PER_MEASURE === 0,
      });
    }
    index = 0;
    measureStart = anchorMs + COUNT_IN_MEASURES * measureMs;
  }

  // The anchor moves forward every measure within an epoch, so the key is the start time.
  while (measureStart < untilMs) {
    if (measureStart + measureMs > nowMs) {
      sounds.push({
        kind: 'measure',
        key: `${epoch}:m${Math.round(measureStart)}`,
        atMs: measureStart,
        index,
      });
    }
    index += 1;
    measureStart += measureMs;
    if (index >= measureCount) {
      if (!loop) break;
      index = 0;
    }
  }
  return sounds;
}
