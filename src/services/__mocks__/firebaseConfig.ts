/**
 * Stand-in for the real Firebase handles.
 *
 * Modules like `checkins.ts` mix pure helpers (streaks, day keys, QR parsing)
 * with Firestore calls. The helpers are what we unit-test, so the module still
 * has to import without reaching for credentials or the network.
 */
export const app = {} as never;
export const auth = {} as never;
export const db = {} as never;
export const storage = {} as never;
