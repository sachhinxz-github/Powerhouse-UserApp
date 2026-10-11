import { Platform } from 'react-native';

const LightColors = {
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

  /** Second stop of the screen wash (white in light mode). */
  screenMid: '#ffffff',
  /** Text and icons on brand fills, photos and fixed dark cards: white in both modes. */
  onBrand: '#FFFFFF',
  /** Secondary text and icons on brand or photo surfaces; the same in both schemes. */
  onBrandSoft: 'rgba(255,255,255,0.8)',
};

export type Palette = typeof LightColors;

/**
 * Dark palette. Token *roles* are kept, not literal colours: `primary` is the
 * strongest ink (light here), `textOnDark` is text on a `primary` fill (dark
 * here), so every existing screen inverts correctly without edits.
 */
const DarkColors: Palette = {
  primary: '#F1E9E9',
  accent: '#C44EC4',
  softPink: '#E491C9',
  background: '#0E0F24',
  surface: '#1B1D3F',
  border: 'rgba(241,233,233,0.12)',

  accentSoft: 'rgba(196,78,196,0.20)',
  primarySoft: 'rgba(241,233,233,0.08)',
  overlay: 'rgba(0,0,0,0.6)',
  skeleton: 'rgba(241,233,233,0.10)',

  textOnDark: '#15173D',
  textSubtleOnDark: '#6B2A6B',
  textPrimary: '#F1E9E9',
  textMuted: 'rgba(241,233,233,0.6)',

  activeGreen: '#4ade80',
  activeBg: 'rgba(34,197,94,0.18)',
  activeText: '#86efac',
  expiringAmber: '#fbbf24',
  expiringBg: 'rgba(245,158,11,0.18)',
  expiringText: '#fcd34d',
  expiredRed: '#f87171',
  expiredBg: 'rgba(239,68,68,0.18)',
  expiredText: '#fca5a5',
  pausedGray: '#9ca3af',
  pausedBg: 'rgba(156,163,175,0.15)',
  pausedText: '#d1d5db',

  info: '#60a5fa',
  infoSoft: 'rgba(96,165,250,0.15)',

  screenMid: '#151735',
  onBrand: '#FFFFFF',
  /** Secondary text and icons on brand or photo surfaces; the same in both schemes. */
  onBrandSoft: 'rgba(255,255,255,0.8)',
};

// ---- Active scheme -------------------------------------------------------------

export type ColorScheme = 'light' | 'dark';

let activeScheme: ColorScheme = 'light';
/** Bumped on every switch so `themed()` style sheets know to rebuild. */
let themeVersion = 0;

export const getColorScheme = () => activeScheme;

/**
 * Switches the palette. Callers must re-render the tree afterwards (the root
 * layout remounts on scheme change) so components read the new values.
 */
export const setColorScheme = (scheme: ColorScheme) => {
  if (scheme === activeScheme) return;
  activeScheme = scheme;
  themeVersion += 1;
};

/**
 * Live colour tokens. Each property reads from the active palette, so
 * `Colors.primary` in a render function always matches the current scheme.
 */
export const Colors = Object.defineProperties(
  {} as Palette,
  Object.fromEntries(
    (Object.keys(LightColors) as (keyof Palette)[]).map(key => [
      key,
      { enumerable: true, get: () => (activeScheme === 'dark' ? DarkColors : LightColors)[key] },
    ]),
  ),
);

/**
 * Wraps a module-level style sheet so it is rebuilt after a scheme change:
 *   const styles = themed(() => StyleSheet.create({ card: { backgroundColor: Colors.surface } }));
 * Usage (`styles.card`, spreading, arrays) is unchanged.
 */
export function themed<T extends object>(factory: () => T): T {
  let cache: T | null = null;
  let builtFor = -1;
  const current = () => {
    if (!cache || builtFor !== themeVersion) {
      cache = factory();
      builtFor = themeVersion;
    }
    return cache;
  };
  return new Proxy({} as T, {
    get: (_t, prop) => (current() as any)[prop],
    has: (_t, prop) => prop in current(),
    ownKeys: () => Reflect.ownKeys(current()),
    getOwnPropertyDescriptor: (_t, prop) => {
      const descriptor = Object.getOwnPropertyDescriptor(current(), prop);
      return descriptor ? { ...descriptor, configurable: true } : undefined;
    },
  });
}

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
