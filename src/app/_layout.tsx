import { useEffect } from 'react';
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import LoginScreen from './login';
import { useUserStore } from '../store/userStore';

// Keep the splash screen visible while we determine auth state
SplashScreen.preventAutoHideAsync();

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const { isLoggedIn, isLoading, initAuthListener } = useUserStore();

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

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AnimatedSplashOverlay />
      {/* Render the main UI only after the splash is hidden */}
      {!isLoading && (isLoggedIn ? <AppTabs /> : <LoginScreen />)}
    </ThemeProvider>
  );
}
