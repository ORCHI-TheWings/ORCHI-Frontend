/**
 * PracticeSession `rangeSnapshot` / `accompanimentSnapshot` / `judgmentSnapshot` are untyped
 * objects in the spec. The backend will update the spec with their format (plan.md 5.0 #10).
 * TODO(needs confirmation: plan.md 5.0 #10): replace this demo format with the spec's.
 */
export type RangeMode = 'ALL' | 'MEASURES' | 'LETTER';

export type RangeSnapshot = {
  mode: RangeMode;
  startMeasureId: string;
  endMeasureId: string;
  letter?: string;
  /** "구간 반복" — where this belongs is also part of #10. */
  loop: boolean;
};

export type AccompanimentSnapshot = {
  enabled: boolean;
  accompanimentIds: string[];
};

export function toRangeSnapshot(range: RangeSnapshot): Record<string, unknown> {
  return {...range};
}

export function parseRangeSnapshot(
  value: Record<string, unknown>,
): RangeSnapshot | null {
  const {mode, startMeasureId, endMeasureId, letter, loop} = value;
  if (
    (mode !== 'ALL' && mode !== 'MEASURES' && mode !== 'LETTER') ||
    typeof startMeasureId !== 'string' ||
    typeof endMeasureId !== 'string'
  ) {
    return null;
  }
  return {
    mode,
    startMeasureId,
    endMeasureId,
    letter: typeof letter === 'string' ? letter : undefined,
    loop: loop === true,
  };
}

export function toAccompanimentSnapshot(
  snapshot: AccompanimentSnapshot,
): Record<string, unknown> {
  return {...snapshot};
}

/** Accompaniment ids a session played with; none when accompaniment was off. */
export function accompanimentIdsOf(
  snapshot: Record<string, unknown>,
): string[] {
  const ids = snapshot.accompanimentIds;
  return snapshot.enabled === true && Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === 'string')
    : [];
}
