/**
 * Colors and sizes of the pen, highlighter and text tools. Five sizes each, picked as dots
 * (pens), bars (highlighter) or "가" (text); red and blue are offered by default and "+" adds
 * other colors.
 */

export const SIZE_COUNT = 5;

/** Stroke widths in px at fit width, smallest first. */
export const PEN_WIDTHS = [1, 2, 3, 5, 8] as const;
export const HIGHLIGHTER_WIDTHS = [8, 12, 16, 22, 28] as const;
/** Memo letter sizes, in staff-line gaps. */
export const TEXT_SCALES = [1.4, 1.65, 1.9, 2.3, 2.8] as const;

export const HIGHLIGHTER_OPACITY = 0.45;

export const INK = '#111111';
export const RED = '#D93025';
export const BLUE = '#1A5FD0';

/** Colors offered for pens and text before any is added. */
export const BASE_COLORS = [INK, RED, BLUE] as const;
/** Translucent highlighter colors. */
export const HIGHLIGHTER_COLORS = [
  '#FFD60A',
  '#A8E05F',
  '#7CC7FF',
  '#FF9EC7',
] as const;
/** What "+" offers. */
export const EXTRA_COLORS = [
  '#1E8E3E',
  '#F29900',
  '#8E44AD',
  '#8B5A2B',
  '#00897B',
  '#E91E63',
  '#5F6368',
  '#FF6D00',
  '#3949AB',
  '#C0CA33',
  '#6D4C41',
  '#00ACC1',
] as const;
/** Colors kept after "+", newest first. */
export const MAX_CUSTOM_COLORS = 4;

export type InkStyle = {color: string; size: number};

export type PenSettings = {
  /** The three pen slots of the tool bar. */
  pens: [InkStyle, InkStyle, InkStyle];
  highlighter: InkStyle;
  text: InkStyle;
  /** Colors added with "+", newest first. */
  customColors: string[];
  /**
   * Only an Apple Pencil draws and fingers scroll. null until a pencil is first used, which
   * turns it on; after that the tool bar switch decides.
   */
  pencilOnly: boolean | null;
};

export const DEFAULT_PEN_SETTINGS: PenSettings = {
  pens: [
    {color: INK, size: 1},
    {color: RED, size: 1},
    {color: BLUE, size: 1},
  ],
  highlighter: {color: HIGHLIGHTER_COLORS[0], size: 2},
  text: {color: INK, size: 2},
  customColors: [],
  pencilOnly: null,
};

const HEX = /^#[0-9A-Fa-f]{6}$/;

export function isColor(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value);
}

export function isSize(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < SIZE_COUNT
  );
}

function readStyle(value: unknown, fallback: InkStyle): InkStyle {
  if (typeof value !== 'object' || value === null) return fallback;
  const {color, size} = value as Record<string, unknown>;
  return {
    color: isColor(color) ? color : fallback.color,
    size: isSize(size) ? size : fallback.size,
  };
}

/** Settings read back from storage; anything unreadable falls back to the defaults. */
export function readPenSettings(value: unknown): PenSettings {
  const d = DEFAULT_PEN_SETTINGS;
  if (typeof value !== 'object' || value === null) return d;
  const raw = value as Record<string, unknown>;
  const pens = Array.isArray(raw.pens) ? raw.pens : [];
  return {
    pens: [
      readStyle(pens[0], d.pens[0]),
      readStyle(pens[1], d.pens[1]),
      readStyle(pens[2], d.pens[2]),
    ],
    highlighter: readStyle(raw.highlighter, d.highlighter),
    text: readStyle(raw.text, d.text),
    customColors: Array.isArray(raw.customColors)
      ? raw.customColors.filter(isColor).slice(0, MAX_CUSTOM_COLORS)
      : [],
    pencilOnly: typeof raw.pencilOnly === 'boolean' ? raw.pencilOnly : null,
  };
}

/** Adds a color picked with "+" in front of the others, without duplicates. */
export function addCustomColor(list: string[], color: string): string[] {
  return [color, ...list.filter(c => c !== color)].slice(0, MAX_CUSTOM_COLORS);
}
