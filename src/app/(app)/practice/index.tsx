import {router} from 'expo-router';
import {useState} from 'react';
import {View} from 'react-native';

import type {Schemas} from '@/api/client';
import {ApiError, errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {ScoreThumbnail} from '@/components/score/score-thumbnail';
import {Button} from '@/components/ui/button';
import {ErrorText} from '@/components/ui/controls';
import {
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {LIST_THUMB_WIDTH, ListRow} from '@/components/ui/list-row';
import {Routes} from '@/constants/routes';
import {createPracticeSession} from '@/data/practice';
import {loadPracticeList, type PracticeListItem} from '@/data/practice-list';
import {VERSION_NOT_READY_MESSAGE} from '@/data/scores';
import {useRetryBody} from '@/hooks/use-retry-body';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';
import {formatRelativeDay, nowIso} from '@/lib/format';
import {uuidv7} from '@/lib/uuid';

/**
 * 연습 탭: my practices, one row per distinct settings. "연습하기" starts again with the same
 * settings; "새 연습" opens practice setup.
 */
export default function PracticeListScreen() {
  const user = useCurrentUser();
  const {data, error, loading, reload} = useAsync(
    `practice-list|${user.userId}`,
    () => loadPracticeList(user.userId),
  );
  useReloadOnFocus(reload);
  const [startingKey, setStartingKey] = useState<string | null>(null);
  const retryBody = useRetryBody<Schemas['PracticeSessionCreateRequest']>();
  const [startError, setStartError] = useState<string | null>(null);

  const startAgain = async (item: PracticeListItem) => {
    if (startingKey || item.blockedReason) return;
    // An older score version would practice outdated measures; pick settings again.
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

  return (
    <>
      <ScreenHeader
        title="연습"
        right={
          <Button
            label="새 연습"
            variant="primary"
            onPress={() => router.push(Routes.practiceSetup({}))}
          />
        }
      />
      {loading ? (
        <LoadingView />
      ) : error || !data ? (
        <ErrorView message={errorMessage(error)} onRetry={reload} />
      ) : data.length === 0 ? (
        <EmptyView
          title="아직 만든 연습이 없어요"
          action={
            <Button
              label="새 연습 만들기"
              variant="primary"
              onPress={() => router.push(Routes.practiceSetup({}))}
            />
          }
        />
      ) : (
        <ScreenBody>
          <ErrorText message={startError} />
          <View>
            {data.map(item => (
              <PracticeRow
                key={item.session.sessionId}
                item={item}
                starting={startingKey === item.session.sessionId}
                onStart={() => startAgain(item)}
              />
            ))}
          </View>
        </ScreenBody>
      )}
    </>
  );
}

function PracticeRow({
  item,
  starting,
  onStart,
}: {
  item: PracticeListItem;
  starting: boolean;
  onStart: () => void;
}) {
  const {session, score} = item;
  const details = [
    item.partName,
    item.rangeLabel,
    item.loop ? '반복' : null,
    `♩=${session.bpm}`,
    item.accompanimentCount > 0 ? `반주 ${item.accompanimentCount}` : '무반주',
  ]
    .filter(Boolean)
    .join(' · ');
  const when = `${formatRelativeDay(session.startedAt)} 연습${
    item.count > 1 ? ` · ${item.count}번` : ''
  }`;
  return (
    <ListRow
      thumbnail={
        <ScoreThumbnail
          versionId={session.versionId}
          scorePartId={session.scorePartId}
          width={LIST_THUMB_WIDTH}
        />
      }
      title={score.title}
      subtitle={details}
      meta={item.blockedReason ?? when}
      actions={
        <Button
          label="연습하기"
          variant="primary"
          loading={starting}
          disabled={item.blockedReason !== null}
          accessibilityLabel={`${score.title} 같은 설정으로 연습하기`}
          onPress={onStart}
        />
      }
    />
  );
}
