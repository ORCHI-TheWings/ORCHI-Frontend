/** Practice session, run, feedback, and report calls (mock or API, see src/data/scores.ts). */
import {api, type Schemas} from '@/api/client';
import {ApiError, unwrap} from '@/api/errors';
import {USE_MOCKS} from '@/config';
import * as mock from '@/mocks/api';

type S = Schemas;

export function createPracticeSession(
  userId: string,
  body: S['PracticeSessionCreateRequest'],
): Promise<S['PracticeSession']> {
  if (USE_MOCKS) return mock.createPracticeSession(body);
  return unwrap(
    api.POST('/users/{userId}/practice-sessions', {
      params: {path: {userId}},
      body,
    }),
  );
}

export function createPracticeRun(
  sessionId: string,
  body: S['PracticeRunCreateRequest'],
): Promise<S['PracticeRun']> {
  if (USE_MOCKS) return mock.createPracticeRun(sessionId, body);
  return unwrap(
    api.POST('/practice-sessions/{sessionId}/practice-runs', {
      params: {path: {sessionId}},
      body,
    }),
  );
}

export function endPracticeSession(
  sessionId: string,
  body: S['PracticeSessionEndRequest'],
): Promise<S['PracticeSessionEndResult']> {
  if (USE_MOCKS) return mock.endPracticeSession(sessionId, body);
  return unwrap(
    api.POST('/practice-sessions/{sessionId}/end', {
      params: {path: {sessionId}},
      body,
    }),
  );
}

export function getPracticeSession(
  sessionId: string,
): Promise<S['PracticeSession']> {
  if (USE_MOCKS) return mock.getPracticeSession(sessionId);
  return unwrap(
    api.GET('/practice-sessions/{sessionId}', {params: {path: {sessionId}}}),
  );
}

/**
 * My practice sessions, without the ones that were never played: leaving the practice screen
 * before the count-in ended still makes a session (0 seconds, no runs), and those only clutter
 * the history (#40). The practice-time stats come from their own endpoint, so nothing is lost.
 */
export async function listPracticeSessions(
  userId: string,
): Promise<S['PracticeSession'][]> {
  const sessions = USE_MOCKS
    ? (await mock.listUserPracticeSessions()).content
    : (
        await unwrap(
          api.GET('/users/{userId}/practice-sessions', {
            params: {path: {userId}, query: {page: 0, size: 50}},
          }),
        )
      ).content;
  return sessions.filter(wasPlayed);
}

/** A session with practice time recorded, i.e. at least one run was played. */
export function wasPlayed(session: S['PracticeSession']): boolean {
  return session.creditedSeconds > 0;
}

/**
 * Hard-deletes one of my sessions with its runs, feedback and report (api-spec §5.15). A 404
 * means it is already gone (deleted on another device, or an earlier try that did reach the
 * server), which is what the user wanted.
 */
export async function deletePracticeSession(sessionId: string): Promise<void> {
  try {
    if (USE_MOCKS) return await mock.deletePracticeSession(sessionId);
    await unwrap(
      api.DELETE('/practice-sessions/{sessionId}', {
        params: {path: {sessionId}},
      }),
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return;
    throw error;
  }
}

export function getPracticeReport(
  sessionId: string,
): Promise<S['PracticeReport']> {
  if (USE_MOCKS) return mock.getPracticeReport(sessionId);
  return unwrap(
    api.GET('/practice-sessions/{sessionId}/practice-report', {
      params: {path: {sessionId}},
    }),
  );
}

export function listPracticeRuns(
  sessionId: string,
): Promise<S['PracticeRun'][]> {
  if (USE_MOCKS) return mock.listPracticeRuns(sessionId);
  return unwrap(
    api.GET('/practice-sessions/{sessionId}/practice-runs', {
      params: {path: {sessionId}},
    }),
  );
}

export function listComprehensiveFeedbacks(
  runId: string,
): Promise<S['ComprehensiveFeedback'][]> {
  if (USE_MOCKS) return mock.listComprehensiveFeedbacks(runId);
  return unwrap(
    api.GET('/practice-runs/{runId}/comprehensive-feedbacks', {
      params: {path: {runId}},
    }),
  );
}
