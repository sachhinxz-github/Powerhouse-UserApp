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
  writeBatch,
  deleteField,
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

describe('sports zone content', () => {
  const collections = ['turfConfig', 'turfSports', 'turfFacilities', 'turfGallery', 'turfBanners', 'turfOffers', 'turfFaqs', 'coachingPrograms', 'turfSpecialDates', 'turfPricingRules'];

  it('is readable by signed-in members and editable only by staff', async () => {
    for (const name of collections) {
      await testEnv.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), `${name}/x`), { name: 'seed' }));
      await assertSucceeds(getDoc(doc(asMember(), `${name}/x`)));
      await assertFails(getDoc(doc(asAnonymous(), `${name}/x`)));
      await assertFails(setDoc(doc(asMember(), `${name}/x`), { name: 'hacked' }));
      await assertSucceeds(setDoc(doc(asStaff(), `${name}/x`), { name: 'edited by staff' }));
    }
  });
});

describe('coaching sign-ups', () => {
  const signUp = (overrides = {}) => ({
    programId: 'kids',
    programName: 'Kids coaching',
    userId: MEMBER,
    studentName: 'Arjun',
    studentAge: 9,
    guardianName: 'Priya',
    phone: '9840012345',
    note: '',
    status: 'pending',
    createdAt: serverTimestamp(),
    ...overrides,
  });
  const seedProgram = () =>
    testEnv.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'coachingPrograms/kids'), { name: 'Kids coaching' }));

  it('lets a member register a student for an existing program', async () => {
    await seedProgram();
    await assertSucceeds(setDoc(doc(asMember(), 'coachingEnrolments/e1'), signUp()));
    await assertSucceeds(getDoc(doc(asMember(), 'coachingEnrolments/e1')));
  });

  it('refuses self-approval, other people, unknown programs and extra fields', async () => {
    await seedProgram();
    await assertFails(setDoc(doc(asMember(), 'coachingEnrolments/e1'), signUp({ status: 'approved' })));
    await assertFails(setDoc(doc(asMember(), 'coachingEnrolments/e2'), signUp({ userId: OTHER })));
    await assertFails(setDoc(doc(asMember(), 'coachingEnrolments/e3'), signUp({ programId: 'nope' })));
    await assertFails(setDoc(doc(asMember(), 'coachingEnrolments/e4'), signUp({ feePaid: true })));
    await assertFails(setDoc(doc(asMember(), 'coachingEnrolments/e5'), signUp({ studentAge: '9' })));
  });

  it('stops members editing or reading others, and lets staff decide', async () => {
    await seedProgram();
    await assertSucceeds(setDoc(doc(asMember(), 'coachingEnrolments/e1'), signUp()));
    await assertFails(updateDoc(doc(asMember(), 'coachingEnrolments/e1'), { status: 'approved' }));
    await assertFails(getDoc(doc(asMember(OTHER), 'coachingEnrolments/e1')));
    await assertSucceeds(updateDoc(doc(asStaff(), 'coachingEnrolments/e1'), { status: 'approved' }));
  });
});

describe('turf booking', () => {
  // Everything is placed relative to now at the venue (Asia/Kolkata), two days
  // ahead, so the suite passes at any hour of any day.
  const IST_MS = 330 * 60000;
  const pad = n => String(n).padStart(2, '0');
  const istDate = offsetDays => {
    const d = new Date(Date.now() + IST_MS + offsetDays * 86400000);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  };
  const startAtMs = (date, minutes) => {
    const [y, m, d] = date.split('-').map(Number);
    return Date.UTC(y, m - 1, d) + (minutes - 330) * 60000;
  };
  const cellsFor = (startMin, endMin) => {
    const keys = [];
    for (let t = startMin; t < endMin; t += 30) keys.push(`${pad(Math.floor(t / 60))}${pad(t % 60)}`);
    return keys;
  };
  const DAY = istDate(2);
  const h = hours => hours * 60;

  const SETTINGS = {
    status: 'open', slotMinutes: 60, minMinutes: 60, maxMinutes: 240, advanceDays: 7, customTimes: true, holdMinutes: 5,
    basePricePerHour: 800, cancelCutoffHours: 2,
    cancellationTiers: [{ hoursBefore: 4, refundPercent: 100 }, { hoursBefore: 2, refundPercent: 50 }],
  };
  const week = (from = '06:00', to = '23:00') =>
    Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(d => [d, { open: true, from, to }]));

  /** What staff set up in the admin app. */
  const seedTurf = (settings = {}, hours = week()) =>
    testEnv.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'turfConfig/settings'), { ...SETTINGS, ...settings });
      await setDoc(doc(ctx.firestore(), 'turfConfig/hours'), { week: hours });
    });
  const seed = (path, data) => testEnv.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), path), data));

  let codes = 10000000;
  const code = () => `TRF${(codes += 1)}`;

  const bookingDoc = (uid, startMin, endMin, over = {}) => {
    const date = over.date ?? DAY;
    return {
      userId: uid, name: 'Player', phone: '9840012345', sportId: 'football', sportName: 'Football',
      date, startMin, endMin, cells: cellsFor(startMin, endMin), startAt: startAtMs(date, startMin),
      status: 'confirmed', holdExpiresAt: null, payment: 'venue', paymentStatus: 'unpaid',
      pricing: { base: 800, discount: 0, total: 800, offerId: null, offerTitle: null },
      source: 'app', createdAt: Date.now(), confirmedAt: Date.now(), ...over,
    };
  };

  /** The app's startBooking(): the booking and its ledger cells, written together. */
  const book = (uid, id, startMin, endMin, over = {}) => {
    const db = asMember(uid);
    const data = bookingDoc(uid, startMin, endMin, over);
    if (data.status === 'held') delete data.confirmedAt;
    const cell = data.status === 'held' ? { b: id, u: uid, s: 'held', x: data.holdExpiresAt } : { b: id, u: uid, s: 'booked', x: deleteField() };
    const batch = writeBatch(db);
    batch.set(doc(db, `turfBookings/${id}`), data);
    batch.set(doc(db, `turfDays/${data.date}`), { date: data.date, via: id, cells: Object.fromEntries(data.cells.map(k => [k, cell])) }, { merge: true });
    return batch.commit();
  };
  const hold = (uid, id, startMin, endMin, over = {}) =>
    book(uid, id, startMin, endMin, { status: 'held', holdExpiresAt: Date.now() + 5 * 60000, ...over });

  /** The app's confirmBooking(). */
  const confirm = (uid, id, startMin, endMin) => {
    const db = asMember(uid);
    const batch = writeBatch(db);
    batch.update(doc(db, `turfBookings/${id}`), { status: 'confirmed', confirmedAt: Date.now(), name: 'Player', phone: '9840012345' });
    batch.set(
      doc(db, `turfDays/${DAY}`),
      { date: DAY, via: id, cells: Object.fromEntries(cellsFor(startMin, endMin).map(k => [k, { b: id, u: uid, s: 'booked', x: deleteField() }])) },
      { merge: true },
    );
    return batch.commit();
  };

  /** The app's cancelBooking(): the status and the freed cells, written together. */
  const cancel = (uid, id, startMin, endMin, refund = { percent: 0, amount: 0 }) => {
    const db = asMember(uid);
    const batch = writeBatch(db);
    batch.update(doc(db, `turfBookings/${id}`), { status: 'cancelled', cancelledAt: Date.now(), cancelledBy: 'member', cancelReason: '', refund });
    batch.update(doc(db, `turfDays/${DAY}`), { via: id, ...Object.fromEntries(cellsFor(startMin, endMin).map(k => [`cells.${k}`, deleteField()])) });
    return batch.commit();
  };

  const cellsOfDay = async () => (await getDoc(doc(asStaff(), `turfDays/${DAY}`))).data()?.cells ?? {};

  describe('booking a time', () => {
    it('holds a time for checkout, then confirms it', async () => {
      await seedTurf();
      const id = code();
      await assertSucceeds(hold(MEMBER, id, h(8), h(10)));
      expect(Object.keys(await cellsOfDay()).sort()).toEqual(['0800', '0830', '0900', '0930']);
      await assertSucceeds(confirm(MEMBER, id, h(8), h(10)));
      const cells = await cellsOfDay();
      expect(cells['0800']).toEqual({ b: id, u: MEMBER, s: 'booked' });
      expect((await getDoc(doc(asMember(), `turfBookings/${id}`))).data().status).toBe('confirmed');
    });

    it('books straight away when the booking arrives already confirmed', async () => {
      await seedTurf({ holdMinutes: 0 });
      await assertSucceeds(book(MEMBER, code(), h(18), h(19)));
    });

    it('shows everyone which cells are taken, but only the owner who booked', async () => {
      await seedTurf();
      const id = code();
      await assertSucceeds(book(MEMBER, id, h(8), h(9)));
      await assertSucceeds(getDoc(doc(asMember(OTHER), `turfDays/${DAY}`)));
      await assertFails(getDoc(doc(asMember(OTHER), `turfBookings/${id}`)));
      await assertSucceeds(getDoc(doc(asMember(), `turfBookings/${id}`)));
      await assertFails(getDoc(doc(asAnonymous(), `turfDays/${DAY}`)));
    });

    it('accepts the longest booking, 4 hours, inside the rules limits', async () => {
      await seedTurf();
      await assertSucceeds(book(MEMBER, code(), h(6), h(10)));
      expect(Object.keys(await cellsOfDay())).toHaveLength(8);
    });

    it('accepts a booking that ends at a midnight closing time', async () => {
      await seedTurf({}, week('06:00', '00:00'));
      await assertSucceeds(book(MEMBER, code(), h(23), h(24)));
    });
  });

  describe('no double booking', () => {
    it('refuses the same time twice', async () => {
      await seedTurf();
      await assertSucceeds(book(MEMBER, code(), h(8), h(9)));
      await assertFails(book(OTHER, code(), h(8), h(9)));
    });

    it('gives a time to exactly one of two people booking it at the same moment', async () => {
      await seedTurf();
      const results = await Promise.allSettled([book(MEMBER, code(), h(8), h(9)), book(OTHER, code(), h(8), h(9))]);
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      const cells = await cellsOfDay();
      expect(cells['0800'].b).toBe(cells['0830'].b);
    });

    it('refuses every kind of overlap with 8:00 - 10:00 and allows the hours either side', async () => {
      await seedTurf();
      await assertSucceeds(book(MEMBER, code(), h(8), h(10)));
      for (const [from, to] of [[h(8), h(9)], [h(9), h(10)], [510, 570], [570, h(11)], [h(7), 510]]) {
        await assertFails(book(OTHER, code(), from, to));
      }
      // Touching the booking at either end is not an overlap.
      await assertSucceeds(book(OTHER, code(), h(6), h(8)));
      await assertSucceeds(book(OTHER, code(), h(10), h(11)));
    });

    it('checks a custom time and the fixed slots with the same rule', async () => {
      await seedTurf();
      await assertSucceeds(book(MEMBER, code(), 510, 570)); // 8:30 - 9:30
      await assertFails(book(OTHER, code(), h(8), h(9)));
      await assertFails(book(OTHER, code(), h(9), h(10)));
      await assertSucceeds(book(OTHER, code(), h(10), h(11)));
    });

    it('lets a live hold keep others out, and an expired hold be taken over', async () => {
      await seedTurf();
      await assertSucceeds(hold(MEMBER, code(), h(8), h(9)));
      await assertFails(book(OTHER, code(), h(8), h(9)));
      await assertFails(hold(OTHER, code(), 510, 570));

      // A hold that ran out a minute ago, as it would be left behind.
      const stale = code();
      const expired = Date.now() - 60000;
      await seed(`turfBookings/${stale}`, { ...bookingDoc(MEMBER, h(12), h(13), { status: 'held', holdExpiresAt: expired }), confirmedAt: null });
      await testEnv.withSecurityRulesDisabled(ctx =>
        setDoc(
          doc(ctx.firestore(), `turfDays/${DAY}`),
          { cells: { 1200: { b: stale, u: MEMBER, s: 'held', x: expired }, 1230: { b: stale, u: MEMBER, s: 'held', x: expired } } },
          { merge: true },
        ),
      );
      // Its owner can no longer confirm it...
      await assertFails(confirm(MEMBER, stale, h(12), h(13)));
      // ...and someone else can take the time, without its old expiry lingering.
      const taker = code();
      await assertSucceeds(book(OTHER, taker, h(12), h(13)));
      expect((await cellsOfDay())['1200']).toEqual({ b: taker, u: OTHER, s: 'booked' });
      // Tidying up the dead hold afterwards must not disturb the new booking.
      await assertSucceeds(
        updateDoc(doc(asMember(), `turfBookings/${stale}`), { status: 'cancelled', cancelledAt: Date.now(), cancelledBy: 'member', cancelReason: '', refund: { percent: 0, amount: 0 } }),
      );
      expect((await cellsOfDay())['1200'].b).toBe(taker);
    });
  });

  describe('a booking and the ledger always agree', () => {
    it('refuses a booking without its cells, and cells without a booking', async () => {
      await seedTurf();
      await assertFails(setDoc(doc(asMember(), `turfBookings/${code()}`), bookingDoc(MEMBER, h(8), h(9))));
      await assertFails(
        setDoc(doc(asMember(), `turfDays/${DAY}`), { date: DAY, via: 'TRF99999999', cells: { '0800': { b: 'TRF99999999', u: MEMBER, s: 'booked' } } }),
      );
    });

    it('refuses cells that are not exactly the range', async () => {
      await seedTurf();
      // A gap, the wrong hour, a time off the half-hour grid, and one cell too many.
      await assertFails(book(MEMBER, code(), h(8), h(9), { cells: ['0800', '0900'] }));
      await assertFails(book(MEMBER, code(), h(8), h(9), { cells: ['1000', '1030'] }));
      await assertFails(book(MEMBER, code(), 495, 555, { cells: ['0815', '0845'] }));
      await assertFails(book(MEMBER, code(), h(8), 750));
      // A start instant that does not match the date and time.
      await assertFails(book(MEMBER, code(), h(8), h(9), { startAt: startAtMs(DAY, h(8)) + 86400000 }));
      // A booking id that is not a booking code.
      await assertFails(book(MEMBER, 'my-own-id', h(8), h(9)));
    });

    it('refuses writing more cells than the booking covers', async () => {
      await seedTurf();
      const db = asMember();
      const id = code();
      const batch = writeBatch(db);
      batch.set(doc(db, `turfBookings/${id}`), bookingDoc(MEMBER, h(8), h(9)));
      const cell = { b: id, u: MEMBER, s: 'booked' };
      batch.set(doc(db, `turfDays/${DAY}`), { date: DAY, via: id, cells: { '0800': cell, '0830': cell, '0900': cell } }, { merge: true });
      await assertFails(batch.commit());
    });

    it('refuses booking for someone else, or confirming their hold', async () => {
      await seedTurf();
      // A booking that names another member as its owner.
      const db = asMember();
      const forged = code();
      const batch = writeBatch(db);
      batch.set(doc(db, `turfBookings/${forged}`), bookingDoc(OTHER, h(8), h(9)));
      const cell = { b: forged, u: OTHER, s: 'booked' };
      batch.set(doc(db, `turfDays/${DAY}`), { date: DAY, via: forged, cells: { '0800': cell, '0830': cell } }, { merge: true });
      await assertFails(batch.commit());

      const theirs = code();
      await assertSucceeds(hold(OTHER, theirs, h(10), h(11)));
      await assertFails(confirm(MEMBER, theirs, h(10), h(11)));
    });
  });

  describe("other people's time", () => {
    it('cannot be freed, changed or cancelled by another member', async () => {
      await seedTurf();
      const theirs = code();
      const mine = code();
      await assertSucceeds(book(OTHER, theirs, h(8), h(9)));
      await assertSucceeds(book(MEMBER, mine, h(10), h(11)));

      // Deleting their cell under cover of my own booking.
      await assertFails(updateDoc(doc(asMember(), `turfDays/${DAY}`), { via: mine, 'cells.0800': deleteField() }));
      // Rewriting their cell as mine.
      await assertFails(updateDoc(doc(asMember(), `turfDays/${DAY}`), { via: mine, 'cells.0800': { b: mine, u: MEMBER, s: 'booked' } }));
      // Cancelling my booking while also wiping theirs.
      const db = asMember();
      const batch = writeBatch(db);
      batch.update(doc(db, `turfBookings/${mine}`), { status: 'cancelled', cancelledAt: Date.now(), cancelledBy: 'member', cancelReason: '', refund: { percent: 0, amount: 0 } });
      batch.update(doc(db, `turfDays/${DAY}`), { via: mine, 'cells.1000': deleteField(), 'cells.1030': deleteField(), 'cells.0800': deleteField() });
      await assertFails(batch.commit());
      // Cancelling their booking outright, or deleting the day.
      await assertFails(cancel(MEMBER, theirs, h(8), h(9)));
      await assertFails(deleteDoc(doc(asMember(), `turfDays/${DAY}`)));
      expect(Object.keys(await cellsOfDay()).sort()).toEqual(['0800', '0830', '1000', '1030']);
    });
  });

  describe('cancelling', () => {
    it('frees the time for someone else and keeps the record', async () => {
      await seedTurf();
      const id = code();
      await assertSucceeds(book(MEMBER, id, h(8), h(9)));
      await assertSucceeds(cancel(MEMBER, id, h(8), h(9), { percent: 100, amount: 800 }));
      expect(await cellsOfDay()).toEqual({});
      await assertSucceeds(book(OTHER, code(), h(8), h(9)));
      expect((await getDoc(doc(asMember(), `turfBookings/${id}`))).data().status).toBe('cancelled');
      // No coming back from cancelled, and no deleting the record.
      await assertFails(updateDoc(doc(asMember(), `turfBookings/${id}`), { status: 'confirmed' }));
      await assertFails(deleteDoc(doc(asMember(), `turfBookings/${id}`)));
    });

    it('must free the cells and change the status together', async () => {
      await seedTurf();
      const id = code();
      await assertSucceeds(book(MEMBER, id, h(8), h(9)));
      // Cancelled but still holding the time.
      await assertFails(
        updateDoc(doc(asMember(), `turfBookings/${id}`), { status: 'cancelled', cancelledAt: Date.now(), cancelledBy: 'member', cancelReason: '', refund: { percent: 0, amount: 0 } }),
      );
      // Time freed but still booked.
      await assertFails(updateDoc(doc(asMember(), `turfDays/${DAY}`), { via: id, 'cells.0800': deleteField(), 'cells.0830': deleteField() }));
    });

    it('releases a hold at any time', async () => {
      await seedTurf({ cancelCutoffHours: 500 });
      const id = code();
      await assertSucceeds(hold(MEMBER, id, h(8), h(9)));
      await assertSucceeds(cancel(MEMBER, id, h(8), h(9)));
    });

    it("follows the staff's cancellation policy", async () => {
      // Two days ahead is well short of 100 hours' notice.
      await seedTurf({ cancellationTiers: [{ hoursBefore: 100, refundPercent: 100 }, { hoursBefore: 2, refundPercent: 50 }] });
      const id = code();
      await assertSucceeds(book(MEMBER, id, h(8), h(9)));
      // More refund than the policy gives, or an amount that is not that share of the price.
      await assertFails(cancel(MEMBER, id, h(8), h(9), { percent: 100, amount: 800 }));
      await assertFails(cancel(MEMBER, id, h(8), h(9), { percent: 50, amount: 800 }));
      await assertSucceeds(cancel(MEMBER, id, h(8), h(9), { percent: 50, amount: 400 }));
    });

    it('closes in-app cancellation at the cut-off', async () => {
      await seedTurf({ cancelCutoffHours: 500 });
      const id = code();
      await assertSucceeds(book(MEMBER, id, h(8), h(9)));
      await assertFails(cancel(MEMBER, id, h(8), h(9)));
    });
  });

  describe('what staff configured', () => {
    it('refuses bookings while the turf is closed', async () => {
      await seedTurf({ status: 'closed', closedReason: 'Maintenance' });
      await assertFails(book(MEMBER, code(), h(8), h(9)));
    });

    it('refuses bookings before settings exist', async () => {
      await seed('turfConfig/hours', { week: week() });
      await assertFails(book(MEMBER, code(), h(8), h(9)));
    });

    it('keeps bookings inside the opening hours', async () => {
      await seedTurf({}, week('07:00', '22:00'));
      await assertFails(book(MEMBER, code(), h(6), h(7)));
      await assertFails(book(MEMBER, code(), h(22), h(23)));
      await assertFails(book(MEMBER, code(), 1290, 1350)); // 21:30 - 22:30 runs past closing
      await assertSucceeds(book(MEMBER, code(), h(7), h(8)));
      await assertSucceeds(book(MEMBER, code(), h(21), h(22)));
    });

    it('refuses a day that is closed in the weekly hours', async () => {
      const closed = Object.fromEntries(Object.entries(week()).map(([d, hrs]) => [d, { ...hrs, open: false }]));
      await seedTurf({}, closed);
      await assertFails(book(MEMBER, code(), h(8), h(9)));
    });

    it('lets a special date close the day or change its hours', async () => {
      await seedTurf();
      await seed(`turfSpecialDates/${DAY}`, { date: DAY, open: false, reason: 'Maintenance' });
      await assertFails(book(MEMBER, code(), h(8), h(9)));

      await seed(`turfSpecialDates/${DAY}`, { date: DAY, open: true, from: '08:00', to: '20:00', reason: 'Special hours' });
      await assertFails(book(MEMBER, code(), h(6), h(7))); // open in the weekly hours, not today
      await assertFails(book(MEMBER, code(), h(20), h(21)));
      await assertSucceeds(book(MEMBER, code(), h(8), h(9)));
    });

    it('refuses the past and dates beyond the booking window', async () => {
      await seedTurf();
      const yesterday = istDate(-1);
      await assertFails(book(MEMBER, code(), h(8), h(9), { date: yesterday }));
      const tooFar = istDate(7);
      await assertFails(book(MEMBER, code(), h(8), h(9), { date: tooFar }));
      const lastDay = istDate(6);
      await assertSucceeds(book(MEMBER, code(), h(8), h(9), { date: lastDay }));
    });

    it('keeps bookings between the minimum and maximum length', async () => {
      await seedTurf({ minMinutes: 60, maxMinutes: 120 });
      await assertFails(book(MEMBER, code(), h(8), 510));
      await assertFails(book(MEMBER, code(), h(8), h(11)));
      await assertSucceeds(book(MEMBER, code(), h(8), h(10)));
    });

    it('limits how long a hold can last', async () => {
      await seedTurf();
      await assertFails(hold(MEMBER, code(), h(8), h(9), { holdExpiresAt: Date.now() + 60 * 60000 }));
      await assertFails(hold(MEMBER, code(), h(8), h(9), { holdExpiresAt: Date.now() - 1000 }));
    });
  });

  describe('money and staff-only fields', () => {
    it('refuses prices that do not add up and fields a member may not set', async () => {
      await seedTurf();
      const bad = [
        { pricing: { base: 800, discount: 100, total: 800, offerId: null, offerTitle: null } },
        { pricing: { base: 800, discount: -100, total: 900, offerId: null, offerTitle: null } },
        { pricing: { base: 800, discount: 0, total: 800, offerId: null, offerTitle: null, paid: true } },
        { paymentStatus: 'paid' },
        { source: 'walkin' },
        { archived: true },
        { checkedInAt: Date.now() },
        { payment: 'online' },
      ];
      for (const over of bad) await assertFails(book(MEMBER, code(), h(8), h(9), over));
      // A discount that adds up, and a booking with no price set, are both fine.
      await assertSucceeds(book(MEMBER, code(), h(8), h(9), { pricing: { base: 800, discount: 160, total: 640, offerId: 'o1', offerTitle: '20% off' } }));
      await assertSucceeds(book(MEMBER, code(), h(10), h(11), { pricing: { base: null, discount: 0, total: null, offerId: null, offerTitle: null } }));
    });

    it('refuses changing the price, payment or archive state afterwards', async () => {
      await seedTurf();
      const id = code();
      await assertSucceeds(book(MEMBER, id, h(8), h(9)));
      const ref = doc(asMember(), `turfBookings/${id}`);
      await assertFails(updateDoc(ref, { pricing: { base: 1, discount: 0, total: 1, offerId: null, offerTitle: null } }));
      await assertFails(updateDoc(ref, { paymentStatus: 'paid' }));
      await assertFails(updateDoc(ref, { archived: true }));
      await assertFails(updateDoc(ref, { startMin: h(9), endMin: h(10), cells: ['0900', '0930'] }));
      await assertFails(updateDoc(ref, { userId: OTHER }));
    });
  });

  describe('attacks from a modified app', () => {
    it('cannot stretch a hold: no new expiry, no second hold on top of a live one', async () => {
      await seedTurf();
      const id = code();
      await assertSucceeds(hold(MEMBER, id, h(8), h(9)));
      // Pushing the expiry out on the booking, or on the ledger cells.
      await assertFails(updateDoc(doc(asMember(), `turfBookings/${id}`), { holdExpiresAt: Date.now() + 30 * 60000 }));
      await assertFails(
        updateDoc(doc(asMember(), `turfDays/${DAY}`), { via: id, 'cells.0800': { b: id, u: MEMBER, s: 'held', x: Date.now() + 30 * 60000 } }),
      );
      // Turning the held cells into booked ones without confirming the booking.
      await assertFails(updateDoc(doc(asMember(), `turfDays/${DAY}`), { via: id, 'cells.0800': { b: id, u: MEMBER, s: 'booked' } }));
      // The same member holding the same time again while the first hold is live.
      await assertFails(hold(MEMBER, code(), h(8), h(9)));
      await assertFails(book(MEMBER, code(), 510, 570));
    });

    it('cannot start life cancelled, expired or under another status', async () => {
      await seedTurf();
      for (const status of ['cancelled', 'expired', 'completed', 'blocked']) {
        await assertFails(book(MEMBER, code(), h(8), h(9), { status }));
      }
    });

    it('cannot write a ledger for another date, or point it at a booking of another date', async () => {
      await seedTurf();
      const id = code();
      await assertSucceeds(book(MEMBER, id, h(8), h(9)));
      const other = istDate(3);
      const cell = { b: id, u: MEMBER, s: 'booked' };
      // The booking is for DAY: its cells cannot be claimed on another day as well.
      await assertFails(setDoc(doc(asMember(), `turfDays/${other}`), { date: other, via: id, cells: { '0800': cell, '0830': cell } }));
      // A ledger whose date field disagrees with its id.
      await assertFails(updateDoc(doc(asMember(), `turfDays/${DAY}`), { via: id, date: other }));
    });

    it('cannot smuggle extra data into a cell, or cells into the ledger', async () => {
      await seedTurf();
      const db = asMember();
      const id = code();
      const padded = { b: id, u: MEMBER, s: 'booked', note: 'mine forever' };
      const batch = writeBatch(db);
      batch.set(doc(db, `turfBookings/${id}`), bookingDoc(MEMBER, h(8), h(9)));
      batch.set(doc(db, `turfDays/${DAY}`), { date: DAY, via: id, cells: { '0800': padded, '0830': padded } }, { merge: true });
      await assertFails(batch.commit());

      // A cell under someone else's name, and a ledger carrying an extra field.
      const forged = { b: id, u: OTHER, s: 'booked' };
      const second = writeBatch(db);
      second.set(doc(db, `turfBookings/${id}`), bookingDoc(MEMBER, h(8), h(9)));
      second.set(doc(db, `turfDays/${DAY}`), { date: DAY, via: id, cells: { '0800': forged, '0830': forged } }, { merge: true });
      await assertFails(second.commit());
      const third = writeBatch(db);
      const cell = { b: id, u: MEMBER, s: 'booked' };
      third.set(doc(db, `turfBookings/${id}`), bookingDoc(MEMBER, h(8), h(9)));
      third.set(doc(db, `turfDays/${DAY}`), { date: DAY, via: id, closed: true, cells: { '0800': cell, '0830': cell } }, { merge: true });
      await assertFails(third.commit());
    });

    it('cannot block time as if staff, or mark its own cells blocked', async () => {
      await seedTurf();
      const db = asMember();
      const id = code();
      const blocked = { b: id, u: MEMBER, s: 'blocked' };
      const batch = writeBatch(db);
      batch.set(doc(db, `turfBookings/${id}`), { ...bookingDoc(MEMBER, h(8), h(9)), source: 'block' });
      batch.set(doc(db, `turfDays/${DAY}`), { date: DAY, via: id, cells: { '0800': blocked, '0830': blocked } }, { merge: true });
      await assertFails(batch.commit());
    });

    it('cannot change turf settings, hours, special dates or prices', async () => {
      await seedTurf();
      await assertFails(setDoc(doc(asMember(), 'turfConfig/settings'), { ...SETTINGS, basePricePerHour: 1 }));
      await assertFails(updateDoc(doc(asMember(), 'turfConfig/settings'), { status: 'closed' }));
      await assertFails(setDoc(doc(asMember(), 'turfConfig/hours'), { week: week('00:00', '24:00') }));
      await assertFails(setDoc(doc(asMember(), `turfSpecialDates/${DAY}`), { date: DAY, open: true, from: '00:00', to: '24:00' }));
      await assertFails(setDoc(doc(asMember(), 'turfPricingRules/cheap'), { name: 'Free', pricePerHour: 0 }));
    });
  });

  describe('staff', () => {
    it('can book at the desk, block time, cancel and archive', async () => {
      await seedTurf();
      const db = asStaff();
      const id = code();
      await assertSucceeds(setDoc(doc(db, `turfBookings/${id}`), { ...bookingDoc('staff:staff-uid', h(8), h(9)), source: 'walkin', paymentStatus: 'paid' }));
      await assertSucceeds(
        setDoc(doc(db, `turfDays/${DAY}`), { date: DAY, cells: { '0800': { b: id, u: 'staff:staff-uid', s: 'booked' }, '0830': { b: id, u: 'staff:staff-uid', s: 'booked' }, 1400: { b: 'TRF00000009', u: 'staff:staff-uid', s: 'blocked' } } }),
      );
      // A desk booking and a block keep members out like any other.
      await assertFails(book(MEMBER, code(), h(8), h(9)));
      await assertFails(book(MEMBER, code(), h(14), h(15)));
      await assertSucceeds(updateDoc(doc(db, `turfBookings/${id}`), { status: 'cancelled', cancelledBy: 'staff', archived: true }));
    });

    it("can read and cancel a member's booking", async () => {
      await seedTurf();
      const id = code();
      await assertSucceeds(book(MEMBER, id, h(8), h(9)));
      await assertSucceeds(getDoc(doc(asStaff(), `turfBookings/${id}`)));
      await assertSucceeds(updateDoc(doc(asStaff(), `turfBookings/${id}`), { status: 'cancelled', cancelledBy: 'staff', cancelReason: 'Maintenance' }));
      await assertSucceeds(setDoc(doc(asStaff(), `turfDays/${DAY}`), { date: DAY, cells: {} }));
    });

    it('keeps an append-only audit log that members never see', async () => {
      const entry = { at: Date.now(), staffId: 'staff-uid', staffEmail: 'staff@example.com', action: 'Changed opening hours' };
      await assertSucceeds(setDoc(doc(asStaff(), 'turfAudit/a1'), entry));
      await assertSucceeds(getDoc(doc(asStaff(), 'turfAudit/a1')));
      await assertFails(setDoc(doc(asStaff(), 'turfAudit/a2'), { ...entry, staffId: 'someone-else' }));
      await assertFails(updateDoc(doc(asStaff(), 'turfAudit/a1'), { action: 'Nothing happened' }));
      await assertFails(deleteDoc(doc(asStaff(), 'turfAudit/a1')));
      await assertFails(getDoc(doc(asMember(), 'turfAudit/a1')));
      await assertFails(setDoc(doc(asMember(), 'turfAudit/a3'), { ...entry, staffId: MEMBER }));
    });
  });
});

describe('collections the app does not use', () => {
  it('denies everything by default', async () => {
    await assertFails(setDoc(doc(asMember(), 'anythingElse', 'x'), { a: 1 }));
    await assertFails(getDoc(doc(asMember(), 'anythingElse', 'x')));
  });
});
