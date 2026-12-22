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

/** All my practice sessions, as the server lists them (newest 50). */
export async function listPracticeSessions(
  userId: string,
): Promise<S['PracticeSession'][]> {
  if (USE_MOCKS) return (await mock.listUserPracticeSessions()).content;
  const page = await unwrap(
    api.GET('/users/{userId}/practice-sessions', {
      params: {path: {userId}, query: {page: 0, size: 50}},
    }),
  );
  return page.content;
}

/**
 * My practice sessions for the lists (history, 이어서 연습, home), without the ones that were
 * never played (#40): leaving the practice screen before any run was saved closes the session
 * as ABORTED, and an aborted session is credited only up to its last record, so 0 seconds.
 * A session still IN_PROGRESS (the app was killed before closing it) stays: it may hold runs.
 * Practice-time stats come from their own endpoints, so nothing is lost there.
 * TODO(needs confirmation: entities §2.1 credited_seconds): that an ABORTED session with no
 * run is credited 0 seconds by the server.
 */
export async function listPlayedSessions(
  userId: string,
): Promise<S['PracticeSession'][]> {
  return (await listPracticeSessions(userId)).filter(wasPlayed);
}

/** False only for a session closed without any run (ABORTED, 0 seconds credited). */
export function wasPlayed(session: S['PracticeSession']): boolean {
  return !(
    session.sessionStatus === 'ABORTED' && session.creditedSeconds === 0
  );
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
