import {router, useLocalSearchParams} from 'expo-router';
import {useMemo, useState} from 'react';
import {StyleSheet, Switch, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {useCurrentUser} from '@/auth/session';
import {tempoText} from '@/components/score/score-page';
import {ScoreThumbnail} from '@/components/score/score-thumbnail';
import {Button} from '@/components/ui/button';
import {
  Chip,
  ErrorText,
  Segmented,
  Select,
  Slider,
  TextField,
} from '@/components/ui/controls';
import {FormRow} from '@/components/ui/form-row';
import {
  ErrorView,
  LoadingView,
  ScreenBody,
  ScreenHeader,
} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Spacing} from '@/constants/theme';
import {createPracticeSession} from '@/data/practice';
import {
  getActiveVersion,
  listAccompanimentParts,
  listScoreParts,
  listUserScores,
  loadPartNotation,
} from '@/data/scores';
import {
  toAccompanimentSnapshot,
  toRangeSnapshot,
  type RangeMode,
} from '@/data/snapshots';
import {useAsync} from '@/hooks/use-async';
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

export default function PracticeSetupScreen() {
  const user = useCurrentUser();
  const params = useLocalSearchParams<{
    scoreId?: string;
    start?: string;
    end?: string;
  }>();

  const scores = useAsync(`scores|${user.userId}`, () =>
    listUserScores(user.userId),
  );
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

  // TODO(needs confirmation: plan.md 5.1 #4): which part is "mine" is not stored anywhere;
  // the first part is the default.
  const [pickedPartId, setPickedPartId] = useState<string | undefined>();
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
  const defaultBpm = useMemo(() => {
    for (const element of notation.data?.elements ?? []) {
      const tempo = tempoMarking(element);
      if (tempo) return tempo.bpm;
    }
    return BPM_FALLBACK;
  }, [notation.data]);

  const fromParams = Boolean(params.start || params.end);
  const [rangeMode, setRangeMode] = useState<RangeMode>(
    fromParams ? 'MEASURES' : 'ALL',
  );
  const [startText, setStartText] = useState(params.start ?? '');
  const [endText, setEndText] = useState(params.end ?? '');
  const [letter, setLetter] = useState<string | undefined>();
  const [loop, setLoop] = useState(fromParams);
  const [bpmValue, setBpmValue] = useState<number | null>(null);
  const bpm = bpmValue ?? defaultBpm;
  const [bpmText, setBpmText] = useState<string | null>(null);
  const [accompanimentOn, setAccompanimentOn] = useState(false);
  const [mutedIds, setMutedIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (scores.loading || (scoreId && base.loading && !base.data)) {
    return (
      <>
        <ScreenHeader
          title="연습 설정"
          onBack={router.canGoBack() ? router.back : undefined}
        />
        <LoadingView />
      </>
    );
  }
  if (scores.error || base.error) {
    return (
      <>
        <ScreenHeader title="연습 설정" />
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
        <ScreenHeader title="연습 설정" />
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

  const start = async () => {
    if (submitting || !partId) return;
    const range = resolveRange();
    if (typeof range === 'string') {
      setError(range);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const sessionId = uuidv7();
      await createPracticeSession(user.userId, {
        sessionId,
        versionId: version.versionId,
        scorePartId: partId,
        rangeSnapshot: toRangeSnapshot({
          mode: rangeMode,
          startMeasureId: range.start,
          endMeasureId: range.end,
          letter: rangeMode === 'LETTER' ? letter : undefined,
          loop,
        }),
        bpm,
        // TODO(needs confirmation: plan.md 5.1 #9, PRAC-007, DEC-12): judgment strictness
        // levels are not decided, so nothing is sent.
        judgmentSnapshot: {},
        accompanimentSnapshot: toAccompanimentSnapshot({
          enabled: accompanimentOn,
          accompanimentIds: accompanimentOn
            ? otherAccompaniments
                .filter(
                  a =>
                    a.availabilityStatus === 'AVAILABLE' &&
                    !mutedIds.has(a.accompanimentId),
                )
                .map(a => a.accompanimentId)
            : [],
        }),
        startedAt: nowIso(),
      });
      setSubmitting(false);
      router.push(Routes.practiceRun(sessionId));
    } catch (e) {
      setError(errorMessage(e));
      setSubmitting(false);
    }
  };

  const commitBpmText = () => {
    if (bpmText === null) return;
    const parsed = Number.parseInt(bpmText, 10);
    if (Number.isFinite(parsed)) {
      setBpmValue(Math.min(BPM_MAX, Math.max(BPM_MIN, parsed)));
    }
    setBpmText(null);
  };

  return (
    <View style={styles.flex}>
      <ScreenHeader
        title="연습 설정"
        onBack={router.canGoBack() ? router.back : undefined}
      />
      <ScreenBody style={styles.body}>
        <View style={styles.scoreHeader}>
          <ScoreThumbnail
            title={score.title}
            versionId={version.versionId}
            scorePartId={partId}
            width={86}
          />
          <View style={styles.scoreInfo}>
            <AppText variant="heading">
              {score.title} · {part?.partName ?? ''}
            </AppText>
            {/* Decision #2: versions are "updates", not numbered history. */}
            <Chip label="최신 악보" />
            {scores.data && scores.data.length > 1 ? (
              <Select
                options={scores.data.map(s => ({
                  value: s.scoreId,
                  label: s.title,
                }))}
                value={scoreId}
                onChange={value => {
                  setPickedScoreId(value);
                  setPickedPartId(undefined);
                  setBpmValue(null);
                  setLetter(undefined);
                }}
                style={styles.scoreSelect}
              />
            ) : null}
          </View>
        </View>

        <View>
          <FormRow label="연습 유형">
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
          </FormRow>

          <FormRow label="내 파트">
            <Select
              options={parts.map(p => ({
                value: p.scorePartId,
                label: p.partName,
              }))}
              value={partId}
              onChange={value => {
                setPickedPartId(value);
                setLetter(undefined);
              }}
              style={styles.select}
            />
          </FormRow>

          <FormRow label="연습 범위">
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
                <AppText variant="caption">시작 마디</AppText>
                <TextField
                  value={startText}
                  onChangeText={setStartText}
                  keyboardType="number-pad"
                  placeholder={measures[0]?.displayNumber}
                  containerStyle={styles.numberField}
                  accessibilityLabel="시작 마디"
                />
                <AppText variant="caption">끝 마디</AppText>
                <TextField
                  value={endText}
                  onChangeText={setEndText}
                  keyboardType="number-pad"
                  placeholder={measures[measures.length - 1]?.displayNumber}
                  containerStyle={styles.numberField}
                  accessibilityLabel="끝 마디"
                />
              </View>
            ) : null}
            {rangeMode === 'LETTER' ? (
              <Segmented
                options={sections.map(s => ({
                  value: s.letter,
                  label: `${s.letter} (${s.measure.displayNumber}마디~)`,
                }))}
                value={letter ?? ''}
                onChange={setLetter}
              />
            ) : null}
          </FormRow>

          <FormRow label="구간 반복">
            <Switch
              value={loop}
              onValueChange={setLoop}
              trackColor={{true: Colors.primary}}
              accessibilityLabel="구간 반복"
            />
          </FormRow>

          <FormRow label="BPM">
            <View style={styles.inline}>
              <TextField
                value={bpmText ?? String(bpm)}
                onChangeText={setBpmText}
                onBlur={commitBpmText}
                onSubmitEditing={commitBpmText}
                keyboardType="number-pad"
                containerStyle={styles.numberField}
                accessibilityLabel="BPM"
              />
              <Slider
                min={BPM_MIN}
                max={BPM_MAX}
                value={bpm}
                onChange={value => {
                  setBpmValue(value);
                  setBpmText(null);
                }}
                accessibilityLabel="BPM 조절"
              />
            </View>
          </FormRow>

          <FormRow label="반주">
            <Segmented
              options={[
                {value: 'off', label: '무반주'},
                {value: 'on', label: '반주 사용'},
              ]}
              value={accompanimentOn ? 'on' : 'off'}
              onChange={value => setAccompanimentOn(value === 'on')}
            />
            <AppText variant="caption">
              {accompanimentOn
                ? '켜 둔 파트의 반주가 함께 나와요.'
                : '반주 음원 없이 연습해요.'}
            </AppText>
            {otherAccompaniments.map(a => {
              const available = a.availabilityStatus === 'AVAILABLE';
              const on = available && !mutedIds.has(a.accompanimentId);
              return (
                <View key={a.accompanimentId} style={styles.accRow}>
                  <AppText muted={!accompanimentOn || !available}>
                    {partName(a.scorePartId)}
                  </AppText>
                  <View style={styles.inline}>
                    {/* TODO(needs confirmation: plan.md 5.1 #12, ACC-005): how to show
                        PENDING accompaniment is not decided. */}
                    {!available ? (
                      <AppText variant="caption">
                        {a.availabilityStatus === 'PENDING'
                          ? '음원 준비 중'
                          : '음원 없음'}
                      </AppText>
                    ) : null}
                    <Switch
                      value={accompanimentOn && on}
                      disabled={!accompanimentOn || !available}
                      onValueChange={value =>
                        setMutedIds(prev => {
                          const next = new Set(prev);
                          if (value) next.delete(a.accompanimentId);
                          else next.add(a.accompanimentId);
                          return next;
                        })
                      }
                      trackColor={{true: Colors.primary}}
                      accessibilityLabel={`${partName(a.scorePartId)} 반주`}
                    />
                  </View>
                </View>
              );
            })}
          </FormRow>

          <FormRow label="마이크">
            <View style={styles.inline}>
              <Chip label="시연 모드" />
              <AppText variant="caption">
                마이크 대신 판정을 시뮬레이션해요.
              </AppText>
            </View>
          </FormRow>
        </View>
        {notation.data ? (
          <AppText variant="caption">
            {tempoText(notation.data.elements) ?? ''}
          </AppText>
        ) : null}
        <ErrorText message={error} />
      </ScreenBody>
      <View style={styles.footer}>
        <Button
          label="연습 시작"
          variant="primary"
          size="lg"
          onPress={start}
          loading={submitting}
          disabled={!notation.data}
          style={styles.footerButton}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  body: {gap: Spacing.lg},
  scoreHeader: {flexDirection: 'row', gap: Spacing.lg, alignItems: 'center'},
  scoreInfo: {flex: 1, gap: Spacing.sm},
  scoreSelect: {maxWidth: 260},
  select: {maxWidth: 260},
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  numberField: {width: 76},
  accRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    maxWidth: 400,
  },
  footer: {
    padding: Spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
    backgroundColor: Colors.background,
  },
  footerButton: {width: '100%', maxWidth: 760, alignSelf: 'center'},
});
