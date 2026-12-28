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
  /**
   * The measures' display numbers when the practice started, so lists can show the range
   * without loading the notation. Older sessions don't have them.
   */
  startDisplayNumber?: string;
  endDisplayNumber?: string;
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
  const {
    mode,
    startMeasureId,
    endMeasureId,
    letter,
    loop,
    startDisplayNumber,
    endDisplayNumber,
  } = value;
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
    startDisplayNumber:
      typeof startDisplayNumber === 'string' ? startDisplayNumber : undefined,
    endDisplayNumber:
      typeof endDisplayNumber === 'string' ? endDisplayNumber : undefined,
  };
}

/**
 * The range's start and end display numbers: the saved ones, or else looked up with
 * `lookup` (for sessions saved before they were stored). Null when either is unknown;
 * a failed lookup rejects.
 */
export async function rangeDisplayNumbers(
  range: RangeSnapshot,
  lookup: () => Promise<{measureId: string; displayNumber: string}[]>,
  /** The session's `rangeDisplayNumbers` from the server (api-spec v1.3 §5.15), first choice. */
  fromServer?: {start: string; end: string} | null,
): Promise<{start: string; end: string} | null> {
  if (fromServer) return fromServer;
  if (range.startDisplayNumber && range.endDisplayNumber) {
    return {start: range.startDisplayNumber, end: range.endDisplayNumber};
  }
  const measures = await lookup();
  const number = (id: string) =>
    measures.find(m => m.measureId === id)?.displayNumber;
  const start = number(range.startMeasureId);
  const end = number(range.endMeasureId);
  return start && end ? {start, end} : null;
}

export function toAccompanimentSnapshot(
  snapshot: AccompanimentSnapshot,
): Record<string, unknown> {
  return {...snapshot};
}
