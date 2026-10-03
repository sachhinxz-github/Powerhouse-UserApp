/**
 * Security rules tests.
 *
 * These run against the Firestore emulator, which needs no Firebase login:
 *   npm run emulators        (in one terminal)
 *   npm run test:rules       (in another)
 *
 * `npm run test:rules` starts the emulator for you via `emulators:exec`.
 *
 * The rules are the only thing standing between a member and everyone else's
 * data, so every claim they make is asserted here in both directions: what a
 * member may do, and what they must not.
 */
const fs = require('fs');
const path = require('path');
const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require('@firebase/rules-unit-testing');
const {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} = require('firebase/firestore');

const PROJECT_ID = 'powerhouse-rules-test';
const MEMBER = 'member-uid';
const OTHER = 'other-uid';

let testEnv;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync(path.join(__dirname, 'firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

afterAll(async () => {
  if (testEnv) await testEnv.cleanup();
});

beforeEach(async () => {
  if (testEnv) await testEnv.clearFirestore();
});

/** Firestore handle for a signed-in member. */
const asMember = (uid = MEMBER) => testEnv.authenticatedContext(uid).firestore();
/** Firestore handle for a staff account (admin custom claim). */
const asStaff = () => testEnv.authenticatedContext('staff-uid', { admin: true }).firestore();
const asAnonymous = () => testEnv.unauthenticatedContext().firestore();

/** Writes seed data with the rules switched off. */
const seed = (fn) => testEnv.withSecurityRulesDisabled(ctx => fn(ctx.firestore()));

describe('users', () => {
  it('lets a member read and create their own profile', async () => {
    const db = asMember();
    await assertSucceeds(setDoc(doc(db, 'users', MEMBER), { name: 'Messi' }));
    await assertSucceeds(getDoc(doc(db, 'users', MEMBER)));
  });

  it("blocks reading another member's profile", async () => {
    await seed(db => setDoc(doc(db, 'users', OTHER), { name: 'Someone' }));
    await assertFails(getDoc(doc(asMember(), 'users', OTHER)));
  });

  it('blocks a signed-out visitor entirely', async () => {
    await assertFails(getDoc(doc(asAnonymous(), 'users', MEMBER)));
  });

  it('stops a member granting themselves a membership plan', async () => {
    await seed(db =>
      setDoc(doc(db, 'users', MEMBER), { name: 'Messi', membershipPlan: 'No active plan' }),
    );

    // This is what the gym bills against, so it is staff-only.
    await assertFails(
      updateDoc(doc(asMember(), 'users', MEMBER), { membershipPlan: 'Gym membership - Yearly' }),
    );
    await assertFails(
      updateDoc(doc(asMember(), 'users', MEMBER), { membershipExpiry: '2030-01-01' }),
    );
  });

  it('still lets a member edit their own ordinary fields', async () => {
    await seed(db => setDoc(doc(db, 'users', MEMBER), { name: 'Messi' }));
    await assertSucceeds(updateDoc(doc(asMember(), 'users', MEMBER), { name: 'Leo', age: '30' }));
  });

  it('lets staff set the membership plan', async () => {
    await seed(db => setDoc(doc(db, 'users', MEMBER), { name: 'Messi' }));
    await assertSucceeds(
      updateDoc(doc(asStaff(), 'users', MEMBER), { membershipPlan: 'Gym membership - Yearly' }),
    );
  });
});

describe('workouts catalogue', () => {
  beforeEach(() => seed(db => setDoc(doc(db, 'workouts', 'w1'), { title: 'Upper Body Pump' })));

  it('is readable by any signed-in member', async () => {
    await assertSucceeds(getDoc(doc(asMember(), 'workouts', 'w1')));
  });

  it('is not writable by a member', async () => {
    // This is the hole that let the old app seed the catalogue from a phone.
    await assertFails(setDoc(doc(asMember(), 'workouts', 'w2'), { title: 'Injected' }));
    await assertFails(updateDoc(doc(asMember(), 'workouts', 'w1'), { title: 'Vandalised' }));
    await assertFails(deleteDoc(doc(asMember(), 'workouts', 'w1')));
  });

  it('is writable by staff', async () => {
    await assertSucceeds(setDoc(doc(asStaff(), 'workouts', 'w2'), { title: 'New routine' }));
  });
});

describe('staff-managed content', () => {
  const collections = ['announcements', 'programs', 'exercises', 'config'];

  it.each(collections)('%s is readable by members but not writable', async name => {
    await seed(db => setDoc(doc(db, name, 'x'), { title: 'Seeded' }));
    await assertSucceeds(getDoc(doc(asMember(), name, 'x')));
    await assertFails(setDoc(doc(asMember(), name, 'y'), { title: 'Injected' }));
    await assertFails(updateDoc(doc(asMember(), name, 'x'), { title: 'Vandalised' }));
    await assertFails(deleteDoc(doc(asMember(), name, 'x')));
  });

  it.each(collections)('%s is hidden from signed-out visitors', async name => {
    await seed(db => setDoc(doc(db, name, 'x'), { title: 'Seeded' }));
    await assertFails(getDoc(doc(asAnonymous(), name, 'x')));
  });

  it.each(collections)('%s is fully writable by staff', async name => {
    await assertSucceeds(setDoc(doc(asStaff(), name, 'y'), { title: 'New' }));
    await assertSucceeds(deleteDoc(doc(asStaff(), name, 'y')));
  });
});

describe('staff notes', () => {
  it('are hidden from the member they are about', async () => {
    await seed(db => setDoc(doc(db, 'staffNotes', MEMBER), { note: 'Knee injury' }));
    await assertFails(getDoc(doc(asMember(), 'staffNotes', MEMBER)));
    await assertFails(setDoc(doc(asMember(), 'staffNotes', MEMBER), { note: 'All good' }));
  });

  it('are readable and writable by staff', async () => {
    await assertSucceeds(setDoc(doc(asStaff(), 'staffNotes', MEMBER), { note: 'Prefers mornings' }));
    await assertSucceeds(getDoc(doc(asStaff(), 'staffNotes', MEMBER)));
  });
});

describe('staff verifying attendance', () => {
  it('lets staff mark any check-in as verified', async () => {
    await seed(db =>
      setDoc(doc(db, 'checkins', `${MEMBER}__2026-10-03`), { userId: MEMBER, day: '2026-10-03', checkOutAt: null }),
    );
    await assertSucceeds(
      updateDoc(doc(asStaff(), 'checkins', `${MEMBER}__2026-10-03`), { verifiedBy: 'staff-uid', verified: true }),
    );
  });

  it('does not let a member verify their own visit', async () => {
    await seed(db =>
      setDoc(doc(db, 'checkins', `${MEMBER}__2026-10-03`), { userId: MEMBER, day: '2026-10-03', checkOutAt: null }),
    );
    await assertFails(updateDoc(doc(asMember(), 'checkins', `${MEMBER}__2026-10-03`), { verified: true }));
  });
});

describe('custom workouts', () => {
  const mine = { ownerId: MEMBER, title: 'My legs', exercises: ['Squat'] };

  it('lets a member create, read, edit and delete their own', async () => {
    const db = asMember();
    await assertSucceeds(setDoc(doc(db, 'customWorkouts', 'custom_a'), mine));
    await assertSucceeds(getDoc(doc(db, 'customWorkouts', 'custom_a')));
    await assertSucceeds(updateDoc(doc(db, 'customWorkouts', 'custom_a'), { title: 'Leg day' }));
    await assertSucceeds(deleteDoc(doc(db, 'customWorkouts', 'custom_a')));
  });

  it("hides one member's workouts from another", async () => {
    await seed(db => setDoc(doc(db, 'customWorkouts', 'custom_a'), mine));
    await assertFails(getDoc(doc(asMember(OTHER), 'customWorkouts', 'custom_a')));
    await assertFails(updateDoc(doc(asMember(OTHER), 'customWorkouts', 'custom_a'), { title: 'Mine now' }));
    await assertFails(deleteDoc(doc(asMember(OTHER), 'customWorkouts', 'custom_a')));
  });

  it('refuses creating one owned by someone else', async () => {
    await assertFails(setDoc(doc(asMember(), 'customWorkouts', 'custom_b'), { ...mine, ownerId: OTHER }));
  });

  it('refuses handing ownership to someone else', async () => {
    await seed(db => setDoc(doc(db, 'customWorkouts', 'custom_a'), mine));
    await assertFails(updateDoc(doc(asMember(), 'customWorkouts', 'custom_a'), { ownerId: OTHER }));
  });

  it('requires the custom_ id prefix and bounded content', async () => {
    const db = asMember();
    await assertFails(setDoc(doc(db, 'customWorkouts', 'plain-id'), mine));
    await assertFails(setDoc(doc(db, 'customWorkouts', 'custom_c'), { ...mine, title: 'x'.repeat(61) }));
    await assertFails(
      setDoc(doc(db, 'customWorkouts', 'custom_d'), { ...mine, exercises: Array(31).fill('Squat') }),
    );
  });
});

describe('check-ins', () => {
  const todayId = `${MEMBER}__2026-09-30`;

  it('lets a member create their own check-in with the deterministic id', async () => {
    await assertSucceeds(
      setDoc(doc(asMember(), 'checkins', todayId), {
        userId: MEMBER,
        day: '2026-09-30',
        method: 'qr',
      }),
    );
  });

  it('rejects a check-in whose id does not match the owner and day', async () => {
    await assertFails(
      setDoc(doc(asMember(), 'checkins', 'wrong-id'), {
        userId: MEMBER,
        day: '2026-09-30',
        method: 'qr',
      }),
    );
  });

  it('stops a member logging attendance for someone else', async () => {
    await assertFails(
      setDoc(doc(asMember(), 'checkins', `${OTHER}__2026-09-30`), {
        userId: OTHER,
        day: '2026-09-30',
        method: 'qr',
      }),
    );
  });

  it('allows check-out, and only check-out', async () => {
    await seed(db =>
      setDoc(doc(db, 'checkins', todayId), {
        userId: MEMBER,
        day: '2026-09-30',
        method: 'qr',
        checkOutAt: null,
      }),
    );

    const db = asMember();
    await assertSucceeds(
      updateDoc(doc(db, 'checkins', todayId), {
        checkOutAt: serverTimestamp(),
        durationMinutes: 45,
      }),
    );
  });

  it('refuses to rewrite attendance history', async () => {
    await seed(db =>
      setDoc(doc(db, 'checkins', todayId), {
        userId: MEMBER,
        day: '2026-09-30',
        method: 'qr',
        checkOutAt: null,
      }),
    );

    const db = asMember();
    // Changing the arrival time, or deleting the visit, is never allowed.
    await assertFails(updateDoc(doc(db, 'checkins', todayId), { day: '2026-01-01' }));
    await assertFails(deleteDoc(doc(db, 'checkins', todayId)));
  });

  it('rejects a negative visit duration', async () => {
    await seed(db =>
      setDoc(doc(db, 'checkins', todayId), {
        userId: MEMBER,
        day: '2026-09-30',
        method: 'qr',
        checkOutAt: null,
      }),
    );

    await assertFails(
      updateDoc(doc(asMember(), 'checkins', todayId), {
        checkOutAt: serverTimestamp(),
        durationMinutes: -10,
      }),
    );
  });

  it("blocks reading another member's attendance", async () => {
    await seed(db =>
      setDoc(doc(db, 'checkins', `${OTHER}__2026-09-30`), { userId: OTHER, day: '2026-09-30' }),
    );
    await assertFails(getDoc(doc(asMember(), 'checkins', `${OTHER}__2026-09-30`)));
  });
});

describe('workout logs', () => {
  it('lets a member append their own session', async () => {
    await assertSucceeds(
      setDoc(doc(asMember(), 'workoutLogs', 'log1'), {
        userId: MEMBER,
        workoutId: 'w1',
        durationSeconds: 600,
      }),
    );
  });

  it('rejects a log attributed to someone else', async () => {
    await assertFails(
      setDoc(doc(asMember(), 'workoutLogs', 'log2'), {
        userId: OTHER,
        workoutId: 'w1',
        durationSeconds: 600,
      }),
    );
  });

  it('rejects a nonsensical duration', async () => {
    await assertFails(
      setDoc(doc(asMember(), 'workoutLogs', 'log3'), {
        userId: MEMBER,
        workoutId: 'w1',
        durationSeconds: -1,
      }),
    );
  });

  it('is append-only: no edits, no deletes', async () => {
    await seed(db =>
      setDoc(doc(db, 'workoutLogs', 'log4'), {
        userId: MEMBER,
        workoutId: 'w1',
        durationSeconds: 600,
      }),
    );

    const db = asMember();
    await assertFails(updateDoc(doc(db, 'workoutLogs', 'log4'), { durationSeconds: 99999 }));
    await assertFails(deleteDoc(doc(db, 'workoutLogs', 'log4')));
  });
});

describe('membership requests', () => {
  it('lets a member raise a pending request for themselves', async () => {
    await assertSucceeds(
      setDoc(doc(asMember(), 'membershipRequests', MEMBER), {
        userId: MEMBER,
        planId: 'gym-yearly',
        status: 'pending',
      }),
    );
  });

  it('stops a member approving their own request', async () => {
    // Otherwise choosing a plan would be the same as being granted one.
    await assertFails(
      setDoc(doc(asMember(), 'membershipRequests', MEMBER), {
        userId: MEMBER,
        planId: 'gym-yearly',
        status: 'approved',
      }),
    );
  });

  it('stops a member requesting on behalf of someone else', async () => {
    await assertFails(
      setDoc(doc(asMember(), 'membershipRequests', OTHER), {
        userId: OTHER,
        planId: 'gym-yearly',
        status: 'pending',
      }),
    );
  });

  it('lets staff approve a request', async () => {
    await seed(db =>
      setDoc(doc(db, 'membershipRequests', MEMBER), {
        userId: MEMBER,
        planId: 'gym-yearly',
        status: 'pending',
      }),
    );
    await assertSucceeds(
      updateDoc(doc(asStaff(), 'membershipRequests', MEMBER), { status: 'approved' }),
    );
  });
});

describe('collections the app does not use', () => {
  it('denies everything by default', async () => {
    await assertFails(setDoc(doc(asMember(), 'anythingElse', 'x'), { a: 1 }));
    await assertFails(getDoc(doc(asMember(), 'anythingElse', 'x')));
  });
});
