/**
 * Imagery and video used for decoration.
 *
 * Photographs are remote URLs (Unsplash) rather than bundled files, so the app
 * binary stays small. `expo-image` caches them after first load.
 *
 * NOTE: these are stock photographs, not AI-generated art. If you want
 * AI-generated imagery, generate it with a tool of your choice, drop the files
 * in `assets/images/`, and swap the entries below for `require(...)` calls -
 * every screen reads from this file, so nothing else changes.
 */

import { VENUE_PHOTOS, type ImageRef } from './venue';

const unsplash = (id: string, w = 1200) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

/**
 * Background stills for the login screen.
 *
 * Used by `CinematicBackground` when no video source is configured: it slowly
 * pans and zooms each one and cross-fades between them, which reads like
 * footage without shipping any.
 */
export const LOGIN_BACKDROPS: ImageRef[] = [
  VENUE_PHOTOS['gym-floor'], // the real gym floor
  VENUE_PHOTOS['gym-front'], // the entrance at sunset
  VENUE_PHOTOS['turf-night-1'], // the turf under floodlights
  VENUE_PHOTOS['gym-members-2'],
];

/**
 * Optional video for the login background.
 *
 * Leave `null` to use the animated stills above. To use real footage:
 *   1. put a short, silent, looping clip at `assets/videos/login.mp4`
 *   2. set this to `require('@/assets/videos/login.mp4')`
 * or set it to a remote URL string. Keep it short and small - it loads before
 * the member can sign in.
 */
export const LOGIN_VIDEO: number | string | null = null;

/** Imagery for empty states, so a blank screen still feels designed. */
export const EMPTY_STATE_IMAGES = {
  workouts: unsplash('photo-1517963879433-6ad2b056d712', 800),
  history: unsplash('photo-1549060279-7e168fcee0c2', 800),
  checkIns: unsplash('photo-1540497077202-7c8a3999166f', 800),
};

/** Backdrop behind the membership plan header. */
export const MEMBERSHIP_BACKDROP: ImageRef = VENUE_PHOTOS['gym-members-1'];

/** Backdrop behind the profile identity block. */
export const PROFILE_BACKDROP: ImageRef = VENUE_PHOTOS['gym-floor'];

/** Photo behind the membership card on the home screen. */
export const HOME_HERO_BACKDROP: ImageRef = VENUE_PHOTOS['gym-front'];
