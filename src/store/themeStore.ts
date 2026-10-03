import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

/**
 * The member's appearance choice. "system" follows the phone's dark-mode
 * setting. Stored on the device (not the profile): it is a per-device taste,
 * and it must be known before sign-in so the login screen matches.
 */
export type ThemePreference = 'system' | 'light' | 'dark';

const KEY = 'appearance.theme';

interface ThemeState {
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  load: () => void;
}

export const useThemeStore = create<ThemeState>(set => ({
  preference: 'system',
  setPreference: preference => {
    set({ preference });
    AsyncStorage.setItem(KEY, preference).catch(() => {});
  },
  load: () => {
    // DEV + web only: `?theme=dark|light` overrides, for screenshots and reviews.
    if (__DEV__ && Platform.OS === 'web') {
      const forced = new URLSearchParams(window.location.search).get('theme');
      if (forced === 'dark' || forced === 'light') {
        set({ preference: forced });
        return;
      }
    }
    AsyncStorage.getItem(KEY)
      .then(value => {
        if (value === 'light' || value === 'dark' || value === 'system') set({ preference: value });
      })
      .catch(() => {});
  },
}));
