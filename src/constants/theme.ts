import { Platform } from 'react-native';

export const Colors = {
  primary: '#15173D',
  accent: '#982598',
  softPink: '#E491C9',
  background: '#F1E9E9',
  surface: '#FFFFFF',
  border: 'rgba(21,23,61,0.1)',

  // Subtle fills for icon chips and tinted panels, so screens stop
  // hand-rolling rgba(152,37,152,0.1) in a dozen places.
  accentSoft: 'rgba(152,37,152,0.10)',
  primarySoft: 'rgba(21,23,61,0.06)',
  overlay: 'rgba(21,23,61,0.45)',
  skeleton: 'rgba(21,23,61,0.08)',

  // Text
  textOnDark: '#F1E9E9',
  textSubtleOnDark: '#E491C9',
  textPrimary: '#15173D',
  textMuted: 'rgba(21,23,61,0.5)',

  // Status
  activeGreen: '#22c55e',
  activeBg: '#dcfce7',
  activeText: '#15803d',
  expiringAmber: '#f59e0b',
  expiringBg: '#fef3c7',
  expiringText: '#92400e',
  expiredRed: '#ef4444',
  expiredBg: '#fee2e2',
  expiredText: '#991b1b',
  pausedGray: '#9ca3af',
  pausedBg: '#f3f4f6',
  pausedText: '#374151',

  info: '#3b82f6',
  infoSoft: 'rgba(59,130,246,0.10)',
};

export type ThemeColor = keyof typeof Colors;

/**
 * One type scale for the whole app.
 *
 * The previous scale had two competing systems: a `Typography` object topping
 * out at 24px, and inline styles where `title` was 48px and `subtitle` 32px.
 * Screens used `title` for page headers and `subtitle` for section headers, so
 * a section label rendered larger than a page heading elsewhere. These sizes
 * are a single consistent ramp, and every name is unchanged so screens did not
 * need rewriting.
 */
export const Typography = {
  display:          { fontSize: 32, lineHeight: 38, fontWeight: '700' as const, letterSpacing: -0.5 },
  title:            { fontSize: 28, lineHeight: 34, fontWeight: '700' as const, letterSpacing: -0.4 },
  subtitle:         { fontSize: 19, lineHeight: 25, fontWeight: '700' as const, letterSpacing: -0.2 },
  heading1:         { fontSize: 24, lineHeight: 30, fontWeight: '700' as const, letterSpacing: -0.3 },
  heading2:         { fontSize: 20, lineHeight: 26, fontWeight: '700' as const, letterSpacing: -0.2 },
  heading3:         { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  default:          { fontSize: 16, lineHeight: 24, fontWeight: '400' as const },
  defaultSemiBold:  { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  body:             { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  small:            { fontSize: 13, lineHeight: 18, fontWeight: '500' as const },
  smallBold:        { fontSize: 13, lineHeight: 18, fontWeight: '700' as const },
  caption:          { fontSize: 12, lineHeight: 16, fontWeight: '400' as const },
  label:            { fontSize: 11, lineHeight: 14, fontWeight: '700' as const, letterSpacing: 0.6 },
};

export const Layout = {
  radius: { sm: 8, md: 12, lg: 16, xl: 22, full: 999 },
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
  cardPadding: 14,
};

/**
 * Cross-platform elevation.
 *
 * React Native's `shadow*` props are deprecated on web (they log a warning and
 * render nothing), while `boxShadow` is not supported on older native targets.
 * Spreading one of these gives a real shadow on every platform.
 */
const elevation = (y: number, blur: number, opacity: number, android: number) =>
  Platform.select({
    web: { boxShadow: `0px ${y}px ${blur}px rgba(21, 23, 61, ${opacity})` },
    default: {
      shadowColor: '#15173D',
      shadowOffset: { width: 0, height: y },
      shadowOpacity: opacity,
      shadowRadius: blur,
      elevation: android,
    },
  }) as object;

export const Elevation = {
  /** Resting cards and list rows. */
  sm: elevation(2, 8, 0.05, 2),
  /** Raised cards, menu groups. */
  md: elevation(4, 14, 0.07, 4),
  /** Hero cards, floating bars, modals. */
  lg: elevation(10, 24, 0.12, 10),
};

export const BottomTabInset = 80;
export const MaxContentWidth = 800;
export const Spacing = Layout.spacing;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});
