import { initializeApp, getApp, getApps } from 'firebase/app';
// @ts-ignore - TS doesn't recognize getReactNativePersistence in some v12 configs
import { getAuth, initializeAuth, Auth, getReactNativePersistence } from 'firebase/auth';
import { getFirestore, initializeFirestore, memoryLocalCache, Firestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// TODO: Replace with your Firebase project configuration
const firebaseConfig = {
  apiKey: "AIzaSyBxCuyZj93RpKgdhlO1133ug9ncXf90JL0",
  authDomain: "powerhouse-project-c4714.firebaseapp.com",
  projectId: "powerhouse-project-c4714",
  storageBucket: "powerhouse-project-c4714.firebasestorage.app",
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
} catch (error) {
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

export { app, auth, db, storage };

