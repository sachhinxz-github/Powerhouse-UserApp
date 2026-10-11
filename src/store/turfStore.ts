import { useMemo } from 'react';
import { create } from 'zustand';

import { DEFAULT_SETTINGS, type BookingOffer, type PricingRule, type SpecialDate, type TurfContext, type TurfSettings } from '@/turf-engine';
import { subscribeToBookingConfig } from '../services/turf-booking';
import {
  subscribeToTurfConfig,
  subscribeToTurfList,
  type TurfContent,
  type TurfHours,
  type TurfListKey,
  type TurfProfile,
  type TurfUi,
} from '../services/turf';

/**
 * Live Sports Zone content and booking configuration. Deliberately has NO
 * built-in fallbacks (unlike the gym contentStore): until staff publish
 * something, the Sports tab stays hidden and empty sections are skipped.
 */
interface TurfState extends TurfContent {
  /** Booking settings; null until staff have saved them (booking is not open before that). */
  settings: TurfSettings | null;
  pricing: PricingRule[];
  specials: SpecialDate[];
  /** True once the profile document has answered (exists or not). */
  loaded: boolean;
  start: () => () => void;
}

const EMPTY: TurfContent & Pick<TurfState, 'settings' | 'pricing' | 'specials'> = {
  profile: null,
  ui: {},
  hours: {},
  sports: [],
  facilities: [],
  gallery: [],
  banners: [],
  offers: [],
  faqs: [],
  programs: [],
  settings: null,
  pricing: [],
  specials: [],
};

const warn = (what: string) => (error: unknown) => console.warn(`Could not load Sports Zone ${what}.`, error);

const LISTS: TurfListKey[] = ['sports', 'facilities', 'gallery', 'banners', 'offers', 'faqs', 'programs'];

export const useTurfStore = create<TurfState>(set => ({
  ...EMPTY,
  loaded: false,

  start: () => {
    const unsubscribers = [
      subscribeToTurfConfig<TurfProfile>(
        'profile',
        profile => set({ profile, loaded: true }),
        error => {
          set({ loaded: true });
          warn('profile')(error);
        },
      ),
      subscribeToTurfConfig<TurfUi>('ui', ui => set({ ui: ui ?? {} }), warn('layout')),
      subscribeToTurfConfig<TurfHours>('hours', hours => set({ hours: hours ?? {} }), warn('hours')),
      subscribeToBookingConfig(config => set(config), warn('booking settings')),
      ...LISTS.map(key => subscribeToTurfList(key, items => set({ [key]: items } as Partial<TurfState>), warn(key))),
    ];
    return () => {
      unsubscribers.forEach(unsubscribe => unsubscribe());
      set({ ...EMPTY, loaded: false });
    };
  },
}));

/**
 * Everything the booking engine needs (settings, hours, special dates,
 * pricing rules, offers), as one stable object for buildSlots(), quote()
 * and friends.
 */
export function useTurfContext(): TurfContext {
  const settings = useTurfStore(s => s.settings);
  const hours = useTurfStore(s => s.hours);
  const specials = useTurfStore(s => s.specials);
  const pricing = useTurfStore(s => s.pricing);
  const offers = useTurfStore(s => s.offers);
  return useMemo(
    () => ({ settings: settings ?? DEFAULT_SETTINGS, hours, specials, pricing, offers: offers as BookingOffer[] }),
    [settings, hours, specials, pricing, offers],
  );
}
