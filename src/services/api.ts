import { create } from 'axios';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { auth } from './firebaseConfig';

/**
 * Base URL of the PowerHouse backend (backend/server.js), which listens on
 * port 3001 and serves routes at the root (no /api prefix).
 *
 * On a physical device `localhost` is the device itself, so we reuse the LAN
 * address Expo is already serving the bundle from. Set EXPO_PUBLIC_API_URL to
 * override this entirely when pointing at a deployed backend.
 */
const BACKEND_PORT = 3001;

export const getBaseUrl = () => {
  const override = process.env.EXPO_PUBLIC_API_URL;
  if (override) return override.replace(/\/$/, '');

  if (Platform.OS === 'web') return `http://localhost:${BACKEND_PORT}`;

  // The IP Expo is currently serving from, which the device can already reach.
  const debuggerHost = Constants.expoConfig?.hostUri;
  const host = debuggerHost?.split(':')[0];

  if (!host) {
    // Fallback for emulators: Android maps the host machine to 10.0.2.2.
    return Platform.OS === 'android'
      ? `http://10.0.2.2:${BACKEND_PORT}`
      : `http://localhost:${BACKEND_PORT}`;
  }

  return `http://${host}:${BACKEND_PORT}`;
};

export const api = create({
  baseURL: getBaseUrl(),
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000, // 10 seconds
});

// Signed-in requests carry the member's Firebase ID token; the backend's paid
// routes (AI) refuse anything without one. getIdToken() refreshes it when due.
api.interceptors.request.use(async config => {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});
