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
} as const;

/** Width below which the sidebar becomes a bottom bar (phones). */
export const WIDE_LAYOUT_MIN_WIDTH = 768;

/** Max width of the main content column on wide screens. */
export const CONTENT_MAX_WIDTH = 760;
