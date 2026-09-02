import { initializeApp, getApp, getApps } from 'firebase/app';
import { getAuth, initializeAuth, Auth } from 'firebase/auth';
import { getFirestore, initializeFirestore, memoryLocalCache, Firestore } from 'firebase/firestore';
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

let auth: Auth = getAuth(app);


let db: Firestore = getFirestore(app);

export { app, auth, db };

