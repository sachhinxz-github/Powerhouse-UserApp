import { initializeApp, getApp, getApps } from 'firebase/app';
// @ts-ignore - TS doesn't recognize getReactNativePersistence in some v12 configs
import { getAuth, initializeAuth, Auth, getReactNativePersistence, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, initializeFirestore, memoryLocalCache, Firestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { EMULATOR_HOST } from './emulator';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Public web config for the powerhouse-project-c4714 Firebase project. These
// values are not secrets: the security rules in firestore.rules protect data.
const firebaseConfig = {
  apiKey: "AIzaSyBxCuyZj93RpKgdhlO1133ug9ncXf90JL0",
  authDomain: "powerhouse-project-c4714.firebaseapp.com",
  projectId: "powerhouse-project-c4714",
  storageBucket: "powerhouse-project-c4714.appspot.com",
  messagingSenderId: "119005605613",
  appId: "1:119005605613:web:91a998052081726eeaa6e4",
  measurementId: "G-5M71CMB3CG"
};

// Initialize Firebase App
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

let auth: Auth;
try {
  // Try to initialize with persistence
  auth = initializeAuth(app, {
    // @ts-ignore - TS doesn't recognize getReactNativePersistence in some v12 configs
    persistence: getReactNativePersistence(AsyncStorage)
  });
} catch {
  // If already initialized, get the existing instance
  auth = getAuth(app);
}

let db: Firestore;
try {
  db = initializeFirestore(app, {
    localCache: memoryLocalCache(),
    experimentalAutoDetectLongPolling: true
  });
  console.log('Firestore initialized with auto-detect long polling and memory cache.');
} catch (error: any) {
  console.log('Falling back to getFirestore because initializeFirestore failed:', error.message);
  db = getFirestore(app);
}

let storage = getStorage(app);

// Local connected mode (npm run start:local): use the emulators on this PC.
if (EMULATOR_HOST) {
  try {
    connectAuthEmulator(auth, `http://${EMULATOR_HOST}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, EMULATOR_HOST, 8080);
    connectStorageEmulator(storage, EMULATOR_HOST, 9199);
    console.log(`Using Firebase emulators at ${EMULATOR_HOST}.`);
  } catch (error) {
    // Fast refresh re-runs this module; the SDK refuses a second connect.
    console.warn('Firebase emulators already connected:', (error as Error).message);
  }
}

export { app, auth, db, storage };

