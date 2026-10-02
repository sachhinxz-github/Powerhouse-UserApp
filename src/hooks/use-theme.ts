import { Colors } from '@/constants/theme';

/**
 * PowerHouse ships a single light palette. Every screen imports `Colors`
 * directly and the brand gradients assume a light ground, so there is no dark
 * variant to switch to — this hook exists so themed components have one place
 * to read from if a dark palette is added later.
 *
 * If you do add one, define a dark `Colors` object here and switch on
 * `useColorScheme()`; do not reintroduce a partial dark mode where the
 * navigation chrome flips but the screens stay light.
 */
export function useTheme() {
  return Colors;
}
