import { Colors } from '@/constants/theme';
import { useThemeStore } from '../store/themeStore';

/**
 * The active palette. `Colors` is live (it reads the current scheme) and the
 * root layout remounts the tree when the scheme changes, so components may
 * also import `Colors` directly; this hook additionally re-renders the caller
 * when the member changes their appearance setting.
 */
export function useTheme() {
  useThemeStore(s => s.preference);
  return Colors;
}
