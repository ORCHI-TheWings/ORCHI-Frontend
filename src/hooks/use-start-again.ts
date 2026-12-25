import {router} from 'expo-router';
import {useState} from 'react';

import type {Schemas} from '@/api/client';
import {ApiError, errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {Routes} from '@/constants/routes';
import {createPracticeSession} from '@/data/practice';
import type {PracticeListItem} from '@/data/practice-list';
import {VERSION_NOT_READY_MESSAGE} from '@/data/scores';
import {useRetryBody} from '@/hooks/use-retry-body';
import {nowIso} from '@/lib/format';
import {uuidv7} from '@/lib/uuid';

/**
 * Starts a past practice again with the same settings (score, part, range, tempo,
 * accompaniment). On an older score version the settings open in practice setup instead,
 * since the old measures may be gone. `startingKey` is the session being started, so only
 * its button shows a spinner and the rest stay disabled meanwhile.
 */
export function useStartAgain() {
  const user = useCurrentUser();
  const [startingKey, setStartingKey] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const retryBody = useRetryBody<Schemas['PracticeSessionCreateRequest']>();

  const startAgain = async (item: PracticeListItem) => {
    if (startingKey || item.blockedReason) return;
    if (!item.isLatest) {
      router.push(Routes.practiceSetup(item.setupParams));
      return;
    }
    const {session} = item;
    setStartingKey(session.sessionId);
    setStartError(null);
    try {
      const body = retryBody.bodyFor(session.sessionId, () => ({
        sessionId: uuidv7(),
        versionId: session.versionId,
        scorePartId: session.scorePartId,
        rangeSnapshot: session.rangeSnapshot,
        bpm: session.bpm,
        judgmentSnapshot: session.judgmentSnapshot,
        accompanimentSnapshot: session.accompanimentSnapshot,
        startedAt: nowIso(),
      }));
      await createPracticeSession(user.userId, body);
      retryBody.done();
      setStartingKey(null);
      router.push(Routes.practiceRun(body.sessionId));
    } catch (e) {
      // Only an unanswered request is resent as is; a refusal needs a new attempt.
      if (e instanceof ApiError) retryBody.done();
      setStartError(
        errorMessage(e, {
          byCode: {VERSION_NOT_READY: VERSION_NOT_READY_MESSAGE},
        }),
      );
      setStartingKey(null);
    }
  };

  return {startAgain, startingKey, startError};
}
