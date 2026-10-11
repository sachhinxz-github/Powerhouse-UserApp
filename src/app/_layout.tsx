import { useEffect } from 'react';
import { DarkTheme, DefaultTheme, ThemeProvider, Stack, useRouter, type ErrorBoundaryProps } from 'expo-router';
import { LogBox, Platform, Pressable, Text, useColorScheme, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import OnboardingScreen from '@/components/onboarding-screen';
import LoginScreen from './login';
import { useUserStore } from '../store/userStore';
import { flushPendingLogs } from '../services/offline';
import { useContentStore } from '../store/contentStore';
import { useTurfStore } from '../store/turfStore';
import { subscribeToUserProfile } from '../services/firestore';
import { subscribeToNotificationTaps } from '../services/push';
import { EMULATOR_ACCOUNTS, usingEmulator } from '../services/emulator';
import { auth } from '../services/firebaseConfig';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { Colors, setColorScheme, Spacing } from '@/constants/theme';
import { useThemeStore } from '../store/themeStore';

// Expo Go on Android cannot receive remote push; the library says so on every
// launch. The app already works without it (see services/push.ts), so keep that
// known notice from covering the tab bar during development.
LogBox.ignoreLogs(['expo-notifications: Android Push notifications']);

// Keep the splash screen visible while we determine auth state
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const { user, isLoggedIn, isLoading, initAuthListener } = useUserStore();

  // Appearance: the member's choice, or the phone's setting for "system".
  const preference = useThemeStore(s => s.preference);
  const systemScheme = useColorScheme();
  const scheme = preference === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : preference;
  // Must run before children render so every screen reads the right palette.
  setColorScheme(scheme);
  useEffect(() => useThemeStore.getState().load(), []);

  // DEV + web only: `?demo=1` opens straight into demo mode (screenshots, walkthroughs).
  useEffect(() => {
    if (__DEV__ && Platform.OS === 'web' && /[?&]demo=1\b/.test(window.location.search)) {
      useUserStore.getState().enterDemoMode();
    }
    // DEV + web + local emulator only: `?as=member` signs in the seeded account.
    if (__DEV__ && Platform.OS === 'web' && usingEmulator && /[?&]as=member\b/.test(window.location.search)) {
      const { email, password } = EMULATOR_ACCOUNTS.member;
      signInWithEmailAndPassword(auth, email, password).catch(error => console.warn('Emulator sign-in failed', error));
    }
  }, []);

  // Initialise Firebase auth listener once
  useEffect(() => {
    const unsubscribe = initAuthListener();
    return () => unsubscribe();
  }, [initAuthListener]);

  // Tapping a reminder opens the screen it points at.
  const router = useRouter();
  useEffect(() => subscribeToNotificationTaps(url => router.push(url as any)), [router]);

  // Staff-managed content (programs, plans, announcements...) once signed in;
  // Firestore rules only let signed-in members read it.
  const signedIn = isLoggedIn && !!user;
  useEffect(() => {
    if (!signedIn) return;
    return useContentStore.getState().start();
  }, [signedIn]);

  // Sports Zone content (turf + coaching), also staff-managed and live.
  useEffect(() => {
    if (!signedIn) return;
    return useTurfStore.getState().start();
  }, [signedIn]);

  // Keep the profile in step with staff edits made in the admin app.
  const profileId = signedIn ? user!.id : null;
  useEffect(() => {
    if (!profileId) return;
    return subscribeToUserProfile(
      profileId,
      profile => {
        if (profile) useUserStore.setState(state => ({ user: state.user ? { ...state.user, ...profile } : state.user }));
      },
      error => console.warn('Live profile updates unavailable:', error),
    );
  }, [profileId]);

  // Push any workouts that were saved while offline.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    flushPendingLogs(userId)
      .then(count => count > 0 && console.log(`Synced ${count} offline workout log(s).`))
      .catch(error => console.warn('Offline log sync failed:', error));
  }, [userId]);

  // Hide the splash screen as soon as loading finishes (whether logged in or not)
  useEffect(() => {
    if (!isLoading) {
      SplashScreen.hideAsync();
    }
  }, [isLoading]);

  return (
    <ThemeProvider
      value={
        scheme === 'dark'
          ? { ...DarkTheme, colors: { ...DarkTheme.colors, background: Colors.background, card: Colors.surface, primary: Colors.accent } }
          : DefaultTheme
      }
    >
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {/* Keyed on the scheme: switching remounts the tree so every screen,
          including module-level styles, picks up the new palette. */}
      <View key={scheme} style={{ flex: 1, backgroundColor: Colors.background }}>
      <AnimatedSplashOverlay />

      {/*
        Auth gate. The authenticated tree is a Stack whose first screen is the
        `(tabs)` group, so every other route (book, wod, check-in, history, the
        session player, profile detail pages) can be pushed on top of the tabs.

        This used to render the tab navigator directly, which meant there was no
        stack to push onto and router.push() to any non-tab route silently did
        nothing - every screen outside the three tabs was unreachable.
      */}
      {!isLoading && (
        isLoggedIn && user ? (
          user.isOnboarded === false ? (
            <OnboardingScreen />
          ) : (
            <Stack
              screenOptions={{
                headerShown: false,
                animation: 'slide_from_right',
                contentStyle: { backgroundColor: 'transparent' },
              }}
            >
              <Stack.Screen name="(tabs)" />
            </Stack>
          )
        ) : (
          <LoginScreen />
        )
      )}
      </View>
    </ThemeProvider>
  );
}

/**
 * Last line of defence: a render crash anywhere shows this instead of a white
 * screen, with a way to recover. Expo Router wraps the route tree in it.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  console.error('Unhandled render error:', error);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, backgroundColor: Colors.background, gap: Spacing.md }}>
      <Text style={{ fontSize: 44 }}>😵</Text>
      <Text style={{ fontSize: 20, fontWeight: '700', color: Colors.primary, textAlign: 'center' }}>
        Something went wrong
      </Text>
      <Text style={{ fontSize: 15, color: Colors.textMuted, textAlign: 'center' }}>
        The app hit an unexpected error. Your saved workouts are safe.
      </Text>
      <Pressable
        onPress={retry}
        accessibilityRole="button"
        style={{ backgroundColor: Colors.accent, paddingVertical: Spacing.md, paddingHorizontal: Spacing.xl, borderRadius: 999 }}
      >
        <Text style={{ color: Colors.onBrand, fontWeight: '700' }}>Try again</Text>
      </Pressable>
    </View>
  );
}
