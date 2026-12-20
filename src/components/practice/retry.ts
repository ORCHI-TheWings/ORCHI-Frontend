import {router} from 'expo-router';

import {Routes} from '@/constants/routes';
import type {ProblemItem} from '@/data/report-format';
import type {SessionSummary} from '@/data/session-summary';

/** "이 구간 다시 연습": opens practice setup with the problem measure as the range. */
export function retryProblem(summary: SessionSummary, problem: ProblemItem) {
  // TODO(needs confirmation: plan.md 5.1 #17): when the session's version is not the active
  // one, no confirmation step is defined; setup always uses the active version.
  router.push(
    Routes.practiceSetup({
      scoreId: summary.score.scoreId,
      start: problem.displayNumber,
      end: problem.displayNumber,
    }),
  );
}
