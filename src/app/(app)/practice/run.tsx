import {router, useLocalSearchParams} from 'expo-router';
import {useEffect, useMemo, useRef, useState} from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  useTapGesture,
} from 'react-native-gesture-handler';

import type {Schemas} from '@/api/client';
import {errorMessage} from '@/api/errors';
import {StrokeLayer} from '@/components/editor/stroke-layer';
import {MemoLayer} from '@/components/score/memo-layer';
import {NoteFilterMenu} from '@/components/score/note-filter';
import {
  JudgmentMarks,
  type JudgedNote,
} from '@/components/score/original-marks';
import {
  DEFAULT_SHEET_ASPECT,
  OriginalSheet,
  type SheetSize,
} from '@/components/score/original-sheet';
import {PageIndicator, usePageSwipe} from '@/components/score/page-pager';
import type {MeasureBadge, NoteMark} from '@/components/score/staff-system';
import {useShell} from '@/components/shell/app-shell';
import {Button} from '@/components/ui/button';
import {
  ErrorText,
  Segmented,
  TextField,
  ToggleChip,
} from '@/components/ui/controls';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import {Icon, type IconName} from '@/components/ui/icon';
import {Dialog, ErrorView, LoadingView} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {buildTrack} from '@/audio/accompaniment';
import {noiseFloorOf} from '@/audio/frames';
import {useAccompaniment} from '@/audio/use-accompaniment';
import {useMicrophone, type MicStatus} from '@/audio/use-microphone';
import {Routes} from '@/constants/routes';
import {Colors, JudgmentColors, Radius, Spacing} from '@/constants/theme';
import {listAnnotations} from '@/data/editor';
import {
  createPracticeRun,
  endPracticeSession,
  getPracticeSession,
} from '@/data/practice';
import {
  getScore,
  getScorePart,
  getVersion,
  listAccompanimentParts,
  listScoreFiles,
  listScoreParts,
  loadPartNotation,
  loadPartPages,
} from '@/data/scores';
import {parseRangeSnapshot, toRangeSnapshot} from '@/data/snapshots';
import {useAsync} from '@/hooks/use-async';
import {
  BEATS_PER_MEASURE,
  type MeasureSpan,
  usePracticeClock,
} from '@/hooks/use-practice-clock';
import {nowIso} from '@/lib/format';
import {
  hasBothNoteKinds,
  type NoteFilter,
  onPart,
  onSheet,
  passesNoteFilter,
  readMemo,
  readStroke,
  type Memo,
  type Stroke,
} from '@/score/annotations';
import {analyzeMeasure, SIMULATED_ANALYZER} from '@/score/analyzer';
import {noteMarksFor, statusBadgeFor} from '@/score/judgment';
import {
  elementsByMeasure,
  dynamicBefore,
  isRestMeasure,
  letterSections,
  sectionLetterAt,
  sortByPlayOrder,
} from '@/score/notation';
import {
  elementCenter,
  rowGap,
  screenBoxes,
  staffRows,
} from '@/score/original-geometry';
import {
  measureBoxes,
  otherPartsPages,
  sheetIndexOf,
  sheetsOfPart,
  type MeasureBox,
  type Sheet,
} from '@/score/sheets';

type FeedbackRequest = Schemas['ComprehensiveFeedbackCreateRequest'];

async function loadPractice(sessionId: string) {
  const session = await getPracticeSession(sessionId);
  const version = await getVersion(session.versionId);
  const [score, part, parts, notation, accompaniments, files, annotations] =
    await Promise.all([
      getScore(version.scoreId),
      getScorePart(session.scorePartId),
      listScoreParts(version.scoreId),
      loadPartNotation(session.versionId, session.scorePartId),
      listAccompanimentParts(session.versionId),
      // The uploaded pages practice is shown on, with the notes written over them.
      listScoreFiles(session.versionId),
      // Practice goes on without notes when they cannot be read.
      listAnnotations(session.versionId).catch(() => []),
    ]);
  const partPages = await loadPartPages(session.versionId, parts).catch(
    () => ({}),
  );
  // Notes of the chosen accompaniment parts, played by the app (see audio/accompaniment.ts).
  const chosen = readAccompanimentIds(session.accompanimentSnapshot);
  const accompanimentNotation = await Promise.all(
    accompaniments
      .filter(
        a =>
          chosen.includes(a.accompanimentId) &&
          a.scorePartId !== session.scorePartId,
      )
      .map(async a => ({
        accompanimentId: a.accompanimentId,
        ...(await loadPartNotation(session.versionId, a.scorePartId)),
      })),
  );
  return {
    session,
    version,
    score,
    part,
    parts,
    notation,
    accompaniments,
    accompanimentNotation,
    files,
    annotations,
    partPages,
  };
}

/** The wall-clock time of a performance.now() reading (the clock's spans use the latter). */
function wallClockAt(perfMs: number): Date {
  return new Date(Date.now() - (performance.now() - perfMs));
}

/** How long a count-in click rings in the microphone after its beat. */
const CLICK_RING_MS = 150;

export default function PracticeRunScreen() {
  const {sessionId} = useLocalSearchParams<{sessionId: string}>();
  const {data, error, loading, reload} = useAsync(
    sessionId ? `run|${sessionId}` : null,
    () => loadPractice(sessionId ?? ''),
  );

  if (loading) return <LoadingView />;
  if (error || !data) {
    return (
      <ErrorView
        message={errorMessage(error ?? new Error('missing session'))}
        onRetry={reload}
      />
    );
  }
  return <PracticeRun {...data} />;
}

function PracticeRun({
  session,
  score,
  part,
  parts,
  notation,
  accompaniments,
  accompanimentNotation,
  files,
  annotations,
  partPages,
}: Awaited<ReturnType<typeof loadPractice>>) {
  const {wide, fullscreen, setFullscreen} = useShell();
  // The room the page has, between the header and the page buttons.
  const [room, setRoom] = useState({width: 0, height: 0});
  // Leave fullscreen when the practice screen goes away.
  useEffect(() => () => setFullscreen(false), [setFullscreen]);
  // TODO(needs confirmation: api-spec E-12): if the app is killed, the session stays
  // IN_PROGRESS until the server closes it; end(ABORTED) on the next launch is not sent yet.

  const byMeasure = useMemo(
    () => elementsByMeasure(notation.elements),
    [notation.elements],
  );
  const sections = useMemo(
    () => letterSections(notation.measures, byMeasure),
    [notation.measures, byMeasure],
  );
  const range = parseRangeSnapshot(session.rangeSnapshot);

  // Measures to play: the range in play order, without excluded measures.
  const playList = useMemo(() => {
    const ordered = sortByPlayOrder(notation.measures);
    const startOrder =
      ordered.find(m => m.measureId === range?.startMeasureId)?.playOrder ??
      ordered[0]?.playOrder ??
      0;
    const endOrder =
      ordered.find(m => m.measureId === range?.endMeasureId)?.playOrder ??
      ordered[ordered.length - 1]?.playOrder ??
      0;
    return ordered.filter(
      m =>
        m.playOrder >= startOrder && m.playOrder <= endOrder && !m.isExcluded,
    );
  }, [notation.measures, range?.startMeasureId, range?.endMeasureId]);

  // The uploaded pages of the part, as in the viewer and the editor: practice marks and the
  // notes are drawn over them.
  const sheets = useMemo(
    () =>
      sheetsOfPart(
        files,
        notation.measures,
        otherPartsPages(partPages, session.scorePartId),
      ),
    [files, notation.measures, partPages, session.scorePartId],
  );
  const boxes = useMemo(
    () => measureBoxes(notation.measures),
    [notation.measures],
  );
  const [sheetSizes, setSheetSizes] = useState<Record<string, SheetSize>>({});
  // 필기 ▾ as in the score viewer: shared notes and my own (내 메모), or one kind, or none.
  // Every practice starts with 모두 보기 (user decision 2026-12-29).
  const [noteFilter, setNoteFilter] = useState<NoteFilter>('ALL');
  const shownNotes = useMemo(
    () => annotations.filter(a => passesNoteFilter(a, noteFilter)),
    [annotations, noteFilter],
  );
  // On this part's pages.
  const strokes = useMemo(
    () =>
      shownNotes
        .map(readStroke)
        .filter(
          (s): s is Stroke =>
            s !== null &&
            s.fileOrder !== undefined &&
            onPart(s, session.scorePartId),
        ),
    [shownNotes, session.scorePartId],
  );
  const memos = useMemo(() => {
    const ids = new Set(notation.measures.map(m => m.measureId));
    return shownNotes
      .filter(a => a.measureId && ids.has(a.measureId))
      .map(readMemo)
      .filter((m): m is Memo => m?.at?.fileOrder !== undefined);
  }, [shownNotes, notation.measures]);

  const [badges, setBadges] = useState<Record<string, MeasureBadge>>({});
  const [noteMarks, setNoteMarks] = useState<Record<string, NoteMark>>({});
  const [lastStatus, setLastStatus] = useState<string | null>(null);
  const currentRunFeedbacks = useRef<FeedbackRequest[]>([]);
  const runStartedAt = useRef<Date | null>(null);
  const savedRuns = useRef(new Set<number>());
  const pendingSaves = useRef<Promise<unknown>[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const mic = useMicrophone();
  const noiseFloor = useRef(0);

  const saveRun = (
    runNumber: number,
    feedbacks: FeedbackRequest[],
    startedAt: Date,
    endedAt: Date,
  ) => {
    // A run counts even without judgments: practice time is recorded (HIST).
    if (savedRuns.current.has(runNumber)) return;
    savedRuns.current.add(runNumber);
    const promise = createPracticeRun(session.sessionId, {
      runNumber,
      rangeSnapshot: toRangeSnapshot(
        range ?? {
          mode: 'ALL',
          startMeasureId: playList[0]?.measureId ?? '',
          endMeasureId: playList[playList.length - 1]?.measureId ?? '',
          loop: false,
          startDisplayNumber: playList[0]?.displayNumber,
          endDisplayNumber: playList[playList.length - 1]?.displayNumber,
        },
      ),
      startedAt: startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
      comprehensiveFeedbacks: feedbacks,
    }).catch((e: unknown) => {
      savedRuns.current.delete(runNumber);
      setSaveError(`${runNumber}회차를 저장하지 못했어요. ${errorMessage(e)}`);
    });
    pendingSaves.current.push(promise);
  };

  /**
   * Judges one measure (or the played part of it, when the practice ends midway), keeps the
   * result for the run, and marks the score.
   */
  const judgeMeasure = (
    index: number,
    runNumber: number,
    span: MeasureSpan,
    partial = false,
  ) => {
    const measure = playList[index];
    if (!measure) return;
    const beatMs = 60_000 / Math.max(1, session.bpm);
    const all = byMeasure.get(measure.measureId) ?? [];
    // Midway: only the notes that had finished sounding when the practice stopped.
    const elements = partial
      ? all.filter(
          e =>
            (e.beatOffset + e.duration) * beatMs <= span.endMs - span.startMs,
        )
      : all;
    if (partial && !elements.some(e => e.elementType === 'NOTE')) return;
    const previous = playList[index - 1];
    const previousElements = previous
      ? (byMeasure.get(previous.measureId) ?? [])
      : [];
    const results = analyzeMeasure({
      measure,
      elements,
      runNumber,
      previousWasRest: previous ? isRestMeasure(previousElements) : false,
      previous: previous
        ? {measure: previous, elements: previousElements}
        : null,
      dynamicBefore: dynamicBefore(playList, byMeasure, index),
      span,
      beatMs,
      // Frames around the measure: early and late starts land just outside it, and the
      // measure before is needed for the end of its last note and the level before a mark.
      microphone:
        mic.status === 'listening'
          ? {
              frames: mic.framesBetween(
                span.startMs - beatMs * BEATS_PER_MEASURE,
                span.endMs + 400,
              ),
              noiseFloor: noiseFloor.current,
            }
          : null,
    });
    currentRunFeedbacks.current.push(...results);
    // A new loop starts clean; marks of the finished run stay until then.
    const fresh = index === 0;
    const marks = noteMarksFor(results);
    setNoteMarks(prev => ({...(fresh ? {} : prev), ...marks}));
    const badge = statusBadgeFor(results);
    setBadges(prev => {
      const next = fresh ? {} : {...prev};
      if (badge) next[measure.measureId] = badge;
      return next;
    });
    setLastStatus(
      results.some(r => r.judgmentStatus === 'DEFERRED')
        ? '잡음이 많아 일부 판정 보류 중'
        : results.some(r => r.judgmentStatus === 'UNSUPPORTED')
          ? '이 구간은 판정을 지원하지 않아요'
          : null,
    );
  };

  const loop = range?.loop ?? false;
  const clock = usePracticeClock({
    measureCount: playList.length,
    bpm: session.bpm,
    loop,
    callbacks: {
      onCountInDone: (startMs, endMs) => {
        // The run starts with its first measure, so stopping early still saves it.
        runStartedAt.current = wallClockAt(endMs);
        // The player waits during the count-in: its quietest frames are the room's level.
        // The clicks come out of the speaker too, so the moments right after each beat are
        // left out.
        if (mic.status === 'listening') {
          const beatMs = 60_000 / Math.max(1, session.bpm);
          const quiet = mic
            .framesBetween(startMs, endMs)
            .filter(f => (f.t - startMs) % beatMs > CLICK_RING_MS);
          noiseFloor.current = noiseFloorOf(quiet);
        }
      },
      onMeasureDone: (index, runNumber, span) => {
        // A jump during the count-in skips onCountInDone: the run began with this measure,
        // not when it ended.
        if (!runStartedAt.current)
          runStartedAt.current = wallClockAt(span.startMs);
        judgeMeasure(index, runNumber, span);
      },
      onRunFinished: (runNumber, startedAt, endedAt) => {
        saveRun(runNumber, currentRunFeedbacks.current, startedAt, endedAt);
        currentRunFeedbacks.current = [];
        // In a loop the next run begins right away.
        runStartedAt.current = loop ? endedAt : null;
      },
      onRunRestarted: () => {
        currentRunFeedbacks.current = [];
        runStartedAt.current = null;
        setBadges({});
        setNoteMarks({});
      },
    },
  });
  const {state} = clock;

  // Accompaniment follows the clock; the mixer turns parts on and off without moving the time.
  // Off at first: through a speaker it reaches the microphone and can pass for the player.
  const tracks = useMemo(
    () =>
      accompanimentNotation.map(a =>
        buildTrack(a.accompanimentId, playList, a.measures, a.elements),
      ),
    [accompanimentNotation, playList],
  );
  const [playing, setPlaying] = useState<ReadonlySet<string>>(new Set());
  const otherAccompaniments = accompaniments.filter(
    a => a.scorePartId !== session.scorePartId,
  );
  const chosenIds = readAccompanimentIds(session.accompanimentSnapshot);
  const mixable = otherAccompaniments.filter(a =>
    chosenIds.includes(a.accompanimentId),
  );
  const enabledIds = useMemo(
    () => new Set(tracks.map(t => t.id).filter(id => playing.has(id))),
    [tracks, playing],
  );
  const accompaniment = useAccompaniment({
    timeline: clock.timeline,
    tracks,
    enabledIds,
  });

  const current = playList[state.index];
  const first = playList[0];
  const currentLetter = current ? sectionLetterAt(current, sections) : null;

  // Rest run around the current measure: "쉼 12마디 중 8마디 남음".
  const rest = useMemo(() => {
    if (!current) return null;
    const isRest = (i: number) =>
      isRestMeasure(byMeasure.get(playList[i]?.measureId ?? '') ?? []);
    if (!isRest(state.index)) return null;
    let first = state.index;
    while (first > 0 && isRest(first - 1)) first -= 1;
    let last = state.index;
    while (last < playList.length - 1 && isRest(last + 1)) last += 1;
    return {
      total: last - first + 1,
      left: last - state.index + 1,
      entryMeasureId: playList[last + 1]?.measureId ?? null,
    };
  }, [current, byMeasure, playList, state.index]);

  const running = state.status === 'playing' || state.status === 'countIn';
  // Short status under the page; the entry countdown has its own card on the score.
  const headline = (() => {
    switch (state.status) {
      case 'ready':
        return '화면이나 재생 버튼을 누르면 예비박 후 시작해요';
      case 'countIn':
        return state.countInMeasuresLeft > 1 ? '곧 시작해요. 준비하세요' : null;
      case 'paused':
        return null;
      case 'finished':
        return '끝까지 연주했어요';
      case 'playing':
        return state.runNumber > 1 ? `${state.runNumber}회차` : null;
    }
  })();
  // Fixed card on the score that counts down only close to an entry, and goes away once
  // the entry measure starts. No card when the range ends inside the rest.
  const entryIn =
    (state.status === 'playing' || state.status === 'paused') &&
    rest?.entryMeasureId &&
    rest.left <= ENTRY_CUE_MEASURES
      ? rest.left
      : null;

  // The page turns by itself to the one holding the measure being played. A measure with no
  // place on the originals (-1) keeps the page it was on, rather than jumping to the first.
  const playedPage = current
    ? sheetIndexOf(sheets, current)
    : first
      ? sheetIndexOf(sheets, first)
      : 0;
  const [lastPlayedPage, setLastPlayedPage] = useState(0);
  if (playedPage >= 0 && playedPage !== lastPlayedPage) {
    setLastPlayedPage(playedPage);
  }
  const autoPage = playedPage >= 0 ? playedPage : lastPlayedPage;
  const [manualPage, setManualPage] = useState<{
    page: number;
    anchor: number;
  } | null>(null);
  const page =
    manualPage && manualPage.anchor === autoPage ? manualPage.page : autoPage;
  const pageCount = sheets.length;

  const [jumpOpen, setJumpOpen] = useState(false);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);

  const ended = useRef(false);
  // Saves the run in progress (even partly played), then closes the session.
  const closeSession = async () => {
    if (runStartedAt.current) {
      saveRun(
        state.runNumber,
        currentRunFeedbacks.current,
        runStartedAt.current,
        new Date(),
      );
      runStartedAt.current = null;
    }
    await Promise.all(pendingSaves.current);
    const ranAny = savedRuns.current.size > 0;
    ended.current = true;
    try {
      return await endPracticeSession(session.sessionId, {
        status: ranAny ? 'ENDED' : 'ABORTED',
        endedAt: nowIso(),
      });
    } catch (e) {
      ended.current = false;
      throw e;
    }
  };
  const closeRef = useRef(closeSession);
  useEffect(() => {
    closeRef.current = closeSession;
  });
  // Leaving the screen without "종료" (back, another tab) still closes the session.
  useEffect(
    () => () => {
      if (!ended.current) closeRef.current().catch(() => {});
    },
    [],
  );

  // "종료" sits in the same row as play: while playing it asks first (#37).
  const [confirmEnd, setConfirmEnd] = useState(false);
  const askToFinish = () => {
    if (state.status === 'playing' || state.status === 'countIn') {
      clock.pause();
      setConfirmEnd(true);
    } else {
      void finish();
    }
  };

  const finish = async () => {
    if (ending) return;
    // Judge the notes already played in the unfinished measure before stopping the clock.
    const partial = clock.currentMeasure();
    clock.pause();
    if (partial && !runStartedAt.current) {
      runStartedAt.current = wallClockAt(partial.span.startMs);
    }
    if (partial && runStartedAt.current) {
      judgeMeasure(partial.index, partial.runNumber, partial.span, true);
    }
    setEnding(true);
    setEndError(null);
    try {
      await closeSession();
      // Always the result: it shows what was played, or that nothing was recorded.
      router.replace(Routes.practiceResult(session.sessionId));
    } catch (e) {
      setEndError(errorMessage(e));
      setEnding(false);
    }
  };

  // Played to the end (no loop): close the session and show the result.
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });
  useEffect(() => {
    if (state.status === 'finished') void finishRef.current();
  }, [state.status]);

  // The microphone opens on the first tap (browsers allow audio only from a gesture). The
  // count-in waits for the permission answer so it is not spent on the prompt.
  const withMicrophone = async (begin: () => void) => {
    // Sound must also be unlocked inside the tap, before anything is awaited.
    accompaniment.start();
    if (mic.status === 'idle' || mic.status === 'error') await mic.start();
    begin();
  };
  const togglePlay = () => {
    if (running) clock.pause();
    else void withMicrophone(clock.play);
  };
  const restartRun = () => void withMicrophone(clock.restart);
  const turnPage = (delta: number) => {
    const target = page + delta;
    if (target < 0 || target >= pageCount) return;
    setManualPage({page: target, anchor: autoPage});
  };
  const jumpToIndex = (index: number) => {
    if (index < 0 || index >= playList.length) return;
    clock.jumpTo(index);
    setManualPage(null);
  };

  // Gestures run on the JS thread and read the latest handlers through a ref.
  const handlers = useRef({togglePlay, turnPage});
  useEffect(() => {
    handlers.current = {togglePlay, turnPage};
  });
  const tap = useTapGesture({
    runOnJS: true,
    maxDistance: 12,
    onActivate: () => handlers.current.togglePlay(),
  });
  const swipe = usePageSwipe(delta => handlers.current.turnPage(delta));
  const scoreGesture = useExclusiveGestures(swipe, tap);

  const last = playList[playList.length - 1];
  const rangeText =
    first && last ? `${first.displayNumber}–${last.displayNumber}마디` : '';
  const micNotice = microphoneNotice(mic.status, state.status !== 'ready');
  // Practicing without judgment is shown as a banner; the caption line was easy to miss.
  const micFailed =
    mic.status === 'denied' ||
    mic.status === 'error' ||
    (mic.status === 'unsupported' && micNotice !== null);
  const notice =
    saveError ?? (micFailed ? null : micNotice) ?? lastStatus ?? headline;
  const judging = SIMULATED_ANALYZER || mic.status === 'listening';

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <AppText style={styles.title} numberOfLines={1}>
            {score.title}
          </AppText>
          <AppText variant="caption" numberOfLines={1}>
            {[part.partName, rangeText, range?.loop ? '반복' : null]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
        </View>
        <View style={styles.headerRight}>
          {wide && judging ? <Legend /> : null}
          <AppText style={styles.position}>
            {current ? `${current.displayNumber}마디` : ''}
            {currentLetter ? ` · ${currentLetter}` : ''}
          </AppText>
          {/* TODO(needs confirmation: plan.md 5.1 #13 #14): "자동 다음 악장", "무음 감지 시
              멈춤", and "새 버전 있음" chips are not in the requirements/API, so they are
              omitted. */}
          {annotations.length > 0 ? (
            <NoteFilterMenu
              value={noteFilter}
              onChange={setNoteFilter}
              bothKinds={hasBothNoteKinds(annotations)}
            />
          ) : null}
          <IconButton
            name={fullscreen ? 'shrink' : 'expand'}
            label={fullscreen ? '전체화면 끄기' : '전체화면'}
            onPress={() => setFullscreen(!fullscreen)}
          />
        </View>
      </View>

      <View style={styles.scoreArea}>
        <GestureDetector gesture={scoreGesture}>
          <View
            style={styles.gestureArea}
            onLayout={(event: LayoutChangeEvent) =>
              setRoom({
                width: event.nativeEvent.layout.width,
                height: event.nativeEvent.layout.height,
              })
            }
            accessibilityHint="화면을 누르면 재생하거나 멈추고, 옆으로 밀면 쪽을 넘겨요"
          >
            {room.width > 0 && sheets[page] ? (
              <PracticeSheet
                sheet={sheets[page]}
                label={`원본 ${page + 1}쪽`}
                room={room}
                size={sheetSizes[sheets[page].key]}
                onSize={size =>
                  setSheetSizes(prev => {
                    const key = sheets[page].key;
                    return prev[key]?.width === size.width &&
                      prev[key]?.height === size.height
                      ? prev
                      : {...prev, [key]: size};
                  })
                }
                boxes={boxes}
                elements={notation.elements}
                strokes={strokes}
                memos={memos}
                highlightMeasureId={
                  state.status === 'ready' ? null : (current?.measureId ?? null)
                }
                playhead={state.status === 'countIn' ? null : state.progress}
                badges={badges}
                noteMarks={noteMarks}
              />
            ) : room.width > 0 ? (
              <AppText variant="caption" style={styles.noPages}>
                {/* TODO(needs confirmation: ORCHI-Backend PDF page images): PDF scores
                    are practiced on the original once each page comes as an image. */}
                원본 악보 사진이 없어 악보를 보여 줄 수 없어요.
              </AppText>
            ) : null}
          </View>
        </GestureDetector>
        {state.status === 'countIn' && state.countInMeasuresLeft === 1 ? (
          // Only the measure right before the start counts down: 4, 3, 2, 1.
          <View
            style={[styles.entryCard, styles.countInCard]}
            pointerEvents="none"
            accessibilityLiveRegion="polite"
            accessibilityLabel={`시작까지 ${BEATS_PER_MEASURE - state.beat}박`}
          >
            <AppText style={styles.countInLabel}>시작까지</AppText>
            <AppText style={styles.countInCount}>
              {BEATS_PER_MEASURE - state.beat}
            </AppText>
            <AppText style={styles.countInLabel}>박</AppText>
          </View>
        ) : entryIn !== null ? (
          <View
            style={styles.entryCard}
            pointerEvents="none"
            accessibilityLiveRegion="polite"
            accessibilityLabel={`입장까지 ${entryIn}마디`}
          >
            <AppText style={styles.entryLabel}>입장까지</AppText>
            <AppText style={styles.entryCount}>{entryIn}</AppText>
            <AppText style={styles.entryLabel}>마디</AppText>
          </View>
        ) : null}
        <PageIndicator page={page} pageCount={pageCount} onTurn={turnPage} />
        {micFailed && micNotice ? (
          <View style={styles.micWarning} accessibilityRole="alert">
            <AppText style={styles.micWarningText}>{micNotice}</AppText>
          </View>
        ) : null}
        {judging && enabledIds.size > 0 && accompaniment.supported ? (
          <View style={styles.earphone} accessibilityRole="alert">
            <AppText style={styles.earphoneText}>
              반주가 켜져 있어요. 이어폰을 써 주세요. 스피커로 들으면 반주
              소리가 내 연주로 판정될 수 있어요.
            </AppText>
          </View>
        ) : null}
        <View style={styles.notice}>
          {notice ? (
            <AppText variant="caption" accessibilityLiveRegion="polite">
              {notice}
            </AppText>
          ) : null}
          <ErrorText message={endError} />
        </View>
      </View>

      <View style={[styles.footer, !wide && styles.footerNarrow]}>
        <View style={[styles.footerSide, !wide && styles.footerSideNarrow]}>
          <View
            style={styles.tempo}
            accessibilityLabel={`빠르기 ${session.bpm}`}
          >
            <AppText style={styles.tempoNote}>♩ =</AppText>
            <AppText style={styles.tempoValue}>{session.bpm}</AppText>
          </View>
          <Button
            label="이동"
            onPress={() => {
              clock.pause();
              setJumpOpen(true);
            }}
            accessibilityLabel="마디·레터 이동"
          />
        </View>
        <View style={styles.transport}>
          <IconButton
            name="start"
            label="처음으로"
            outlined
            size={52}
            onPress={restartRun}
          />
          <IconButton
            name="prev"
            label="이전 마디"
            outlined
            size={52}
            disabled={state.index <= 0}
            onPress={() => jumpToIndex(state.index - 1)}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              running
                ? '일시정지'
                : state.status === 'finished'
                  ? '다시 재생'
                  : '재생'
            }
            onPress={togglePlay}
            style={({pressed}) => [styles.play, pressed && styles.pressed]}
          >
            <Icon
              name={running ? 'pause' : 'play'}
              size={30}
              color={Colors.onPrimary}
            />
          </Pressable>
          <IconButton
            name="next"
            label="다음 마디"
            outlined
            size={52}
            disabled={state.index >= playList.length - 1}
            onPress={() => jumpToIndex(state.index + 1)}
          />
          <IconButton
            name="end"
            label="마지막 마디로"
            outlined
            size={52}
            disabled={state.index >= playList.length - 1}
            onPress={() => jumpToIndex(playList.length - 1)}
          />
        </View>
        <View
          style={[
            styles.footerSide,
            styles.footerRight,
            !wide && styles.footerSideNarrow,
          ]}
        >
          {/* Only accompaniments chosen in the setup can be played (#37). */}
          {mixable.length > 0 ? (
            <IconButton
              name="phones"
              label="반주 믹서"
              outlined
              onPress={() => setMixerOpen(true)}
            />
          ) : null}
          <Button label="종료" onPress={askToFinish} loading={ending} />
        </View>
      </View>

      {confirmEnd ? (
        <ConfirmDialog
          title="연습을 끝낼까요?"
          body="지금까지 연주한 부분까지 저장하고 결과를 보여 줘요. 계속하려면 취소한 뒤 재생을 누르세요."
          confirmLabel="종료"
          onClose={() => setConfirmEnd(false)}
          onConfirm={async () => {
            setConfirmEnd(false);
            await finish();
          }}
        />
      ) : null}
      <JumpDialog
        visible={jumpOpen}
        onClose={() => setJumpOpen(false)}
        sections={sections
          .filter(s => playList.some(m => m.measureId === s.measure.measureId))
          .map(s => ({letter: s.letter, measureId: s.measure.measureId}))}
        measures={playList}
        onJump={measureId => {
          jumpToIndex(playList.findIndex(m => m.measureId === measureId));
          setJumpOpen(false);
        }}
      />
      <MixerDialog
        visible={mixerOpen}
        onClose={() => setMixerOpen(false)}
        accompaniments={otherAccompaniments}
        selectedIds={readAccompanimentIds(session.accompanimentSnapshot)}
        playing={playing}
        onToggle={id =>
          setPlaying(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
          })
        }
        playable={accompaniment.supported}
        partName={id =>
          parts.find(p => p.scorePartId === id)?.partName ?? '파트'
        }
      />
    </View>
  );
}

/** Pixels a swipe must travel (or its speed) to turn the page. */
// The entry card shows up this many measures before an entry.
// TODO(needs confirmation: flow-12-live): how early to show the entry countdown.
const ENTRY_CUE_MEASURES = 4;

/** Microphone state worth telling the player; null when judging normally. */
function microphoneNotice(status: MicStatus, started: boolean): string | null {
  switch (status) {
    case 'requesting':
      return '마이크를 허용하면 연주를 판정해요';
    case 'denied':
      return '마이크 권한이 없어 판정 없이 연습해요. 브라우저 설정에서 마이크를 허용해 주세요';
    case 'error':
      return '마이크를 열지 못해 판정 없이 연습해요. 다시 재생하면 다시 시도해요';
    case 'unsupported':
      return started && !SIMULATED_ANALYZER
        ? '이 기기에서는 아직 연주 판정을 지원하지 않아요'
        : null;
    default:
      return null;
  }
}

function Legend() {
  return (
    <View style={styles.legend}>
      {(
        [
          ['pitch', '음정'],
          ['rhythm', '박자'],
          ['entry', '입장'],
        ] as const
      ).map(([kind, label]) => (
        <View key={kind} style={styles.legendItem}>
          <View
            style={[
              styles.legendSwatch,
              {backgroundColor: JudgmentColors[kind]},
            ]}
          />
          <AppText style={styles.legendText}>{label}</AppText>
        </View>
      ))}
    </View>
  );
}

function IconButton({
  name,
  label,
  onPress,
  disabled = false,
  outlined = false,
  size = 44,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  outlined?: boolean;
  size?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{disabled}}
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [
        styles.iconButton,
        {width: size, height: size},
        outlined && styles.iconButtonOutlined,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Icon name={name} />
    </Pressable>
  );
}

function readAccompanimentIds(snapshot: Record<string, unknown>): string[] {
  const ids = snapshot.accompanimentIds;
  return Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === 'string')
    : [];
}

function JumpDialog({
  visible,
  onClose,
  sections,
  measures,
  onJump,
}: {
  visible: boolean;
  onClose: () => void;
  sections: {letter: string; measureId: string}[];
  measures: Schemas['Measure'][];
  onJump: (measureId: string) => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const first = measures[0];
  const last = measures[measures.length - 1];
  const range =
    first && last ? `${first.displayNumber}–${last.displayNumber}마디` : null;
  return (
    <Dialog visible={visible} title="마디·레터 이동" onClose={onClose}>
      {range ? (
        <AppText variant="caption">{range} 안에서 이동할 수 있어요.</AppText>
      ) : null}
      {sections.length > 0 ? (
        <View style={styles.dialogSection}>
          <AppText variant="bodyBold">레터</AppText>
          <Segmented
            options={sections.map(s => ({value: s.measureId, label: s.letter}))}
            value=""
            onChange={onJump}
          />
        </View>
      ) : null}
      <View style={styles.dialogSection}>
        <AppText variant="bodyBold">마디 번호</AppText>
        <View style={styles.row}>
          <TextField
            value={text}
            onChangeText={setText}
            keyboardType="number-pad"
            containerStyle={styles.jumpField}
            accessibilityLabel="이동할 마디 번호"
            placeholder={first?.displayNumber}
          />
          <Button
            label="이동"
            onPress={() => {
              const target = measures.find(
                m => m.displayNumber === text.trim(),
              );
              if (!target) {
                setError(
                  range
                    ? `${range} 안의 마디 번호를 입력해 주세요.`
                    : '연습 범위 안의 마디 번호를 입력해 주세요.',
                );
                return;
              }
              setError(null);
              setText('');
              onJump(target.measureId);
            }}
          />
        </View>
        <ErrorText message={error} />
      </View>
    </Dialog>
  );
}

function MixerDialog({
  visible,
  onClose,
  accompaniments,
  selectedIds,
  partName,
  playing,
  onToggle,
  playable,
}: {
  visible: boolean;
  onClose: () => void;
  accompaniments: Schemas['AccompanimentPart'][];
  selectedIds: string[];
  partName: (scorePartId: string) => string;
  playing: ReadonlySet<string>;
  onToggle: (accompanimentId: string) => void;
  playable: boolean;
}) {
  return (
    <Dialog visible={visible} title="반주 믹서" onClose={onClose}>
      <AppText variant="caption">
        {!playable
          ? '이 기기에서는 아직 반주를 재생할 수 없어요. 웹에서 연습해 주세요.'
          : selectedIds.length === 0
            ? '연습 설정에서 고른 반주가 없어요.'
            : '반주는 꺼진 채로 시작해요. 켜고 끄면 바로 반영돼요. 스피커로 들으면 마이크에 반주가 섞여 판정이 틀릴 수 있으니 이어폰을 쓰세요.'}
      </AppText>
      <View style={styles.chips}>
        {accompaniments.map(a => {
          const selectable = selectedIds.includes(a.accompanimentId);
          return (
            <ToggleChip
              key={a.accompanimentId}
              accessibilityRole="checkbox"
              label={partName(a.scorePartId)}
              selected={selectable && playing.has(a.accompanimentId)}
              disabled={!selectable}
              onPress={() => onToggle(a.accompanimentId)}
            />
          );
        })}
      </View>
    </Dialog>
  );
}

/**
 * One page of the originals as large as the practice area allows without scrolling, with
 * the notes written on it and the practice marks over it.
 */
function PracticeSheet({
  sheet,
  label,
  room,
  size,
  onSize,
  boxes,
  elements,
  strokes,
  memos,
  highlightMeasureId,
  playhead,
  badges,
  noteMarks,
}: {
  sheet: Sheet;
  label: string;
  /** The space the page is fitted into. */
  room: {width: number; height: number};
  size: SheetSize | undefined;
  onSize: (size: SheetSize) => void;
  boxes: MeasureBox[];
  elements: Schemas['MusicElement'][];
  strokes: Stroke[];
  memos: Memo[];
  highlightMeasureId: string | null;
  playhead: number | null;
  badges: Record<string, MeasureBadge>;
  noteMarks: Record<string, NoteMark>;
}) {
  const aspect = size ? size.height / size.width : DEFAULT_SHEET_ASPECT;
  const width = Math.max(
    120,
    Math.min(
      room.width - Spacing.xl * 2,
      (room.height - Spacing.lg * 2) / aspect,
    ),
  );
  const scale = size ? width / size.width : null;
  const onPage = scale === null ? [] : screenBoxes(boxes, sheet.key, scale);
  const gaps = staffRows(onPage)
    .map(rowGap)
    .sort((a, b) => a - b);
  const gap = gaps[Math.floor(gaps.length / 2)] ?? width / 140;
  const notes: JudgedNote[] = [];
  if (scale !== null) {
    for (const element of elements) {
      const mark = noteMarks[element.elementId];
      const center = mark ? elementCenter(element, sheet, scale) : null;
      if (mark && center)
        notes.push({elementId: element.elementId, ...center, mark});
    }
  }
  return (
    <OriginalSheet
      sheet={sheet}
      width={width}
      aspect={aspect}
      label={label}
      onSize={onSize}
    >
      {scale !== null ? (
        <>
          <StrokeLayer
            width={width}
            height={width * aspect}
            strokes={strokes.filter(s => onSheet(s, sheet))}
            drawTool={null}
            onStrokeEnd={() => {}}
          />
          <MemoLayer
            memos={memos.filter(m => onSheet(m.at, sheet))}
            width={width}
            gap={gap}
          />
          <JudgmentMarks
            width={width}
            height={width * aspect}
            boxes={onPage}
            gap={gap}
            highlightMeasureId={highlightMeasureId}
            playhead={playhead}
            badges={badges}
            notes={notes}
          />
        </>
      ) : null}
    </OriginalSheet>
  );
}

const styles = StyleSheet.create({
  noPages: {textAlign: 'center', padding: Spacing.xl},
  root: {flex: 1, backgroundColor: Colors.background},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    flexWrap: 'wrap',
  },
  header: {
    minHeight: 64,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  titleBlock: {flexShrink: 1, minWidth: 0},
  title: {fontSize: 17, lineHeight: 24, fontWeight: '700'},
  headerRight: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md},
  position: {
    fontSize: 14,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  legend: {flexDirection: 'row', gap: Spacing.md},
  legendItem: {flexDirection: 'row', alignItems: 'center', gap: 5},
  legendSwatch: {width: 10, height: 10, borderRadius: 3},
  legendText: {fontSize: 12, color: Colors.textSecondary},
  scoreArea: {flex: 1, backgroundColor: Colors.sidebar},
  gestureArea: {
    flex: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.lg,
  },
  micWarning: {
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: Colors.warning,
    backgroundColor: Colors.warningSurface,
  },
  micWarningText: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    color: Colors.warning,
  },
  earphone: {
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: Colors.text,
    backgroundColor: Colors.background,
  },
  earphoneText: {fontSize: 15, fontWeight: '700', textAlign: 'center'},
  notice: {
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.sm,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.xl,
    paddingTop: 14,
    paddingBottom: Spacing.lg,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    backgroundColor: Colors.background,
  },
  footerNarrow: {flexWrap: 'wrap', justifyContent: 'center'},
  footerSide: {
    width: 190,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  footerSideNarrow: {width: 'auto'},
  footerRight: {justifyContent: 'flex-end'},
  transport: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
  },
  tempo: {
    height: 44,
    paddingHorizontal: 12,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: Colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tempoNote: {fontSize: 13, color: Colors.textSecondary},
  tempoValue: {fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums']},
  play: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryCard: {
    position: 'absolute',
    top: Spacing.lg,
    right: Spacing.lg,
    minWidth: 96,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.xl,
    backgroundColor: Colors.text,
    alignItems: 'center',
  },
  entryLabel: {fontSize: 13, fontWeight: '600', color: Colors.onPrimary},
  // Count-in uses the same spot as the entry countdown, in white so the two never mix up.
  countInCard: {
    backgroundColor: Colors.background,
    borderWidth: 2,
    borderColor: Colors.text,
  },
  countInLabel: {fontSize: 13, fontWeight: '600', color: Colors.text},
  countInCount: {
    fontSize: 40,
    lineHeight: 46,
    fontWeight: '800',
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  entryCount: {
    fontSize: 40,
    lineHeight: 46,
    fontWeight: '800',
    color: Colors.onPrimary,
    fontVariant: ['tabular-nums'],
  },
  iconButton: {
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonOutlined: {borderWidth: 1.5, borderColor: Colors.line},
  disabled: {opacity: 0.35},
  pressed: {opacity: 0.7},
  dialogSection: {gap: Spacing.sm},
  jumpField: {width: 100},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm},
});
