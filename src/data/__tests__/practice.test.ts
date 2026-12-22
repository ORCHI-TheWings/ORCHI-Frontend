import type {Schemas} from '@/api/client';
import {wasPlayed} from '@/data/practice';

const session = (
  sessionStatus: Schemas['SessionStatus'],
  creditedSeconds: number,
) => ({sessionStatus, creditedSeconds}) as Schemas['PracticeSession'];

describe('wasPlayed', () => {
  it('drops only a session closed before any run (aborted, 0 seconds)', () => {
    expect(wasPlayed(session('ABORTED', 0))).toBe(false);
  });

  it('keeps a session the app could not close, which may hold runs', () => {
    expect(wasPlayed(session('IN_PROGRESS', 0))).toBe(true);
  });

  it('keeps ended and partly played aborted sessions', () => {
    expect(wasPlayed(session('ENDED', 0))).toBe(true);
    expect(wasPlayed(session('ENDED', 600))).toBe(true);
    expect(wasPlayed(session('ABORTED', 95))).toBe(true);
  });
});
