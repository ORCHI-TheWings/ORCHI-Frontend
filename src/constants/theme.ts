/**
 * Light-only palette taken from the mockups (white background, black buttons, gray sidebar).
 * Dark mode is not decided, so app.json pins userInterfaceStyle to light.
 */
export const Colors = {
  text: '#111111',
  textMuted: '#666666',
  textFaint: '#999999',
  background: '#ffffff',
  surface: '#f2f2f2',
  surfaceStrong: '#e2e2e2',
  border: '#d4d4d4',
  borderStrong: '#999999',
  primary: '#222222',
  onPrimary: '#ffffff',
  /** Errors on login/sign-up: red border and message (passes 4.5:1 on white). */
  danger: '#D92D20',
  /** Filled input background on login/sign-up. */
  fieldFill: '#F2F2F4',
  /** Secondary text on login/sign-up (passes 4.5:1 on white). */
  textSecondary: '#5F5F63',
  /** Hairlines and outlined cards/buttons (mockup canvas). */
  line: '#E4E4E7',
  /** Warnings that must not be missed mid-practice (no microphone, no judgment). */
  warning: '#8A6400',
  warningSurface: '#FFF6DC',
  /** Sidebar and score backdrop. */
  sidebar: '#F7F7F8',
  /** Selected menu item background. */
  navSelected: '#E6E6EA',
} as const;

/**
 * Judgment marks on the score: wrong notes only, by kind. Muted so the score stays calm;
 * every mark also has a symbol, so color is never the only signal.
 */
export const JudgmentColors = {
  pitch: '#B8432F',
  rhythm: '#2E5E9E',
  entry: '#8A6400',
  dynamics: '#6B4C9A',
  /** A note the recognizer was unsure of (editor). */
  uncertain: '#8A6400',
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const Radius = {
  sm: 4,
  md: 6,
  /** Buttons, inputs, segmented controls (same as login/sign-up). */
  lg: 12,
  /** Cards and dialogs. */
  xl: 16,
  pill: 999,
} as const;

/** Width below which the sidebar becomes a bottom bar (phones). */
export const WIDE_LAYOUT_MIN_WIDTH = 768;

/** Max width of the main content column on wide screens. */
export const CONTENT_MAX_WIDTH = 760;
