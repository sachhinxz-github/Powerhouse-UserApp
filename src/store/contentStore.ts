import { create } from 'zustand';

import { EXERCISE_LIBRARY, type LibraryExercise } from '@/constants/exercise-library';
import { MEMBERSHIP_PLANS, type MembershipPlan } from '@/constants/membership';
import { PROGRAMS, type Program } from '@/constants/programs';
import {
  subscribeToAnnouncements,
  subscribeToAppConfig,
  subscribeToExercises,
  subscribeToPrograms,
  type Announcement,
  type AppConfig,
} from '../services/content';

/**
 * Staff-managed content with built-in fallbacks. The app ships with the
 * original plans, programs and exercise guides, and switches to whatever the
 * admin app has published as soon as Firestore answers. An empty collection
 * keeps the built-ins, so a fresh project never shows blank screens.
 */
interface ContentState {
  programs: Program[];
  exercises: LibraryExercise[];
  plans: MembershipPlan[];
  announcements: Announcement[];
  config: AppConfig;
  /** Subscribes to every content source; returns one unsubscribe. */
  start: () => () => void;
}

const warn = (what: string) => (error: unknown) =>
  console.warn(`Could not load ${what}; using built-in content.`, error);

export const useContentStore = create<ContentState>(set => ({
  programs: PROGRAMS,
  exercises: EXERCISE_LIBRARY,
  plans: MEMBERSHIP_PLANS,
  announcements: [],
  config: {},

  start: () => {
    const unsubscribers = [
      subscribeToPrograms(items => set({ programs: items.length ? items : PROGRAMS }), warn('programs')),
      subscribeToExercises(
        items => set({ exercises: items.length ? items : EXERCISE_LIBRARY }),
        warn('exercise library'),
      ),
      subscribeToAnnouncements(items => set({ announcements: items }), warn('announcements')),
      subscribeToAppConfig(
        config =>
          set({
            config,
            plans: config.membershipPlans?.length ? config.membershipPlans : MEMBERSHIP_PLANS,
          }),
        warn('app settings'),
      ),
    ];
    return () => unsubscribers.forEach(unsubscribe => unsubscribe());
  },
}));
