/**
 * Real photos of the gym and the turf, bundled with the app so they load
 * instantly and work offline. Staff-managed content can point at one with an
 * `asset:<key>` image URL (for example `asset:turf-night-1`); anything else is
 * treated as a normal web image.
 */
export const VENUE_PHOTOS = {
  'gym-front': require('../../assets/images/venue/gym-front.jpg'),
  'gym-floor': require('../../assets/images/venue/gym-floor.jpg'),
  'gym-members-1': require('../../assets/images/venue/gym-members-1.jpg'),
  'gym-members-2': require('../../assets/images/venue/gym-members-2.jpg'),
  'gym-members-3': require('../../assets/images/venue/gym-members-3.jpg'),
  'turf-night-1': require('../../assets/images/venue/turf-night-1.jpg'),
  'turf-night-2': require('../../assets/images/venue/turf-night-2.jpg'),
  'turf-night-3': require('../../assets/images/venue/turf-night-3.jpg'),
  'turf-sunset': require('../../assets/images/venue/turf-sunset.jpg'),
} as const;

export type VenuePhotoKey = keyof typeof VENUE_PHOTOS;
/** A web URL, an `asset:` key, or a bundled image (a number on native, an object on web). */
export type ImageRef = string | number | { uri: string };

/** Image source for a staff-entered URL, a bundled `asset:` key, or a require(). */
export const imageSource = (ref: ImageRef | undefined | null) => {
  if (!ref) return undefined;
  if (typeof ref !== 'string') return ref;
  if (ref.startsWith('asset:')) return VENUE_PHOTOS[ref.slice(6) as VenuePhotoKey] as ImageRef | undefined;
  return { uri: ref };
};
