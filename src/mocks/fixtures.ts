/**
 * Demo data typed with the generated OpenAPI schemas, so swapping to the real API keeps the
 * same shapes. The local backend has the AI worker off, so measures and notes never get
 * created there; this file stands in for them.
 *
 * The demo score shows real originals: public-domain scans (Beethoven Symphony No. 5, see
 * demo-pages.ts). Its notes are still generated, so they do not match the printed ones.
 */
import type {Schemas} from '@/api/client';
import {DEMO_PAGES, type DemoBox} from '@/mocks/demo-pages';
import type {SpecPitch} from '@/score/notation';

type Score = Schemas['UserScoreItem'];
type ScorePart = Schemas['ScorePart'];
type ScoreVersion = Schemas['ScoreVersion'];
type Measure = Schemas['Measure'];
type MusicElement = Schemas['MusicElement'];
type AccompanimentPart = Schemas['AccompanimentPart'];
type Announcement = Schemas['Announcement'];
type Instrument = Schemas['Instrument'];

export const MOCK_MEASURE_COUNT = 64;

const DAY = 86_400_000;
const daysAgo = (days: number, hour = 19) => {
  const d = new Date(Date.now() - days * DAY);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

export const mockGroups = {
  orchestra: {groupId: 'mock-group-orchestra', name: 'OO 오케스트라'},
  flutePart: {groupId: 'mock-group-flute', name: '플루트 파트'},
  flute1: {groupId: 'mock-group-flute-1', name: '플루트 1st'},
} as const;

export const mockInstruments: Instrument[] = [
  {instrumentId: 'mock-inst-flute', name: '플루트'},
  {instrumentId: 'mock-inst-violin', name: '바이올린'},
  {instrumentId: 'mock-inst-clarinet', name: '클라리넷'},
  {instrumentId: 'mock-inst-cello', name: '첼로'},
  {instrumentId: 'mock-inst-horn', name: '호른'},
];

type ScoreSeed = {
  key: string;
  title: string;
  bpm: number;
  tempoText: string;
  group: {groupId: string; name: string};
  /** Days since the active version was published. */
  activeDaysAgo: number;
  /** Older versions (each "update"). */
  previousVersions: number;
};

const SCORE_SEEDS: ScoreSeed[] = [
  {
    key: 'fate',
    title: '운명 교향곡',
    bpm: 108,
    tempoText: '빠르게',
    group: mockGroups.flute1,
    activeDaysAgo: 0,
    previousVersions: 2,
  },
];

// The demo score shows real originals (public-domain scans), so it has only the parts
// whose pages are in the demo: see demo-pages.ts.
const PART_SEEDS: {suffix: string; partName: string; instrumentId: string}[] = [
  {suffix: 'fl1', partName: '플루트 1st', instrumentId: 'mock-inst-flute'},
  {suffix: 'vc', partName: '첼로', instrumentId: 'mock-inst-cello'},
];

export const mockScores: Score[] = SCORE_SEEDS.map(seed => ({
  scoreId: `mock-score-${seed.key}`,
  groupId: seed.group.groupId,
  title: seed.title,
  sourceType: 'UPLOADED',
  group: {...seed.group},
}));

export const mockScoreParts: ScorePart[] = SCORE_SEEDS.flatMap(seed =>
  PART_SEEDS.map(part => ({
    scorePartId: `mock-part-${seed.key}-${part.suffix}`,
    scoreId: `mock-score-${seed.key}`,
    instrumentId: part.instrumentId,
    partName: part.partName,
  })),
);

export const mockVersions: ScoreVersion[] = SCORE_SEEDS.flatMap(seed => {
  const scoreId = `mock-score-${seed.key}`;
  const versions: ScoreVersion[] = [];
  for (let i = 0; i <= seed.previousVersions; i++) {
    const isActive = i === seed.previousVersions;
    versions.push({
      versionId: `mock-version-${seed.key}-${i + 1}`,
      scoreId,
      baseVersionId: i === 0 ? null : `mock-version-${seed.key}-${i}`,
      createdBy: 'mock-user-leader',
      publishedBy: 'mock-user-leader',
      versionStatus: isActive ? 'ACTIVE' : 'SUPERSEDED',
      createdAt: daysAgo(
        seed.activeDaysAgo + (seed.previousVersions - i) * 14,
        10,
      ),
      changeSummary: i === 0 ? '' : '셈여림·호흡 지시 갱신',
      readiness: 'READY',
      uncertainElementCount: 0,
    });
  }
  return versions;
});

export function scoreSeedOf(scoreId: string): ScoreSeed | undefined {
  return SCORE_SEEDS.find(seed => `mock-score-${seed.key}` === scoreId);
}

/** Rehearsal letters: letter → measure number. */
export const MOCK_LETTERS: Record<number, string> = {
  9: 'A',
  17: 'B',
  33: 'C',
  49: 'D',
};

/** The demo part rests here (to show "쉼 N마디 중 M마디 남음" and entries). */
export function isMockRestMeasure(partSuffix: string, n: number): boolean {
  if (partSuffix === 'fl1' || partSuffix === 'fl2') return n >= 25 && n <= 32;
  return n >= 41 && n <= 44;
}

// Deterministic pseudo-random numbers so the same measure always has the same notes.
function seeded(seed: number) {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h) + 1;
}

const RHYTHMS: number[][] = [
  [1, 1, 1, 1],
  [0.5, 0.5, 1, 1, 1],
  [2, 1, 1],
  [1, 0.5, 0.5, 2],
  [0.5, 0.5, 0.5, 0.5, 1, 1],
  [1, 1, 2],
  [4],
];
const SCALE: SpecPitch[] = [
  {step: 'D', alter: 0, octave: 4},
  {step: 'E', alter: 0, octave: 4},
  {step: 'F', alter: 0, octave: 4},
  {step: 'G', alter: 0, octave: 4},
  {step: 'A', alter: 0, octave: 4},
  {step: 'B', alter: 0, octave: 4},
  {step: 'C', alter: 0, octave: 5},
  {step: 'D', alter: 0, octave: 5},
  {step: 'E', alter: 0, octave: 5},
  {step: 'F', alter: 0, octave: 5},
  {step: 'G', alter: 0, octave: 5},
  {step: 'A', alter: 0, octave: 5},
];

function partSuffixOf(scorePartId: string): string {
  return scorePartId.split('-').pop() ?? '';
}

function scoreKeyOfVersion(versionId: string): string {
  return versionId.replace(/^mock-version-/, '').replace(/-\d+$/, '');
}

/** The demo pages of a part of the demo score, in page order; null for other scores. */
function demoBoxesOf(
  versionId: string,
  scorePartId: string,
): {fileOrder: number; bbox: DemoBox | null}[] | null {
  if (scoreKeyOfVersion(versionId) !== 'fate') return null;
  const part = partSuffixOf(scorePartId) === 'vc' ? 'cello' : 'flute';
  return DEMO_PAGES.filter(p => p.part === part).flatMap(p =>
    p.boxes.map(bbox => ({fileOrder: p.fileOrder, bbox})),
  );
}

/** Where a note sits on the page: across its measure by beat (4 beats a measure). */
function elementPosition(
  measure: Measure,
  beatOffset: number,
): Record<string, unknown> {
  const at = measure.sourcePosition;
  if (!at?.bbox) return {};
  const {x, y, width, height} = at.bbox;
  const margin = Math.round(width * 0.1);
  const step = (width - margin * 2) / 4;
  return {
    fileOrder: at.fileOrder,
    page: at.page,
    bbox: {
      x: Math.round(x + margin + step * beatOffset),
      y,
      width: Math.max(1, Math.round(Math.min(step, height * 0.4))),
      height,
    },
  };
}

const measureCache = new Map<string, Measure[]>();
const elementCache = new Map<string, MusicElement[]>();

/** Measures of one part of a version, generated on first use. */
export function generateMeasures(
  versionId: string,
  scorePartId: string,
): Measure[] {
  const cacheKey = `${versionId}|${scorePartId}`;
  const cached = measureCache.get(cacheKey);
  if (cached) return cached;
  const measures: Measure[] = [];
  const boxes = demoBoxesOf(versionId, scorePartId);
  const count = boxes ? boxes.length : MOCK_MEASURE_COUNT;
  for (let n = 1; n <= count; n++) {
    const box = boxes?.[n - 1];
    measures.push({
      measureId: `mock-m-${versionId}-${partSuffixOf(scorePartId)}-${n}`,
      versionId,
      scorePartId,
      stableKey: `${scoreKeyOfVersion(versionId)}-${partSuffixOf(scorePartId)}-${n}`,
      displayNumber: String(n),
      playOrder: n,
      isExcluded: false,
      // Scores uploaded in the demo are not really read, so their measures have no place
      // on the pages.
      sourcePosition: box
        ? {
            fileOrder: box.fileOrder,
            page: 0,
            bbox: box.bbox && {
              x: box.bbox[0],
              y: box.bbox[1],
              width: box.bbox[2],
              height: box.bbox[3],
            },
          }
        : null,
    });
  }
  measureCache.set(cacheKey, measures);
  return measures;
}

/** Notes, rests, letters, and the tempo marking of one part of a version. */
export function generateElements(
  versionId: string,
  scorePartId: string,
): MusicElement[] {
  const cacheKey = `${versionId}|${scorePartId}`;
  const cached = elementCache.get(cacheKey);
  if (cached) return cached;
  const scoreKey = scoreKeyOfVersion(versionId);
  const seed = SCORE_SEEDS.find(s => s.key === scoreKey);
  const suffix = partSuffixOf(scorePartId);
  const elements: MusicElement[] = [];
  for (const measure of generateMeasures(versionId, scorePartId)) {
    const n = measure.playOrder;
    const random = seeded(hash(`${scoreKey}-${suffix}-${n}`));
    const push = (
      elementType: MusicElement['elementType'],
      beatOffset: number,
      duration: number,
      valuePayload: Record<string, unknown>,
    ) => {
      // A few notes the recognizer was unsure of, for checking and correcting (READ-008).
      // Its own seed, so the notes themselves stay the same.
      const uncertain =
        elementType === 'NOTE' &&
        seeded(hash(`${scoreKey}-${suffix}-${n}-${beatOffset}-u`))() < 0.06;
      elements.push({
        elementId: `${measure.measureId}-e${elements.length}`,
        measureId: measure.measureId,
        stableKey: `${measure.stableKey}-${beatOffset}-${elementType}`,
        elementType,
        beatOffset,
        duration,
        valuePayload,
        sourcePosition: elementPosition(measure, beatOffset),
        recognitionStatus: uncertain ? 'UNCERTAIN' : 'RECOGNIZED',
      });
    };
    if (n === 1 && seed) {
      push('SYMBOL', 0, 0, {
        kind: 'tempo',
        bpm: seed.bpm,
        text: seed.tempoText,
      });
    }
    if (MOCK_LETTERS[n])
      push('REHEARSAL_LETTER', 0, 0, {letter: MOCK_LETTERS[n]});
    if (isMockRestMeasure(suffix, n)) {
      push('REST', 0, 4, {});
      continue;
    }
    const rhythm = RHYTHMS[Math.floor(random() * (RHYTHMS.length - 1))];
    let beat = 0;
    let pitchIndex = 3 + Math.floor(random() * 6);
    for (const duration of rhythm) {
      pitchIndex = Math.min(
        SCALE.length - 1,
        Math.max(0, pitchIndex + Math.floor(random() * 5) - 2),
      );
      push('NOTE', beat, duration, {pitch: SCALE[pitchIndex]});
      beat += duration;
    }
  }
  elementCache.set(cacheKey, elements);
  return elements;
}

export function mockAccompaniments(versionId: string): AccompanimentPart[] {
  const scoreKey = scoreKeyOfVersion(versionId);
  return mockScoreParts
    .filter(part => part.scoreId === `mock-score-${scoreKey}`)
    .map(part => {
      const suffix = partSuffixOf(part.scorePartId);
      const pending = suffix === 'hn';
      return {
        accompanimentId: `mock-acc-${versionId}-${suffix}`,
        versionId,
        scorePartId: part.scorePartId,
        playbackDataRef: pending ? null : `mock://accompaniment/${suffix}`,
        availabilityStatus: pending ? 'PENDING' : 'AVAILABLE',
        downloadUrl: null,
        downloadUrlExpiresAt: null,
      };
    });
}

export const mockAnnouncements: Announcement[] = [
  {
    announcementId: 'mock-ann-1',
    groupId: mockGroups.orchestra.groupId,
    authorId: 'mock-user-conductor',
    body: '10월 정기 합주 일정 안내: 토요일 오후 2시, 본관 연습실',
    createdAt: daysAgo(1, 9),
  },
  {
    announcementId: 'mock-ann-2',
    groupId: mockGroups.flute1.groupId,
    authorId: 'mock-user-leader',
    body: '운명 교향곡 56마디 크레센도 지시 확인해 주세요',
    createdAt: daysAgo(2, 21),
  },
  {
    announcementId: 'mock-ann-3',
    groupId: mockGroups.flutePart.groupId,
    authorId: 'mock-user-leader',
    body: '파트 연습 전 신세계 4악장 B부터 맞춰 오기',
    createdAt: daysAgo(4, 20),
  },
];

/** Group name for a groupId that appears in mock data. */
export function mockGroupName(groupId: string): string | undefined {
  return Object.values(mockGroups).find(g => g.groupId === groupId)?.name;
}

/** Member counts of mock groups (for the publish dialog). */
export const mockGroupMemberCount: Record<string, number> = {
  [mockGroups.orchestra.groupId]: 42,
  [mockGroups.flutePart.groupId]: 3,
  [mockGroups.flute1.groupId]: 6,
};

/** An element generated earlier (any version or part), by id. */
export function findGeneratedElement(
  elementId: string,
): MusicElement | undefined {
  for (const list of elementCache.values()) {
    const found = list.find(e => e.elementId === elementId);
    if (found) return found;
  }
  return undefined;
}
