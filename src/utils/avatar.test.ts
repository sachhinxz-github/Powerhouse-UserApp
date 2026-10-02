import { MAX_AVATAR_BYTES, base64ByteLength, validateAvatarSize } from './avatar';

/** base64 for a payload of exactly `bytes` bytes. */
const base64OfBytes = (bytes: number) => Buffer.alloc(bytes).toString('base64');

describe('base64ByteLength', () => {
  it.each([0, 1, 2, 3, 10, 999, 5000])('matches the real decoded size for %i bytes', bytes => {
    expect(base64ByteLength(base64OfBytes(bytes))).toBe(bytes);
  });
});

describe('validateAvatarSize', () => {
  it('accepts an image at the limit', () => {
    expect(validateAvatarSize(base64OfBytes(MAX_AVATAR_BYTES))).toBeNull();
  });

  it('rejects an image over the limit with an actionable message', () => {
    const error = validateAvatarSize(base64OfBytes(MAX_AVATAR_BYTES + 1));
    expect(error).toMatch(/too large/i);
  });

  it('keeps the limit under the 1 MiB Firestore document cap', () => {
    // The avatar shares the document with every other profile field.
    expect(MAX_AVATAR_BYTES).toBeLessThan(1024 * 1024);
  });
});
