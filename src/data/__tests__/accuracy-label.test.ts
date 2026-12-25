import type {Schemas} from '@/api/client';
import {accuracyLabel} from '@/data/history-list';

const session = (resultSummary: Schemas['PracticeSession']['resultSummary']) =>
  ({resultSummary}) as Schemas['PracticeSession'];

const counts = {
  WITHIN: 0,
  OUT_OF_RANGE: 0,
  MISSED: 0,
  DEFERRED: 0,
  UNSUPPORTED: 0,
  NOT_EVALUATED: 0,
};

describe('accuracyLabel', () => {
  it('shows the rounded accuracy', () => {
    expect(
      accuracyLabel(
        session({
          accuracy: 0.8249,
          judgmentCounts: counts,
          problemMeasureCount: 2,
          problemRangeCount: 1,
        }),
      ),
    ).toBe('정확도 82%');
  });

  it('shows nothing without a report or with nothing judged', () => {
    expect(accuracyLabel(session(null))).toBeNull();
    expect(accuracyLabel(session(undefined))).toBeNull();
    expect(
      accuracyLabel(
        session({
          accuracy: null,
          judgmentCounts: counts,
          problemMeasureCount: 0,
          problemRangeCount: 0,
        }),
      ),
    ).toBeNull();
  });
});
