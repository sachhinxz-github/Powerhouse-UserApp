import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Local connected mode: both PowerHouse apps talk to the Firebase emulators on
 * the developer's PC instead of production, so admin <-> member flows can be
 * tried end to end with the real security rules and no deploy.
 *
 * Enabled by starting Metro with EXPO_PUBLIC_FIREBASE_EMULATOR set (see
 * `npm run start:local`):
 *   auto       -> the host serving the app (the PC's LAN IP on a phone,
 *                 the page's host on web)
 *   <host/ip>  -> that host
 * Unset in normal builds, so production is never affected.
 */
const resolveHost = (setting: string | undefined): string | null => {
  if (!setting) return null;
  if (setting !== 'auto') return setting;
  if (Platform.OS === 'web') return typeof window !== 'undefined' ? window.location.hostname : 'localhost';
  // Expo Go reaches Metro at "<pc-ip>:<port>"; the emulators run on the same PC.
  const hostUri = Constants.expoConfig?.hostUri ?? '';
  return hostUri.split(':')[0] || 'localhost';
};

export const EMULATOR_HOST = resolveHost(process.env.EXPO_PUBLIC_FIREBASE_EMULATOR);
export const usingEmulator = EMULATOR_HOST !== null;

/** Accounts created by scripts/seed-emulator.mjs (emulator only, never production). */
export const EMULATOR_ACCOUNTS = {
  staff: { email: 'staff@powerhouse.local', password: 'staff123' },
  member: { email: 'member@powerhouse.local', password: 'member123' },
};
