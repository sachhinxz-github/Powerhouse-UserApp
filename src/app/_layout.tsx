import { useEffect } from 'react';
import { DefaultTheme, ThemeProvider, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import OnboardingScreen from '@/components/onboarding-screen';
import LoginScreen from './login';
import { useUserStore } from '../store/userStore';

// Keep the splash screen visible while we determine auth state
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const { user, isLoggedIn, isLoading, initAuthListener } = useUserStore();

  // Initialise Firebase auth listener once
  useEffect(() => {
    const unsubscribe = initAuthListener();
    return () => unsubscribe();
  }, [initAuthListener]);

  // Hide the splash screen as soon as loading finishes (whether logged in or not)
  useEffect(() => {
    if (!isLoading) {
      SplashScreen.hideAsync();
    }
  }, [isLoading]);

  // The app ships a single light palette - see hooks/use-theme.ts
  return (
    <ThemeProvider value={DefaultTheme}>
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
    </ThemeProvider>
  );
}
