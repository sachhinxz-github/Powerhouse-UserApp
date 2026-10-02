/**
 * Avatars are stored as base64 data URIs inside the member's Firestore
 * document because Firebase Storage is not enabled on this project.
 *
 * A Firestore document is hard-capped at 1 MiB including every other field, so
 * an oversized image fails the write with a confusing error. Reject it up front
 * with something a member can act on instead.
 */
export const MAX_AVATAR_BYTES = 700 * 1024;

/** Decoded byte length of a base64 payload, without allocating the buffer. */
export const base64ByteLength = (base64: string) => {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
};

/**
 * Returns an error message if the picked image is too large to store, or null
 * if it is safe to write.
 */
export const validateAvatarSize = (base64: string): string | null => {
  if (base64ByteLength(base64) <= MAX_AVATAR_BYTES) return null;
  return 'That image is too large to save. Please crop it or pick a smaller one.';
};
