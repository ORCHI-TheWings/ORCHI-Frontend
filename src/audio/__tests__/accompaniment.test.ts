import {buildTrack, planAhead} from '@/audio/accompaniment';
import type {ClockTimeline} from '@/hooks/use-practice-clock';
import type {Measure, MusicElement} from '@/score/notation';

const base: ClockTimeline = {
  status: 'playing',
  epoch: 3,
  index: 0,
  anchorMs: 1000,
  measureMs: 2000,
  measureCount: 3,
  loop: false,
};

describe('planAhead', () => {
  it('plans the current and upcoming measures in the window', () => {
    const sounds = planAhead(base, 1500, 4500);
    // Measure 2 starts at 5000, past the window.
    expect(sounds.map(s => s.kind === 'measure' && s.index)).toEqual([0, 1]);
    expect(sounds.map(s => s.atMs)).toEqual([1000, 3000]);
  });

  it('stops at the last measure unless looping', () => {
    const late = {...base, index: 2, anchorMs: 5000};
    expect(planAhead(late, 5100, 9000)).toHaveLength(1);
    const looped = planAhead({...late, loop: true}, 5100, 9000);
    expect(looped.map(s => s.kind === 'measure' && s.index)).toEqual([2, 0]);
  });

  it('keeps the same key when the clock moves to the next measure', () => {
    const first = planAhead(base, 2900, 3200);
    const moved = planAhead({...base, index: 1, anchorMs: 3000}, 3050, 3200);
    const keyOfSecond = first.find(s => s.atMs === 3000)?.key;
    expect(moved[0].key).toBe(keyOfSecond);
  });

  it('clicks through the count-in, then starts the first measure', () => {
    const countIn = {...base, status: 'countIn' as const, anchorMs: 0};
    const sounds = planAhead(countIn, 0, 4100);
    const clicks = sounds.filter(s => s.kind === 'click');
    expect(clicks).toHaveLength(8);
    expect(clicks[0]).toMatchObject({accent: true});
    expect(clicks[1]).toMatchObject({accent: false});
    expect(sounds.at(-1)).toMatchObject({
      kind: 'measure',
      index: 0,
      atMs: 4000,
    });
  });

  it('plans nothing while paused', () => {
    expect(planAhead({...base, status: 'paused'}, 0, 9000)).toEqual([]);
  });
});

describe('buildTrack', () => {
  const measure = (id: string, playOrder: number) =>
    ({measureId: id, playOrder}) as Measure;
  it('matches the part to the play list by play order', () => {
    const track = buildTrack(
      'acc',
      [measure('mine-2', 2), measure('mine-3', 3)],
      [measure('acc-2', 2), measure('acc-3', 3)],
      [
        {
          measureId: 'acc-3',
          elementType: 'NOTE',
          beatOffset: 1,
          duration: 2,
          valuePayload: {pitch: {step: 'A', alter: 0, octave: 4}},
        } as unknown as MusicElement,
      ],
    );
    expect(track.notes[0]).toEqual([]);
    expect(track.notes[1]).toEqual([
      {beatOffset: 1, duration: 2, frequency: 440},
    ]);
  });
});
