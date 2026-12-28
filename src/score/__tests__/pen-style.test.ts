import type {Schemas} from '@/api/client';
import {onPart, readMemo, readStroke, strokeBody} from '@/score/annotations';
import {
  addCustomColor,
  DEFAULT_PEN_SETTINGS,
  HIGHLIGHTER_COLORS,
  INK,
  readPenSettings,
} from '@/score/pen-style';

const annotation = (
  annotationType: Schemas['Annotation']['annotationType'],
  contentPayload: Record<string, unknown>,
  sourcePosition: Record<string, unknown> = {},
) =>
  ({
    annotationId: 'a',
    annotationType,
    contentPayload,
    sourcePosition,
  }) as Schemas['Annotation'];

describe('readPenSettings', () => {
  it('falls back to the defaults for anything unreadable', () => {
    expect(readPenSettings(null)).toEqual(DEFAULT_PEN_SETTINGS);
    const read = readPenSettings({
      pens: [
        {color: '#00FF00', size: 4},
        {color: 'red', size: 9},
      ],
      highlighter: {color: '#A8E05F', size: 0},
      customColors: ['#123456', 'nope'],
    });
    expect(read.pens[0]).toEqual({color: '#00FF00', size: 4});
    expect(read.pens[1]).toEqual(DEFAULT_PEN_SETTINGS.pens[1]);
    expect(read.pens[2]).toEqual(DEFAULT_PEN_SETTINGS.pens[2]);
    expect(read.highlighter).toEqual({color: '#A8E05F', size: 0});
    expect(read.text).toEqual(DEFAULT_PEN_SETTINGS.text);
    expect(read.customColors).toEqual(['#123456']);
  });

  it('keeps added colors newest first, without duplicates, at most four', () => {
    let list: string[] = [];
    for (const c of ['#000001', '#000002', '#000003', '#000004', '#000005']) {
      list = addCustomColor(list, c);
    }
    expect(list).toEqual(['#000005', '#000004', '#000003', '#000002']);
    expect(addCustomColor(list, '#000003')[0]).toBe('#000003');
    expect(addCustomColor(list, '#000003')).toHaveLength(4);
  });
});

describe('stroke and memo payloads', () => {
  it('saves and reads back a stroke color and width', () => {
    const body = strokeBody({fileOrder: 1, page: 0}, [[0.1, 0.2]], 'pen', {
      color: '#D93025',
      width: 5,
    });
    const stroke = readStroke(
      annotation('STROKE', body.contentPayload, body.sourcePosition),
    );
    expect(stroke).toMatchObject({
      fileOrder: 1,
      page: 0,
      tool: 'pen',
      color: '#D93025',
      width: 5,
    });
  });

  it('draws strokes saved before colors existed as before', () => {
    const pos = {page: 0, points: [[0, 0]]};
    expect(readStroke(annotation('STROKE', {tool: 'pen'}, pos))).toMatchObject({
      color: INK,
      width: 2,
    });
    expect(
      readStroke(annotation('STROKE', {tool: 'highlighter', width: 99}, pos)),
    ).toMatchObject({color: HIGHLIGHTER_COLORS[0], width: 14});
  });

  it('reads a memo with its color and size, defaulting old ones', () => {
    expect(
      readMemo(annotation('MEMO', {text: '숨', color: '#1A5FD0', size: 4})),
    ).toMatchObject({text: '숨', color: '#1A5FD0', size: 4});
    expect(readMemo(annotation('MEMO', {text: '숨', size: 7}))).toMatchObject({
      text: '숨',
      color: INK,
      size: 2,
    });
  });

  it('keeps where a memo was tapped; older memos have no place', () => {
    const memo = readMemo(
      annotation('MEMO', {text: '숨'}, {page: 1, x: 0.25, y: 0.5}),
    );
    expect(memo?.at).toEqual({page: 1, x: 0.25, y: 0.5});
    expect(readMemo(annotation('MEMO', {text: '숨'}))?.at).toBeUndefined();
  });

  it('reads the box a memo was written in', () => {
    const memo = readMemo(
      annotation('MEMO', {text: '숨'}, {page: 0, x: 0.1, y: 0.2, h: 0.04}),
    );
    expect(memo?.at).toEqual({page: 0, x: 0.1, y: 0.2, h: 0.04});
  });
});

describe('strokes by part', () => {
  it('keeps the part a stroke was drawn on; old strokes show everywhere', () => {
    const body = strokeBody(
      {fileOrder: 0, page: 0},
      [[0, 0]],
      'pen',
      undefined,
      'p1',
    );
    const stroke = readStroke(
      annotation('STROKE', body.contentPayload, body.sourcePosition),
    );
    expect(stroke && onPart(stroke, 'p1')).toBe(true);
    expect(stroke && onPart(stroke, 'p2')).toBe(false);
    const old = readStroke(
      annotation('STROKE', {tool: 'pen'}, {page: 0, points: [[0, 0]]}),
    );
    expect(old && onPart(old, 'p2')).toBe(true);
  });
});
