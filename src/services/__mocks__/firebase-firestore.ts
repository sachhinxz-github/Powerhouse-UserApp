/**
 * Minimal stand-in for `firebase/firestore`.
 *
 * The real package ships ESM that the RN transform does not process, and the
 * logic under test (streaks, durations, exercise shapes) only needs Timestamp
 * arithmetic. Query builders are inert stubs so importing a service module
 * does not explode.
 */

export class Timestamp {
  constructor(public readonly millis: number) {}

  static now() {
    return new Timestamp(Date.now());
  }

  static fromDate(date: Date) {
    return new Timestamp(date.getTime());
  }

  static fromMillis(millis: number) {
    return new Timestamp(millis);
  }

  toMillis() {
    return this.millis;
  }

  toDate() {
    return new Date(this.millis);
  }
}

export class FirestoreError extends Error {
  constructor(public readonly code: string, message?: string) {
    super(message ?? code);
    this.name = 'FirestoreError';
  }
}

const stub = (name: string) => (..._args: unknown[]) => ({ __stub: name });

export const collection = stub('collection');
export const doc = stub('doc');
export const query = stub('query');
export const where = stub('where');
export const orderBy = stub('orderBy');
export const limit = stub('limit');
export const increment = stub('increment');
export const deleteField = stub('deleteField');
export const serverTimestamp = stub('serverTimestamp');
export const writeBatch = stub('writeBatch');

const notImplemented = (name: string) => async () => {
  throw new Error(`${name} is not available in tests`);
};

export const getDoc = notImplemented('getDoc');
export const getDocs = notImplemented('getDocs');
export const setDoc = notImplemented('setDoc');
export const addDoc = notImplemented('addDoc');
export const deleteDoc = notImplemented('deleteDoc');
export const runTransaction = notImplemented('runTransaction');
export const onSnapshot = () => () => undefined;
