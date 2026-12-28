/**
 * In-memory mock of the score, practice, home, and editor endpoints. Each function mirrors
 * one endpoint of openapi.yaml and returns its generated response type. Used only when
 * EXPO_PUBLIC_USE_MOCKS=true (see src/data/).
 */
import {Image} from 'react-native';

import type {Schemas} from '@/api/client';
import {ApiError} from '@/api/errors';
import {DEMO_PAGES} from '@/mocks/demo-pages';
import {
  findGeneratedElement,
  generateElements,
  generateMeasures,
  mockAccompaniments,
  mockAnnouncements,
  mockGroupMemberCount,
  mockInstruments,
  mockScoreParts,
  mockScores,
  mockVersions,
} from '@/mocks/fixtures';
import * as groupMocks from '@/mocks/groups';
import {buildReportPayloads} from '@/mocks/report-builder';
import {judgeMeasure} from '@/mocks/simulated-analyzer';
import {toRangeSnapshot} from '@/data/snapshots';
import {elementsByMeasure, isRestMeasure} from '@/score/notation';
import {localDate} from '@/lib/format';
import {uuidv7} from '@/lib/uuid';

type S = Schemas;

const LATENCY_MS = 150;
const delay = <T>(value: T): Promise<T> =>
  new Promise(resolve =>
    setTimeout(() => resolve(structuredCopy(value)), LATENCY_MS),
  );

// Callers must not mutate the store through returned objects.
function structuredCopy<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

const notFound = () =>
  Promise.reject(new ApiError(404, {title: 'Not Found', status: 404}));

const notReady = () =>
  Promise.reject(
    new ApiError(409, {
      title: 'Conflict',
      status: 409,
      code: 'VERSION_NOT_READY',
    }),
  );

// ---- in-memory state -------------------------------------------------------

const sessions = new Map<string, S['PracticeSession']>();
const runs = new Map<string, S['PracticeRun'][]>();
const feedbacks = new Map<string, S['ComprehensiveFeedback'][]>();
const reports = new Map<string, S['PracticeReport']>();
const annotations = new Map<string, S['Annotation'][]>();
const addedElements = new Map<string, S['MusicElement'][]>();
const deletedElementIds = new Set<string>();
const excludedMeasureIds = new Set<string>();
const announcements: S['Announcement'][] = [...mockAnnouncements];
let mockUserId = 'mock-user-me';

/** The signed-in user's id, so mock rows carry the real userId. */
export function setMockUserId(userId: string) {
  mockUserId = userId;
}

// ---- scores ----------------------------------------------------------------

export function listUserScores(): Promise<S['UserScoreItemPage']> {
  return delay({
    content: mockScores,
    page: {
      number: 0,
      size: 20,
      totalElements: mockScores.length,
      totalPages: 1,
    },
  });
}

export function getScore(scoreId: string): Promise<S['Score']> {
  const score = mockScores.find(s => s.scoreId === scoreId);
  if (!score) return notFound();
  const {group: _group, ...rest} = score;
  return delay(rest);
}

export function getActiveVersion(scoreId: string): Promise<S['ScoreVersion']> {
  const version = mockVersions.find(
    v => v.scoreId === scoreId && v.versionStatus === 'ACTIVE',
  );
  return version ? delay(version) : notFound();
}

export function listVersions(scoreId: string): Promise<S['ScoreVersionPage']> {
  const list = mockVersions
    .filter(v => v.scoreId === scoreId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return delay({
    content: list,
    page: {number: 0, size: 20, totalElements: list.length, totalPages: 1},
  });
}

export function getVersion(versionId: string): Promise<S['ScoreVersion']> {
  const version = mockVersions.find(v => v.versionId === versionId);
  return version ? delay(version) : notFound();
}

export function listScoreParts(scoreId: string): Promise<S['ScorePart'][]> {
  return delay(mockScoreParts.filter(p => p.scoreId === scoreId));
}

export function getScorePart(scorePartId: string): Promise<S['ScorePart']> {
  const part = mockScoreParts.find(p => p.scorePartId === scorePartId);
  return part ? delay(part) : notFound();
}

export function listInstruments(): Promise<S['Instrument'][]> {
  return delay(mockInstruments);
}

function measuresOf(versionId: string, scorePartId: string): S['Measure'][] {
  return generateMeasures(versionId, scorePartId).map(m => ({
    ...m,
    isExcluded: excludedMeasureIds.has(m.measureId),
  }));
}

function elementsOf(
  versionId: string,
  scorePartId: string,
): S['MusicElement'][] {
  const base = generateElements(versionId, scorePartId)
    .filter(e => !deletedElementIds.has(e.elementId))
    .map(e => correctedElements.get(e.elementId) ?? e);
  const measureIds = new Set(
    generateMeasures(versionId, scorePartId).map(m => m.measureId),
  );
  const added = (addedElements.get(versionId) ?? []).filter(e =>
    measureIds.has(e.measureId),
  );
  return [...base, ...added];
}

export function listMeasures(
  versionId: string,
  scorePartId: string,
): Promise<S['Measure'][]> {
  return delay(measuresOf(versionId, scorePartId));
}

export function listMusicElements(
  versionId: string,
  scorePartId: string,
): Promise<S['MusicElement'][]> {
  return delay(elementsOf(versionId, scorePartId));
}

export function listAccompanimentParts(
  versionId: string,
): Promise<S['AccompanimentPart'][]> {
  return delay(mockAccompaniments(versionId));
}

// ---- home ------------------------------------------------------------------

export function listUserAnnouncements(): Promise<S['AnnouncementPage']> {
  const list = [...announcements].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  return delay({
    content: list,
    page: {number: 0, size: 20, totalElements: list.length, totalPages: 1},
  });
}

const BASE_LIFETIME_SECONDS = 12 * 3600;

/**
 * Up to when a session is credited (entities §2.1): an ended one to its end, an aborted one
 * only to its last record, i.e. the end of its last run, or its start when it has none.
 */
function creditedUntil(
  session: S['PracticeSession'],
  body: {status: S['SessionStatus']; endedAt?: string},
): string {
  const endedAt = body.endedAt ?? new Date().toISOString();
  if (body.status !== 'ABORTED') return endedAt;
  const lastRunEnd = (runs.get(session.sessionId) ?? [])
    .map(run => run.endedAt)
    .sort()
    .pop();
  return lastRunEnd ?? session.startedAt;
}

function sessionSeconds(session: S['PracticeSession']): number {
  if (!session.endedAt) return 0;
  return Math.max(
    0,
    (Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 1000,
  );
}

export function getLifetimeStats(): Promise<S['LifetimePracticeStats']> {
  let total = BASE_LIFETIME_SECONDS;
  for (const s of sessions.values()) total += s.creditedSeconds;
  return delay({totalSeconds: total});
}

export function getPracticeStats(
  from: string,
  to: string,
): Promise<S['PracticeStats']> {
  const byDate = new Map<string, number>();
  for (const s of sessions.values()) {
    const date = localDate(new Date(s.startedAt));
    if (date < from || date > to) continue;
    byDate.set(date, (byDate.get(date) ?? 0) + s.creditedSeconds);
  }
  const daily = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, seconds]) => ({date, seconds}));
  return delay({
    totalSeconds: daily.reduce((sum, d) => sum + d.seconds, 0),
    daily,
  });
}

// ---- practice --------------------------------------------------------------

export function createPracticeSession(
  body: S['PracticeSessionCreateRequest'],
): Promise<S['PracticeSession']> {
  const existing = sessions.get(body.sessionId);
  if (existing) return delay(existing); // idempotent (api-spec §1.5)
  // A new session needs a version ready for practice (api-spec §5.C 세션 생성).
  const version = mockVersions.find(v => v.versionId === body.versionId);
  if (version && version.readiness !== 'READY') return notReady();
  const session: S['PracticeSession'] = {
    ...body,
    userId: mockUserId,
    endedAt: null,
    sessionStatus: 'IN_PROGRESS',
    creditedSeconds: 0,
  };
  sessions.set(session.sessionId, session);
  runs.set(session.sessionId, []);
  return delay(session);
}

export function createPracticeRun(
  sessionId: string,
  body: S['PracticeRunCreateRequest'],
): Promise<S['PracticeRun']> {
  const list = runs.get(sessionId);
  if (!list) return notFound();
  const existing = list.find(r => r.runNumber === body.runNumber);
  if (existing) return delay(existing);
  const run: S['PracticeRun'] = {
    runId: uuidv7(),
    sessionId,
    runNumber: body.runNumber,
    rangeSnapshot: body.rangeSnapshot,
    startedAt: body.startedAt,
    endedAt: body.endedAt,
  };
  list.push(run);
  feedbacks.set(
    run.runId,
    body.comprehensiveFeedbacks.map(f => ({
      ...f,
      feedbackId: uuidv7(),
      runId: run.runId,
    })),
  );
  return delay(run);
}

export function endPracticeSession(
  sessionId: string,
  body: S['PracticeSessionEndRequest'],
): Promise<S['PracticeSessionEndResult']> {
  const session = sessions.get(sessionId);
  if (!session) return notFound();
  if (session.sessionStatus !== 'IN_PROGRESS') {
    return delay({session, report: reports.get(sessionId) ?? null});
  }
  const endedAt = body.endedAt ?? new Date().toISOString();
  const ended: S['PracticeSession'] = {
    ...session,
    sessionStatus: body.status,
    endedAt,
    creditedSeconds: Math.round(
      sessionSeconds({...session, endedAt: creditedUntil(session, body)}),
    ),
  };
  sessions.set(sessionId, ended);
  const sessionRuns = runs.get(sessionId) ?? [];
  let report: S['PracticeReport'] | null = null;
  if (sessionRuns.length > 0) {
    const all = sessionRuns.flatMap(r => feedbacks.get(r.runId) ?? []);
    const measures = new Map(
      measuresOf(ended.versionId, ended.scorePartId).map(m => [m.measureId, m]),
    );
    report = {
      reportId: uuidv7(),
      sessionId,
      ...buildReportPayloads(all, measures),
    };
    reports.set(sessionId, report);
    const summarized = {...ended, resultSummary: summaryOf(all)};
    sessions.set(sessionId, summarized);
    return delay({session: summarized, report});
  }
  return delay({session: ended, report});
}

/** The session's result summary as the server reads it from the report (api-spec §5.15). */
function summaryOf(
  all: S['ComprehensiveFeedback'][],
): S['PracticeResultSummary'] {
  const judgmentCounts: S['JudgmentCounts'] = {
    WITHIN: 0,
    OUT_OF_RANGE: 0,
    MISSED: 0,
    DEFERRED: 0,
    UNSUPPORTED: 0,
    NOT_EVALUATED: 0,
  };
  const problemMeasures = new Set<string>();
  for (const feedback of all) {
    judgmentCounts[feedback.judgmentStatus] += 1;
    if (
      feedback.judgmentStatus === 'OUT_OF_RANGE' ||
      feedback.judgmentStatus === 'MISSED'
    ) {
      problemMeasures.add(feedback.measureId);
    }
  }
  const judged =
    judgmentCounts.WITHIN + judgmentCounts.OUT_OF_RANGE + judgmentCounts.MISSED;
  return {
    accuracy: judged > 0 ? judgmentCounts.WITHIN / judged : null,
    judgmentCounts,
    problemMeasureCount: problemMeasures.size,
    // The mock does not join neighbouring measures into ranges.
    problemRangeCount: problemMeasures.size,
  };
}

export function getPracticeSession(
  sessionId: string,
): Promise<S['PracticeSession']> {
  const session = sessions.get(sessionId);
  return session ? delay(session) : notFound();
}

export function listUserPracticeSessions(): Promise<S['PracticeSessionPage']> {
  const list = [...sessions.values()]
    .filter(s => s.sessionStatus !== 'IN_PROGRESS')
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return delay({
    content: list,
    page: {number: 0, size: 20, totalElements: list.length, totalPages: 1},
  });
}

export function deletePracticeSession(sessionId: string): Promise<void> {
  if (!sessions.has(sessionId)) return notFound();
  sessions.delete(sessionId);
  for (const run of runs.get(sessionId) ?? []) feedbacks.delete(run.runId);
  runs.delete(sessionId);
  reports.delete(sessionId);
  return delay(undefined);
}

export function getPracticeReport(
  sessionId: string,
): Promise<S['PracticeReport']> {
  const report = reports.get(sessionId);
  return report ? delay(report) : notFound();
}

export function listPracticeRuns(
  sessionId: string,
): Promise<S['PracticeRun'][]> {
  return delay(runs.get(sessionId) ?? []);
}

export function listComprehensiveFeedbacks(
  runId: string,
): Promise<S['ComprehensiveFeedback'][]> {
  return delay(feedbacks.get(runId) ?? []);
}

// ---- editor ----------------------------------------------------------------

/**
 * Saves edits and publishes (api-spec §5.8 편집 저장). Unlike the server, the mock keeps the
 * same version (and so the same ids) and only marks it active: enough to see the edits.
 */
export function saveScoreEdits(
  versionId: string,
  body: S['ScoreEditSaveRequest'],
): Promise<S['ScoreVersion']> {
  const version = mockVersions.find(v => v.versionId === versionId);
  if (!version) return notFound();
  if (version.versionStatus !== body.baseVersionStatus) {
    const active = mockVersions.find(
      v => v.scoreId === version.scoreId && v.versionStatus === 'ACTIVE',
    );
    return Promise.reject(
      new ApiError(409, {
        title: 'Conflict',
        status: 409,
        code: 'STALE_BASE_VERSION',
        ...(active?.publishedBy ? {publishedBy: active.publishedBy} : {}),
        ...(active ? {publishedAt: active.createdAt} : {}),
      }),
    );
  }
  if (version.readiness === 'RECOGNIZING') return notReady();
  for (const {measureId, isExcluded} of body.measures ?? []) {
    if (isExcluded) excludedMeasureIds.add(measureId);
    else excludedMeasureIds.delete(measureId);
  }
  const elements = body.musicElements;
  for (const addition of elements?.create ?? []) addSymbol(addition);
  for (const correction of elements?.update ?? []) correctElement(correction);
  for (const elementId of elements?.delete ?? []) deleteElement(elementId);
  const notes = annotations.get(versionId) ?? [];
  for (const note of body.annotations?.create ?? []) {
    notes.push({
      annotationId: uuidv7(),
      versionId,
      authorId: mockUserId,
      measureId: note.measureId ?? null,
      sourcePosition: note.sourcePosition,
      annotationType: note.annotationType,
      contentPayload: note.contentPayload,
      visibility: 'SHARED',
      detached: false,
    });
  }
  const removed = new Set(body.annotations?.delete ?? []);
  annotations.set(
    versionId,
    notes.filter(a => !removed.has(a.annotationId)),
  );
  if (body.changeSummary) version.changeSummary = body.changeSummary;
  for (const v of mockVersions) {
    if (v.scoreId === version.scoreId && v.versionStatus === 'ACTIVE') {
      v.versionStatus = 'SUPERSEDED';
    }
  }
  version.versionStatus = 'ACTIVE';
  version.publishedBy = mockUserId;
  return delay(version);
}

export function discardScoreVersion(
  versionId: string,
): Promise<S['ScoreVersion']> {
  const version = mockVersions.find(v => v.versionId === versionId);
  if (!version) return notFound();
  version.versionStatus = 'DISCARDED';
  return delay(version);
}

function findMeasure(measureId: string): S['Measure'] {
  // mock-m-<versionId>-<part>-<n>
  const match = /^mock-m-(.+)-([a-z0-9]+)-(\d+)$/.exec(measureId);
  if (!match) throw new ApiError(404, {title: 'Not Found', status: 404});
  const [, versionId, suffix] = match;
  const scoreKey = versionId.replace(/^mock-version-/, '').replace(/-\d+$/, '');
  const scorePartId = `mock-part-${scoreKey}-${suffix}`;
  const measure = measuresOf(versionId, scorePartId).find(
    m => m.measureId === measureId,
  );
  if (!measure) throw new ApiError(404, {title: 'Not Found', status: 404});
  return measure;
}

function addSymbol(addition: S['MusicElementAddition']) {
  const measure = findMeasure(addition.measureId);
  const element: S['MusicElement'] = {
    elementId: uuidv7(),
    measureId: addition.measureId,
    stableKey: `${measure.stableKey}-user-${Date.now()}`,
    elementType: 'SYMBOL',
    beatOffset: addition.beatOffset,
    duration: addition.duration,
    valuePayload: addition.valuePayload,
    sourcePosition: addition.sourcePosition,
    recognitionStatus: 'USER_ADDED',
  };
  const list = addedElements.get(measure.versionId) ?? [];
  list.push(element);
  addedElements.set(measure.versionId, list);
}

const correctedElements = new Map<string, S['MusicElement']>();

function correctElement(correction: S['MusicElementCorrection']) {
  const {elementId} = correction;
  const original =
    correctedElements.get(elementId) ?? findGeneratedElement(elementId);
  if (!original) return;
  correctedElements.set(elementId, {
    ...original,
    valuePayload: correction.valuePayload ?? original.valuePayload,
    beatOffset: correction.beatOffset ?? original.beatOffset,
    duration: correction.duration ?? original.duration,
    recognitionStatus: 'CORRECTED',
  });
}

function deleteElement(elementId: string) {
  deletedElementIds.add(elementId);
  for (const list of addedElements.values()) {
    const index = list.findIndex(e => e.elementId === elementId);
    if (index >= 0) list.splice(index, 1);
  }
}

/**
 * The demo's 운명 교향곡 starts with one shared note from the conductor and one private note
 * of the demo user on 플루트 1st, so the note filter (전체 · 내 필기 · 공유 필기) has both kinds.
 */
const seededAnnotations = new Set<string>();
function seedAnnotations(versionId: string) {
  if (seededAnnotations.has(versionId)) return;
  seededAnnotations.add(versionId);
  if (!/^mock-version-fate-\d+$/.test(versionId)) return;
  const measures = generateMeasures(versionId, 'mock-part-fate-fl1');
  const memo = (
    n: number,
    text: string,
    visibility: S['AnnotationVisibility'],
    authorId: string,
  ): S['Annotation'] => {
    const measureId = `mock-m-${versionId}-fl1-${n}`;
    // Written just above its measure on the original page (divided by page width).
    const at = measures.find(m => m.measureId === measureId)?.sourcePosition;
    const pageWidth = DEMO_PAGES.find(
      p => p.fileOrder === at?.fileOrder,
    )?.width;
    return {
      annotationId: uuidv7(),
      versionId,
      authorId,
      measureId,
      sourcePosition:
        at?.bbox && pageWidth
          ? {
              fileOrder: at.fileOrder,
              page: at.page,
              x: at.bbox.x / pageWidth,
              y: (at.bbox.y - at.bbox.height * 0.9) / pageWidth,
            }
          : {},
      annotationType: 'MEMO',
      contentPayload: {text},
      visibility,
      detached: false,
    };
  };
  annotations.set(versionId, [
    memo(1, '여리게 시작', 'SHARED', 'mock-user-conductor'),
    memo(5, '숨 쉬기', 'PRIVATE', mockUserId),
    ...(annotations.get(versionId) ?? []),
  ]);
}

export function listAnnotations(versionId: string): Promise<S['Annotation'][]> {
  seedAnnotations(versionId);
  return delay(annotations.get(versionId) ?? []);
}

export function createAnnotation(
  versionId: string,
  body: S['AnnotationCreateRequest'],
): Promise<S['Annotation']> {
  const annotation: S['Annotation'] = {
    annotationId: uuidv7(),
    versionId,
    authorId: mockUserId,
    measureId: body.measureId ?? null,
    sourcePosition: body.sourcePosition,
    annotationType: body.annotationType,
    contentPayload: body.contentPayload,
    visibility: body.visibility,
    detached: false,
  };
  const list = annotations.get(versionId) ?? [];
  list.push(annotation);
  annotations.set(versionId, list);
  return delay(annotation);
}

export function updateAnnotation(
  annotationId: string,
  body: S['AnnotationUpdateRequest'],
): Promise<S['Annotation']> {
  for (const list of annotations.values()) {
    const index = list.findIndex(a => a.annotationId === annotationId);
    if (index < 0) continue;
    const {detached, ...rest} = body;
    list[index] = {
      ...list[index],
      ...rest,
      ...(detached === false ? {detached} : {}),
    } as S['Annotation'];
    return delay(list[index]);
  }
  return notFound();
}

export function deleteAnnotation(annotationId: string): Promise<void> {
  for (const list of annotations.values()) {
    const index = list.findIndex(a => a.annotationId === annotationId);
    if (index >= 0) list.splice(index, 1);
  }
  return delay(undefined);
}

export function createAnnouncement(
  groupId: string,
  body: S['AnnouncementCreateRequest'],
): Promise<S['Announcement']> {
  const announcement: S['Announcement'] = {
    announcementId: uuidv7(),
    groupId,
    authorId: mockUserId,
    body: body.body,
    createdAt: new Date().toISOString(),
  };
  announcements.unshift(announcement);
  return delay(announcement);
}

export function getAnnouncement(
  announcementId: string,
): Promise<S['Announcement']> {
  const found = announcements.find(a => a.announcementId === announcementId);
  return found ? delay(found) : notFound();
}

export function deleteAnnouncement(announcementId: string): Promise<void> {
  const index = announcements.findIndex(
    a => a.announcementId === announcementId,
  );
  if (index < 0) return notFound();
  announcements.splice(index, 1);
  return delay(undefined);
}

export function groupMemberCount(groupId: string): Promise<number> {
  return delay(mockGroupMemberCount[groupId] ?? 0);
}

// ---- seed: two finished sessions so history and home have data -------------

function seedSession(options: {
  scoreKey: string;
  partSuffix: string;
  start: number;
  end: number;
  bpm: number;
  daysAgo: number;
  minutes: number;
  runCount: number;
}) {
  const versionId = mockVersions.find(
    v =>
      v.scoreId === `mock-score-${options.scoreKey}` &&
      v.versionStatus === 'ACTIVE',
  )?.versionId;
  if (!versionId) return;
  const scorePartId = `mock-part-${options.scoreKey}-${options.partSuffix}`;
  const measures = generateMeasures(versionId, scorePartId);
  const byMeasure = elementsByMeasure(generateElements(versionId, scorePartId));
  const range = measures.filter(
    m => m.playOrder >= options.start && m.playOrder <= options.end,
  );
  const startedAt = new Date(Date.now() - options.daysAgo * 86_400_000);
  startedAt.setHours(20, 0, 0, 0);
  const sessionId = uuidv7(startedAt.getTime());
  const rangeSnapshot = toRangeSnapshot({
    mode: 'MEASURES',
    startMeasureId: range[0].measureId,
    endMeasureId: range[range.length - 1].measureId,
    loop: options.runCount > 1,
    startDisplayNumber: range[0].displayNumber,
    endDisplayNumber: range[range.length - 1].displayNumber,
  });
  const endedAt = new Date(startedAt.getTime() + options.minutes * 60_000);
  sessions.set(sessionId, {
    sessionId,
    userId: mockUserId,
    versionId,
    scorePartId,
    rangeSnapshot,
    bpm: options.bpm,
    judgmentSnapshot: {},
    accompanimentSnapshot: {enabled: false, accompanimentIds: []},
    startedAt: startedAt.toISOString(),
    endedAt: endedAt.toISOString(),
    sessionStatus: 'ENDED',
    creditedSeconds: options.minutes * 60,
  });
  const sessionRuns: S['PracticeRun'][] = [];
  const all: S['ComprehensiveFeedback'][] = [];
  for (let runNumber = 1; runNumber <= options.runCount; runNumber++) {
    const runId = uuidv7(startedAt.getTime() + runNumber);
    const run: S['PracticeRun'] = {
      runId,
      sessionId,
      runNumber,
      rangeSnapshot,
      startedAt: new Date(
        startedAt.getTime() + (runNumber - 1) * 60_000,
      ).toISOString(),
      endedAt: new Date(startedAt.getTime() + runNumber * 60_000).toISOString(),
    };
    sessionRuns.push(run);
    let previousRest = false;
    const list = range.flatMap(m => {
      const elements = byMeasure.get(m.measureId) ?? [];
      const result = judgeMeasure(m, elements, runNumber, previousRest);
      previousRest = isRestMeasure(elements);
      return result.map(f => ({...f, feedbackId: uuidv7(), runId}));
    });
    feedbacks.set(runId, list);
    all.push(...list);
  }
  runs.set(sessionId, sessionRuns);
  reports.set(sessionId, {
    reportId: uuidv7(),
    sessionId,
    ...buildReportPayloads(all, new Map(measures.map(m => [m.measureId, m]))),
  });
}

seedSession({
  scoreKey: 'fate',
  partSuffix: 'fl1',
  start: 9,
  end: 48,
  bpm: 108,
  daysAgo: 1,
  minutes: 18,
  runCount: 2,
});
seedSession({
  scoreKey: 'fate',
  partSuffix: 'vc',
  start: 1,
  end: 24,
  bpm: 96,
  daysAgo: 3,
  minutes: 25,
  runCount: 1,
});

// ---- upload ----------------------------------------------------------------

const RECOGNITION_QUEUED_MS = 1500;
const RECOGNITION_RUNNING_MS = 6000;
const jobs = new Map<string, {job: S['ProcessingJob']; startedAt: number}>();
let uploadCount = 0;

export async function createScore(
  groupId: string,
  body: S['ScoreCreateRequest'],
): Promise<S['Score']> {
  uploadCount += 1;
  const group = await groupMocks.getGroup(groupId).catch(() => null);
  const score: S['UserScoreItem'] = {
    scoreId: `mock-score-up${uploadCount}`,
    groupId,
    title: body.title,
    sourceType: body.sourceType,
    group: {groupId, name: group?.name ?? ''},
  };
  mockScores.unshift(score);
  const {group: _group, ...rest} = score;
  return delay(rest);
}

export function createScorePart(
  scoreId: string,
  body: S['ScorePartCreateRequest'],
): Promise<S['ScorePart']> {
  const partName = body.partName.trim();
  const existing = mockScoreParts.filter(p => p.scoreId === scoreId);
  if (existing.some(p => p.partName === partName)) {
    return Promise.reject(
      new ApiError(409, {
        title: 'Conflict',
        status: 409,
        code: 'PART_NAME_DUPLICATED',
      }),
    );
  }
  const index = existing.length + 1;
  const part: S['ScorePart'] = {
    scorePartId: `mock-part-${scoreId.replace(/^mock-score-/, '')}-p${index}`,
    scoreId,
    instrumentId: body.instrumentId ?? null,
    partName,
  };
  mockScoreParts.push(part);
  return delay(part);
}

export function createFirstVersion(
  scoreId: string,
): Promise<S['ScoreVersion']> {
  if (
    mockVersions.some(v => v.scoreId === scoreId && v.versionStatus === 'DRAFT')
  ) {
    return Promise.reject(
      new ApiError(409, {
        title: 'Conflict',
        status: 409,
        code: 'DRAFT_ALREADY_OPEN',
      }),
    );
  }
  const version: S['ScoreVersion'] = {
    versionId: `mock-version-${scoreId.replace(/^mock-score-/, '')}-1`,
    scoreId,
    baseVersionId: null,
    createdBy: mockUserId,
    publishedBy: null,
    versionStatus: 'DRAFT',
    createdAt: new Date().toISOString(),
    changeSummary: '',
    readiness: null,
    uncertainElementCount: null,
  };
  mockVersions.push(version);
  return delay(version);
}

export function requestUploadUrls(
  versionId: string,
  items: S['ScoreFileUploadUrlRequestItem'][],
): Promise<S['ScoreFileUploadUrl'][]> {
  const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
  return delay(
    items.map(item => ({
      uploadUrl: `https://mock-storage.invalid/${versionId}/${item.fileOrder}`,
      objectKey: `uploads/${versionId}/${mockUserId}/${item.fileOrder}`,
      expiresAt,
    })),
  );
}

/** Local file URIs "uploaded" to mock storage, by `${versionId}/${fileOrder}`. */
const storedUris = new Map<string, string>();
/** Registered original files per version. */
const scoreFiles = new Map<string, S['ScoreFile'][]>();

/** Mock storage accepts every PUT after a short wait and keeps the local URI to show later. */
/** The spec's example title; a file named "untitled…" has none, to try the empty case. */
export function recognizeScoreTitle(
  _groupId: string,
  fileName: string,
): Promise<S['ScoreTitleRecognition']> {
  const name = fileName.toLowerCase();
  return delay({title: name.startsWith('untitled') ? null : '봄날의 기억'});
}

export function putToStorage(uploadUrl: string, uri: string): Promise<void> {
  storedUris.set(uploadUrl.replace('https://mock-storage.invalid/', ''), uri);
  return new Promise(resolve => setTimeout(resolve, 400));
}

export function listScoreFiles(versionId: string): Promise<S['ScoreFile'][]> {
  return delay(scoreFiles.get(versionId) ?? demoScoreFiles(versionId));
}

const DEMO_PAGE_IMAGES = [
  require('../../assets/demo/beethoven5/flute-1.jpg'),
  require('../../assets/demo/beethoven5/flute-2.jpg'),
  require('../../assets/demo/beethoven5/cello-1.jpg'),
  require('../../assets/demo/beethoven5/cello-2.jpg'),
];

/** A bundled image's URL: a module id on native, an URL (or {uri}) on the web. */
function assetUri(image: unknown): string {
  if (typeof image === 'string') return image;
  if (image && typeof image === 'object' && 'uri' in image)
    return String(image.uri);
  return Image.resolveAssetSource(image as number)?.uri ?? '';
}

/** Every version of the demo score shares the same uploaded pages (E-13). */
function demoScoreFiles(versionId: string): S['ScoreFile'][] {
  if (!/^mock-version-fate-\d+$/.test(versionId)) return [];
  const expires = new Date(Date.now() + 24 * 3600_000).toISOString();
  return DEMO_PAGE_IMAGES.map((image, fileOrder) => ({
    fileId: `mock-file-${versionId}-${fileOrder}`,
    versionId,
    fileUri: `demo/beethoven5/${fileOrder}`,
    fileType: 'IMAGE',
    fileOrder,
    downloadUrl: assetUri(image),
    downloadUrlExpiresAt: expires,
  }));
}

export function registerFiles(
  versionId: string,
  items: S['ScoreFileCreateRequestItem'][],
): Promise<S['ScoreFile'][]> {
  const version = mockVersions.find(v => v.versionId === versionId);
  if (!version) return notFound();
  setReadiness(versionId, 'RECOGNIZING', null);
  const now = new Date().toISOString();
  const job: S['ProcessingJob'] = {
    jobId: `mock-job-${versionId}`,
    jobType: 'RECOGNITION',
    versionId,
    status: 'QUEUED',
    attempt: 1,
    requestedBy: null,
    requestedAt: now,
    workerVersion: 'mock',
  };
  jobs.set(job.jobId, {job, startedAt: Date.now()});
  const expires = new Date(Date.now() + 24 * 3600_000).toISOString();
  const files: S['ScoreFile'][] = items.map(item => ({
    fileId: `mock-file-${versionId}-${item.fileOrder}`,
    versionId,
    fileUri: item.objectKey,
    fileType: item.fileType,
    fileOrder: item.fileOrder,
    downloadUrl:
      storedUris.get(`${versionId}/${item.fileOrder}`) ??
      `https://mock-storage.invalid/${item.objectKey}`,
    downloadUrlExpiresAt: expires,
  }));
  scoreFiles.set(versionId, files);
  return delay(files);
}

/** readiness is a server-computed read model; the mock store replaces the row. */
function setReadiness(
  versionId: string,
  readiness: S['Readiness'],
  uncertainElementCount: number | null,
) {
  const index = mockVersions.findIndex(v => v.versionId === versionId);
  if (index < 0) return;
  mockVersions[index] = {
    ...mockVersions[index],
    readiness,
    uncertainElementCount,
  };
}

function advanceJob(entry: {job: S['ProcessingJob']; startedAt: number}) {
  const elapsed = Date.now() - entry.startedAt;
  const status: S['JobStatus'] =
    elapsed < RECOGNITION_QUEUED_MS
      ? 'QUEUED'
      : elapsed < RECOGNITION_RUNNING_MS
        ? 'RUNNING'
        : 'SUCCEEDED';
  entry.job = {...entry.job, status};
  if (status === 'SUCCEEDED' && entry.job.jobType === 'RECOGNITION') {
    setReadiness(entry.job.versionId, 'READY', 0);
  }
  if (status === 'SUCCEEDED' && entry.job.jobType === 'PDF_EXPORT') {
    entry.job = {
      ...entry.job,
      resultRef: `exports/${entry.job.versionId}.pdf`,
      downloadUrl: entry.job.downloadUrl ?? mockPdfUrl(entry.job.versionId),
    };
  }
  return entry.job;
}

/** Same version, same job: the server hands back the running or finished one (E-19). */
export function requestPdfExport(
  versionId: string,
): Promise<S['ProcessingJob']> {
  const jobId = `mock-pdf-${versionId}`;
  const existing = jobs.get(jobId);
  if (existing) return delay(advanceJob(existing));
  const job: S['ProcessingJob'] = {
    jobId,
    jobType: 'PDF_EXPORT',
    versionId,
    status: 'QUEUED',
    attempt: 1,
    requestedBy: mockUserId,
    requestedAt: new Date().toISOString(),
    workerVersion: 'mock',
  };
  jobs.set(jobId, {job, startedAt: Date.now()});
  return delay(job);
}

/** A one-page PDF so the download can be opened in the browser during mock runs. */
function mockPdfUrl(versionId: string): string {
  const title =
    mockScores.find(
      s =>
        mockVersions.find(v => v.versionId === versionId)?.scoreId ===
        s.scoreId,
    )?.title ?? 'Score';
  // PDF text needs plain ASCII here; the title is only shown when it is.
  const text = /^[\x20-\x7e]*$/.test(title) ? title : 'Score';
  const content = `BT /F1 18 Tf 72 760 Td (ORCHI mock export: ${text.replace(/[()\\]/g, '')}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  if (
    typeof Blob !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    return URL.createObjectURL(new Blob([pdf], {type: 'application/pdf'}));
  }
  return `https://mock-storage.invalid/exports/${versionId}.pdf`;
}

export function findRecognitionJob(
  versionId: string,
): Promise<S['ProcessingJob'] | null> {
  const entry = jobs.get(`mock-job-${versionId}`);
  return delay(entry ? advanceJob(entry) : null);
}

export function getProcessingJob(jobId: string): Promise<S['ProcessingJob']> {
  const entry = jobs.get(jobId);
  return entry ? delay(advanceJob(entry)) : notFound();
}
