import { create } from 'zustand';
import { onAuthStateChanged, signOut as firebaseSignOut, User as FirebaseUser, Unsubscribe } from 'firebase/auth';
import { Alert } from 'react-native';
import { NO_PLAN_LABEL } from '@/constants/membership';
import { auth } from '../services/firebaseConfig';
import { DEMO_USER_ID, isDemoMode, setDemoMode } from '../services/demo';
import { useContentStore } from './contentStore';
import type { ReminderSchedule } from '../services/push';
import { getUserProfile, saveUserProfile, UserProfile, PaymentMethod, type ActiveProgram } from '../services/firestore';

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  isOnboarded?: boolean;
  age?: string;
  gender?: string;
  height?: string;
  weight?: string;
  fitnessGoal?: string;
  fitnessLevel?: string;
  workoutPreferences?: string[];
  membershipPlan: string;
  membershipExpiry: string;
  avatar: string | null;
  notificationPreferences?: {
    /** @deprecated Class booking was removed; kept so old documents still parse. */
    classReminders?: boolean;
    promotions: boolean;
    workoutSummaries: boolean;
  };
  /** Plan id the member last requested, pending staff confirmation. */
  pendingPlanId?: string | null;
  notificationChannels?: {
    push: boolean;
    email: boolean;
    sms: boolean;
  };
  pushToken?: string | null;
  paymentMethods?: PaymentMethod[];
  /** Workout ids (catalogue or custom) the member starred. */
  favoriteWorkoutIds?: string[];
  /** Multi-week program the member is following, if any. */
  activeProgram?: ActiveProgram | null;
  /** Weekly local workout reminders. */
  workoutReminders?: ReminderSchedule;
}

interface UserState {
  user: User | null;
  isLoggedIn: boolean;
  isLoading: boolean;
  initAuthListener: () => Unsubscribe;
  setUser: (user: FirebaseUser | null) => Promise<void>;
  /** Persists only the supplied fields. Rolls back local state and rethrows if the write fails. */
  updateUser: (data: Partial<User>) => Promise<void>;
  logout: () => Promise<void>;
  /** DEV ONLY: sign in as a local demo member with no Firebase access. */
  enterDemoMode: () => void;
}

export const useUserStore = create<UserState>((set, get) => ({
  user: null,
  isLoggedIn: false,
  isLoading: true,

  setUser: async (firebaseUser: FirebaseUser | null) => {
    // The demo session has no Firebase user; auth events must not end it.
    if (isDemoMode()) return;
    try {
      if (firebaseUser) {
        let profile: UserProfile | null = await getUserProfile(firebaseUser.uid);

        if (!profile) {
          // If it's a new user, create a default profile in Firestore
          profile = {
            id: firebaseUser.uid,
            name: firebaseUser.displayName || 'Gym Member',
            email: firebaseUser.email || '',
            isOnboarded: false,
            membershipPlan: NO_PLAN_LABEL,
            membershipExpiry: 'N/A',
            avatar: firebaseUser.photoURL,
            notificationPreferences: {
              promotions: false,
              workoutSummaries: true,
            },
            paymentMethods: [],
          };
          await saveUserProfile(firebaseUser.uid, profile);
        }

        set({
          user: profile,
          isLoggedIn: true,
          isLoading: false,
        });
      } else {
        set({
          user: null,
          isLoggedIn: false,
          isLoading: false,
        });
      }
    } catch (error: any) {
      console.error('Error fetching user profile:', error);
      Alert.alert('Profile Error', error.message || 'Unknown error fetching profile');
      // Fallback state so the app doesn't stay stuck on a blank screen
      set({
        user: null,
        isLoggedIn: false,
        isLoading: false,
      });
    }
  },

  initAuthListener: () => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      await useUserStore.getState().setUser(firebaseUser);
    });
    return unsubscribe;
  },

  updateUser: async (data: Partial<User>) => {
    const previousUser = get().user;
    if (!previousUser) return;

    // Apply optimistically so the UI stays responsive...
    set({ user: { ...previousUser, ...data } });

    try {
      // ...but persist only the fields that actually changed. Writing the whole
      // user object re-uploaded the base64 avatar on every unrelated edit.
      await saveUserProfile(previousUser.id, data);
    } catch (error) {
      // Roll back so the UI never shows a save that didn't happen, and let the
      // calling screen surface the failure to the member.
      set({ user: previousUser });
      console.error('Failed to update user profile in Firestore:', error);
      throw error;
    }
  },

  enterDemoMode: () => {
    setDemoMode(true);
    set({
      user: {
        id: DEMO_USER_ID,
        name: 'Demo Member',
        email: 'demo@powerhouse.local',
        phone: '98400 12345',
        isOnboarded: true,
        fitnessLevel: 'Intermediate',
        fitnessGoal: 'Build muscle',
        workoutPreferences: ['Strength', 'HIIT'],
        membershipPlan: 'Gym membership - Quarterly',
        membershipExpiry: 'Dec 31, 2026',
        avatar: null,
        favoriteWorkoutIds: ['upper-body-pump'],
        activeProgram: {
          programId: 'beginner-strength',
          startedAt: new Date().toISOString(),
          completedDays: ['w1d1', 'w1d2'],
        },
      },
      isLoggedIn: true,
      isLoading: false,
    });
    useContentStore.setState({
      announcements: [
        {
          id: 'demo-announcement',
          title: 'Sunrise yoga this weekend',
          body: 'Join us Saturday at 6:30 am. Mats provided. (Demo announcement)',
          pinned: true,
          published: true,
        },
      ],
    });
  },

  logout: async () => {
    if (isDemoMode()) {
      setDemoMode(false);
      set({ user: null, isLoggedIn: false, isLoading: false });
      return;
    }
    try {
      await firebaseSignOut(auth);
    } catch (error) {
      console.error('Logout failed', error);
    }
  },
}));
