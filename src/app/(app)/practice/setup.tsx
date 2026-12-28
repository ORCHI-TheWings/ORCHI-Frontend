import {router, useLocalSearchParams} from 'expo-router';
import {useMemo, useState} from 'react';
import {StyleSheet, View, type StyleProp, type ViewStyle} from 'react-native';

import type {Schemas} from '@/api/client';
import {ApiError, errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {ScoreThumbnail} from '@/components/score/score-thumbnail';
import {Button} from '@/components/ui/button';
import {
  ErrorText,
  Segmented,
  Select,
  Slider,
  Stepper,
  TextField,
  ToggleChip,
} from '@/components/ui/controls';
import {Icon} from '@/components/ui/icon';
import {
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes, type PracticeSetupParams} from '@/constants/routes';
import {Colors, Radius, Spacing} from '@/constants/theme';
import {createPracticeSession} from '@/data/practice';
import {
  getActiveVersion,
  listAccompanimentParts,
  listScoreParts,
  listUserScores,
  loadPartNotation,
  practiceBlockedReason,
  VERSION_NOT_READY_MESSAGE,
} from '@/data/scores';
import {
  toAccompanimentSnapshot,
  toRangeSnapshot,
  type RangeMode,
} from '@/data/snapshots';
import {useRetryBody} from '@/hooks/use-retry-body';
import {useAsync, useReloadOnFocus} from '@/hooks/use-async';
import {nowIso} from '@/lib/format';
import {uuidv7} from '@/lib/uuid';
import {
  elementsByMeasure,
  letterSections,
  sortByPlayOrder,
  tempoMarking,
} from '@/score/notation';

// TODO(needs confirmation: plan.md 5.1 #11, PRAC-006, DEC-11): BPM default source and range.
const BPM_MIN = 40;
const BPM_MAX = 208;
const BPM_FALLBACK = 100;

const goBack = () =>
  router.canGoBack() ? router.back() : router.navigate(Routes.practice);

export default function PracticeSetupScreen() {
  const user = useCurrentUser();
  const params = useLocalSearchParams<PracticeSetupParams>();

  // Scores with a published (active) version. Those not READY are listed with the reason
  // and cannot start: the server refuses them with 409 VERSION_NOT_READY.
  const scores = useAsync(`practicable-scores|${user.userId}`, async () => {
    const all = await listUserScores(user.userId);
    const actives = await Promise.all(
      all.map(s => getActiveVersion(s.scoreId).catch(() => null)),
    );
    return all
      .map((s, index) => ({
        ...s,
        blockedReason: practiceBlockedReason(actives[index]),
        hasActive: actives[index] !== null,
      }))
      .filter(s => s.hasActive)
      .sort(
        (a, b) =>
          Number(a.blockedReason !== null) - Number(b.blockedReason !== null),
      );
  });
  const [pickedScoreId, setPickedScoreId] = useState<string | undefined>(
    params.scoreId,
  );
  const scoreId = pickedScoreId ?? scores.data?.[0]?.scoreId;
  const score = scores.data?.find(s => s.scoreId === scoreId);

  const base = useAsync(scoreId ? `setup|${scoreId}` : null, async () => {
    const id = scoreId ?? '';
    const [version, parts] = await Promise.all([
      getActiveVersion(id),
      listScoreParts(id),
    ]);
    const accompaniments = await listAccompanimentParts(version.versionId);
    return {version, parts, accompaniments};
  });
  // Coming back to this screen (after 편집 saved a new version, say) reads the scores and
  // their published versions again, so practice never starts on an older version. The
  // shown data stays until the new one arrives.
  useReloadOnFocus(scores.reload);
  useReloadOnFocus(base.reload);

  // TODO(needs confirmation: plan.md 5.1 #4): which part is "mine" is not stored anywhere;
  // the first part is the default.
  const [pickedPartId, setPickedPartId] = useState<string | undefined>(
    params.partId,
  );
  const partId =
    base.data?.parts.find(p => p.scorePartId === pickedPartId)?.scorePartId ??
    base.data?.parts[0]?.scorePartId;
  const part = base.data?.parts.find(p => p.scorePartId === partId);

  const notation = useAsync(
    base.data && partId
      ? `notation|${base.data.version.versionId}|${partId}`
      : null,
    () => loadPartNotation(base.data?.version.versionId ?? '', partId ?? ''),
  );

  const measures = useMemo(
    () => (notation.data ? sortByPlayOrder(notation.data.measures) : []),
    [notation.data],
  );
  const sections = useMemo(
    () =>
      notation.data
        ? letterSections(
            notation.data.measures,
            elementsByMeasure(notation.data.elements),
          )
        : [],
    [notation.data],
  );
  const markedBpm = useMemo(() => {
    for (const element of notation.data?.elements ?? []) {
      const tempo = tempoMarking(element);
      if (tempo) return tempo.bpm;
    }
    return null;
  }, [notation.data]);
  const defaultBpm = markedBpm ?? BPM_FALLBACK;

  // A problem-measure retry passes only start/end; a past practice passes every setting.
  const fromParams = Boolean(params.start || params.end);
  const [rangeMode, setRangeMode] = useState<RangeMode>(
    params.mode ?? (fromParams ? 'MEASURES' : 'ALL'),
  );
  const [startText, setStartText] = useState(params.start ?? '');
  const [endText, setEndText] = useState(params.end ?? '');
  const [letter, setLetter] = useState<string | undefined>(params.letter);
  const [loop, setLoop] = useState(
    params.loop ? params.loop === '1' : fromParams,
  );
  const [bpmValue, setBpmValue] = useState<number | null>(() => {
    const value = Number(params.bpm);
    return Number.isFinite(value) && value > 0 ? value : null;
  });
  const bpm = bpmValue ?? defaultBpm;
  // Accompaniment parts the user picked; none picked means no accompaniment.
  const [accompanimentIds, setAccompanimentIds] = useState<Set<string>>(
    () => new Set(params.acc?.split(',').filter(Boolean)),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const retryBody = useRetryBody<Schemas['PracticeSessionCreateRequest']>();

  if (scores.loading || (scoreId && base.loading && !base.data)) {
    return (
      <>
        <ScreenHeader title="연습 설정" onBack={goBack} />
        <LoadingView />
      </>
    );
  }
  if (scores.error || base.error) {
    return (
      <>
        <ScreenHeader title="연습 설정" onBack={goBack} />
        <ErrorView
          message={errorMessage(scores.error ?? base.error)}
          onRetry={() => {
            scores.reload();
            base.reload();
          }}
        />
      </>
    );
  }
  if (!score || !base.data) {
    return (
      <>
        <ScreenHeader title="연습 설정" onBack={goBack} />
        <ErrorView message="연습할 악보가 없어요." />
      </>
    );
  }

  const {version, parts, accompaniments} = base.data;
  const otherAccompaniments = accompaniments.filter(
    a => a.scorePartId !== partId,
  );
  const partName = (id: string) =>
    parts.find(p => p.scorePartId === id)?.partName ?? '파트';
  const chosenAccompaniments = otherAccompaniments.filter(
    a =>
      a.availabilityStatus === 'AVAILABLE' &&
      accompanimentIds.has(a.accompanimentId),
  );

  const resolveRange = (): {start: string; end: string} | string => {
    if (measures.length === 0) return '마디 정보를 불러오지 못했어요.';
    const first = measures[0];
    const last = measures[measures.length - 1];
    if (rangeMode === 'ALL')
      return {start: first.measureId, end: last.measureId};
    if (rangeMode === 'LETTER') {
      // TODO(needs confirmation: DEC-16): a letter section runs to the measure before the
      // next letter.
      const index = sections.findIndex(s => s.letter === letter);
      if (index < 0) return '연습할 레터를 골라 주세요.';
      const startMeasure = sections[index].measure;
      const nextLetter = sections[index + 1]?.measure;
      const endMeasure = nextLetter
        ? measures[
            measures.findIndex(m => m.measureId === nextLetter.measureId) - 1
          ]
        : last;
      return {start: startMeasure.measureId, end: endMeasure.measureId};
    }
    const start = measures.find(m => m.displayNumber === startText.trim());
    const end = measures.find(m => m.displayNumber === endText.trim());
    if (!start || !end) {
      return `마디 번호는 ${first.displayNumber}–${last.displayNumber} 사이로 입력해 주세요.`;
    }
    if (start.playOrder > end.playOrder) {
      return '시작 마디가 끝 마디보다 뒤에 있어요.';
    }
    return {start: start.measureId, end: end.measureId};
  };

  const blockedReason = practiceBlockedReason(version);
  const displayNumberOf = (measureId: string) =>
    measures.find(m => m.measureId === measureId)?.displayNumber;

  const start = async () => {
    if (submitting || !partId || blockedReason) return;
    const range = resolveRange();
    if (typeof range === 'string') {
      setError(range);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const settings = {
        versionId: version.versionId,
        scorePartId: partId,
        rangeSnapshot: toRangeSnapshot({
          mode: rangeMode,
          startMeasureId: range.start,
          endMeasureId: range.end,
          letter: rangeMode === 'LETTER' ? letter : undefined,
          loop,
          startDisplayNumber: displayNumberOf(range.start),
          endDisplayNumber: displayNumberOf(range.end),
        }),
        bpm,
        // TODO(needs confirmation: plan.md 5.1 #9, PRAC-007, DEC-12): judgment strictness
        // levels are not decided, so nothing is sent.
        judgmentSnapshot: {},
        accompanimentSnapshot: toAccompanimentSnapshot({
          enabled: chosenAccompaniments.length > 0,
          accompanimentIds: chosenAccompaniments.map(a => a.accompanimentId),
        }),
      };
      const body = retryBody.bodyFor(JSON.stringify(settings), () => ({
        ...settings,
        sessionId: uuidv7(),
        startedAt: nowIso(),
      }));
      await createPracticeSession(user.userId, body);
      retryBody.done();
      setSubmitting(false);
      router.push(Routes.practiceRun(body.sessionId));
    } catch (e) {
      // Only an unanswered request is resent as is; a refusal needs a new attempt.
      if (e instanceof ApiError) retryBody.done();
      setError(
        errorMessage(e, {
          byCode: {VERSION_NOT_READY: VERSION_NOT_READY_MESSAGE},
        }),
      );
      setSubmitting(false);
    }
  };

  const firstMeasure = measures[0];
  const lastMeasure = measures[measures.length - 1];
  const range = notation.data ? resolveRange() : null;
  const rangeLabel = (() => {
    if (!range || typeof range === 'string') return '';
    const startNo = measures.find(
      m => m.measureId === range.start,
    )?.displayNumber;
    const endNo = measures.find(m => m.measureId === range.end)?.displayNumber;
    const span = `${startNo}–${endNo}마디`;
    if (rangeMode === 'ALL') return `전체 ${span}`;
    if (rangeMode === 'LETTER') return `${letter} ${span}`;
    return span;
  })();
  const accompanimentLabel =
    chosenAccompaniments.length > 0
      ? `${chosenAccompaniments.map(a => partName(a.scorePartId)).join('·')} 반주`
      : '무반주';

  return (
    <View style={styles.flex}>
      <ScreenHeader title="연습 설정" onBack={goBack} />
      <ScreenBody style={styles.body}>
        <View style={[styles.card, styles.scoreCard]}>
          <View style={styles.thumb}>
            <ScoreThumbnail
              versionId={version.versionId}
              scorePartId={partId}
              width={64}
            />
          </View>
          <View style={styles.scoreInfo}>
            <AppText style={styles.scoreTitle} numberOfLines={1}>
              {score.title}
            </AppText>
            {/* Decision #2: versions are "updates", not numbered history. */}
            <AppText variant="caption">
              최신 악보
              {firstMeasure && lastMeasure
                ? ` · ${firstMeasure.displayNumber}–${lastMeasure.displayNumber}마디`
                : ''}
            </AppText>
          </View>
          {scores.data && scores.data.length > 1 ? (
            <Select
              buttonLabel="악보 바꾸기"
              options={scores.data.map(s => ({
                value: s.scoreId,
                label: s.blockedReason ? `${s.title} · 준비 중` : s.title,
              }))}
              value={scoreId}
              onChange={value => {
                setPickedScoreId(value);
                setPickedPartId(undefined);
                setBpmValue(null);
                setLetter(undefined);
                setAccompanimentIds(new Set());
              }}
            />
          ) : null}
        </View>

        <View style={styles.pair}>
          <Card title="내 파트" style={styles.pairItem}>
            <Select
              accessibilityLabel="내 파트"
              options={parts.map(p => ({
                value: p.scorePartId,
                label: p.partName,
              }))}
              value={partId}
              onChange={value => {
                setPickedPartId(value);
                setLetter(undefined);
                setAccompanimentIds(new Set());
              }}
            />
          </Card>
          <Card title="연습 유형" style={styles.pairItem}>
            {/* TODO(needs confirmation: plan.md 5.1 #8, PRAC-001, DEC-19): no field stores
                the practice type; only personal practice is available. */}
            <Segmented
              options={[
                {value: 'PERSONAL', label: '개인'},
                {value: 'PART', label: '파트별', disabled: true},
                {value: 'ENSEMBLE', label: '합주', disabled: true},
              ]}
              value="PERSONAL"
              onChange={() => {}}
            />
            <AppText variant="caption">
              파트별·합주 연습은 준비 중이에요.
            </AppText>
          </Card>
        </View>

        <Card title="연습 범위" note={rangeLabel}>
          <Segmented
            options={[
              {value: 'ALL', label: '전체'},
              {value: 'MEASURES', label: '마디'},
              {
                value: 'LETTER',
                label: '레터',
                disabled: sections.length === 0,
              },
            ]}
            value={rangeMode}
            onChange={setRangeMode}
          />
          {rangeMode === 'MEASURES' ? (
            <View style={styles.inline}>
              <TextField
                value={startText}
                onChangeText={setStartText}
                keyboardType="number-pad"
                placeholder={`시작 ${firstMeasure?.displayNumber ?? ''}`}
                containerStyle={styles.flex}
                accessibilityLabel="시작 마디"
              />
              <AppText variant="caption">–</AppText>
              <TextField
                value={endText}
                onChangeText={setEndText}
                keyboardType="number-pad"
                placeholder={`끝 ${lastMeasure?.displayNumber ?? ''}`}
                containerStyle={styles.flex}
                accessibilityLabel="끝 마디"
              />
            </View>
          ) : null}
          {rangeMode === 'LETTER' ? (
            <View style={styles.chips} accessibilityRole="radiogroup">
              {sections.map(section => (
                <ToggleChip
                  key={section.letter}
                  accessibilityRole="radio"
                  label={`${section.letter} · ${section.measure.displayNumber}마디~`}
                  selected={letter === section.letter}
                  onPress={() => setLetter(section.letter)}
                />
              ))}
            </View>
          ) : null}
          <View style={styles.chips} accessibilityRole="radiogroup">
            <ToggleChip
              accessibilityRole="radio"
              label="한 번만"
              selected={!loop}
              onPress={() => setLoop(false)}
            />
            <ToggleChip
              accessibilityRole="radio"
              label="반복하기"
              selected={loop}
              onPress={() => setLoop(true)}
            />
          </View>
        </Card>

        <Card title="빠르기" note={`${BPM_MIN}–${BPM_MAX}`}>
          <View style={styles.speed}>
            <Stepper
              label="BPM"
              unit="BPM"
              value={bpm}
              min={BPM_MIN}
              max={BPM_MAX}
              onChange={setBpmValue}
            />
            <View style={styles.sliderBox}>
              {/* The score's own tempo is a tick on the track at its real position. */}
              <Slider
                min={BPM_MIN}
                max={BPM_MAX}
                value={bpm}
                onChange={setBpmValue}
                accessibilityLabel="BPM 조절"
                marks={[
                  {value: BPM_MIN, label: String(BPM_MIN)},
                  ...(markedBpm
                    ? [
                        {
                          value: markedBpm,
                          label: `♩${markedBpm}`,
                          emphasized: true,
                        },
                      ]
                    : []),
                  {value: BPM_MAX, label: String(BPM_MAX)},
                ]}
              />
            </View>
          </View>
        </Card>

        <Card title="반주" note="고른 파트가 같이 나와요">
          {otherAccompaniments.length === 0 ? (
            <AppText variant="caption">같이 들을 반주가 없어요.</AppText>
          ) : (
            <View style={styles.chips}>
              {otherAccompaniments.map(a => {
                const available = a.availabilityStatus === 'AVAILABLE';
                const status =
                  a.availabilityStatus === 'PENDING'
                    ? ' · 음원 준비 중'
                    : available
                      ? ''
                      : ' · 음원 없음';
                return (
                  <ToggleChip
                    key={a.accompanimentId}
                    accessibilityRole="checkbox"
                    label={`${partName(a.scorePartId)}${status}`}
                    selected={
                      available && accompanimentIds.has(a.accompanimentId)
                    }
                    disabled={!available}
                    onPress={() =>
                      setAccompanimentIds(prev => {
                        const next = new Set(prev);
                        if (next.has(a.accompanimentId)) {
                          next.delete(a.accompanimentId);
                        } else {
                          next.add(a.accompanimentId);
                        }
                        return next;
                      })
                    }
                  />
                );
              })}
            </View>
          )}
        </Card>

        <Card title="마이크">
          {/* TODO(needs confirmation: flow-10-microphone AUDIO-001~002): there is no audio
              input code yet, so the card cannot show real permission or device state. What
              happens when permission is denied (practice without judgment?) is also open. */}
          <View style={styles.inline}>
            <Icon name="mic" />
            <AppText style={styles.flex}>
              연습을 시작할 때 마이크 권한과 연결을 확인해요.
            </AppText>
          </View>
        </Card>
        <ErrorText message={error} />
      </ScreenBody>
      <View style={styles.footer}>
        <View style={styles.footerInner}>
          <View style={styles.summary}>
            <AppText style={styles.summaryTitle} numberOfLines={1}>
              {[part?.partName, rangeLabel, loop ? '반복' : '한 번만']
                .filter(Boolean)
                .join(' · ')}
            </AppText>
            {blockedReason ? (
              <AppText style={styles.blocked} numberOfLines={2}>
                {blockedReason}
              </AppText>
            ) : (
              <AppText variant="caption" numberOfLines={1}>
                {bpm} BPM · {accompanimentLabel}
              </AppText>
            )}
          </View>
          <Button
            label="연습 시작"
            variant="primary"
            size="lg"
            onPress={start}
            loading={submitting}
            disabled={!notation.data || blockedReason !== null}
            style={styles.startButton}
          />
        </View>
      </View>
    </View>
  );
}

/** Outlined section card (practice setup option C). */
function Card({
  title,
  note,
  style,
  children,
}: {
  title: string;
  note?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.card, style]}>
      <View style={styles.cardHeader}>
        <AppText style={styles.cardTitle}>{title}</AppText>
        {note ? <AppText variant="caption">{note}</AppText> : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  body: {gap: Spacing.md},
  card: {
    borderWidth: 1.5,
    borderColor: Colors.line,
    borderRadius: Radius.xl,
    paddingVertical: 18,
    paddingHorizontal: 20,
    gap: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  cardTitle: {fontSize: 15, lineHeight: 20, fontWeight: '700'},
  blocked: {fontSize: 13, lineHeight: 18, fontWeight: '700'},
  scoreCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    padding: 14,
  },
  thumb: {
    width: 64,
    height: 82,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.line,
    overflow: 'hidden',
    backgroundColor: '#FAFAFA',
  },
  scoreInfo: {flex: 1, minWidth: 0, gap: 6},
  scoreTitle: {fontSize: 18, lineHeight: 24, fontWeight: '700'},
  pair: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md},
  pairItem: {flexGrow: 1, flexBasis: 280},
  inline: {flexDirection: 'row', alignItems: 'center', gap: Spacing.sm},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm},
  speed: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.lg,
  },
  sliderBox: {flexGrow: 1, flexBasis: 200, gap: 2},
  footer: {
    paddingHorizontal: Spacing.xl,
    paddingTop: 14,
    paddingBottom: Spacing.lg,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    backgroundColor: Colors.background,
  },
  footerInner: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
  },
  summary: {flex: 1, minWidth: 0, gap: 2},
  summaryTitle: {fontSize: 15, lineHeight: 20, fontWeight: '700'},
  startButton: {width: 200},
});
