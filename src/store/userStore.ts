import { create } from 'zustand';
import { onAuthStateChanged, signOut as firebaseSignOut, User as FirebaseUser, Unsubscribe } from 'firebase/auth';
import { Alert } from 'react-native';
import { auth } from '../services/firebaseConfig';
import { getUserProfile, saveUserProfile, UserProfile, PaymentMethod } from '../services/firestore';

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  membershipPlan: string;
  membershipExpiry: string;
  avatar: string | null;
  notificationPreferences?: {
    classReminders: boolean;
    promotions: boolean;
    workoutSummaries: boolean;
  };
  paymentMethods?: PaymentMethod[];
}

interface UserState {
  user: User | null;
  isLoggedIn: boolean;
  isLoading: boolean;
  initAuthListener: () => Unsubscribe;
  setUser: (user: FirebaseUser | null) => Promise<void>;
  updateUser: (data: Partial<User>) => Promise<void>;
  logout: () => Promise<void>;
}

export const useUserStore = create<UserState>((set) => ({
  user: null,
  isLoggedIn: false,
  isLoading: true,
  
  setUser: async (firebaseUser: FirebaseUser | null) => {
    try {
      if (firebaseUser) {
        let profile = await getUserProfile(firebaseUser.uid);
        
        if (!profile) {
          // If it's a new user, create a default profile in Firestore
          profile = {
            id: firebaseUser.uid,
            name: firebaseUser.displayName || 'Gym Member',
            email: firebaseUser.email || '',
            membershipPlan: 'Basic Membership',
            membershipExpiry: 'N/A',
            avatar: firebaseUser.photoURL,
            notificationPreferences: {
              classReminders: true,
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
    const currentUser = useUserStore.getState().user;
    if (!currentUser) return;
    
    const updatedUser = { ...currentUser, ...data };
    set({ user: updatedUser });
    
    try {
      await saveUserProfile(currentUser.id, updatedUser);
    } catch (error) {
      console.error('Failed to update user profile in Firestore:', error);
    }
  },

  logout: async () => {
    try {
      await firebaseSignOut(auth);
    } catch (error) {
      console.error('Logout failed', error);
    }
  },
}));
