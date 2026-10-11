/**
 * Seeds the LOCAL Firebase emulators so the member app and the admin app can
 * be tried together end to end. Never touches production.
 *
 *   npm run emulators        (terminal 1, leave running)
 *   npm run seed:local       (terminal 2; add --reset to wipe first)
 *
 * Creates:
 *   staff@powerhouse.local  / staff123   (has the admin claim -> admin app)
 *   member@powerhouse.local / member123  (onboarded member -> member app)
 * plus the 18-workout catalogue, a check-in location and an announcement.
 * Programs, the exercise library and plans are left to the admin app's
 * "Import starters" buttons (the member app shows its built-ins until then).
 */
import catalogue from '../src/constants/catalogue.json' with { type: 'json' };
import turfStarter from './data/turf-starter.json' with { type: 'json' };
import turfSample from './data/turf-sample.json' with { type: 'json' };

const PROJECT = 'powerhouse-project-c4714';
const HOST = process.env.EMULATOR_HOST || '127.0.0.1';
const FIRESTORE = `http://${HOST}:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const AUTH = `http://${HOST}:9099/identitytoolkit.googleapis.com/v1`;
// "Bearer owner" is the emulators' admin token: it bypasses security rules.
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

const ACCOUNTS = {
  staff: { email: 'staff@powerhouse.local', password: 'staff123', displayName: 'Front Desk' },
  member: { email: 'member@powerhouse.local', password: 'member123', displayName: 'Demo Member' },
};

/** JS value -> Firestore REST value. */
const toValue = v => {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: v.length ? { values: v.map(toValue) } : {} };
  return { mapValue: { fields: toFields(v) } };
};
const toFields = obj =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toValue(v)]));

const request = async (url, init) => {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
};

const setDoc = async (path, data) => {
  const res = await request(`${FIRESTORE}/${path}`, { method: 'PATCH', headers: OWNER, body: JSON.stringify({ fields: toFields(data) }) });
  if (!res.ok) throw new Error(`Writing ${path} failed: ${JSON.stringify(res.body)}`);
};

const ensureUser = async ({ email, password, displayName }, claims) => {
  let res = await request(`${AUTH}/accounts:signUp?key=emulator`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, displayName, returnSecureToken: true }),
  });
  if (!res.ok && res.body?.error?.message === 'EMAIL_EXISTS') {
    res = await request(`${AUTH}/accounts:signInWithPassword?key=emulator`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
  }
  if (!res.ok) throw new Error(`Creating ${email} failed: ${JSON.stringify(res.body)}`);
  const uid = res.body.localId;
  if (claims) {
    const update = await request(`${AUTH}/projects/${PROJECT}/accounts:update`, {
      method: 'POST',
      headers: OWNER,
      body: JSON.stringify({ localId: uid, customAttributes: JSON.stringify(claims) }),
    });
    if (!update.ok) throw new Error(`Setting claims for ${email} failed: ${JSON.stringify(update.body)}`);
  }
  return uid;
};

async function main() {
  // Fail fast with a helpful message if the emulators are not running.
  try {
    await fetch(`http://${HOST}:8080/`);
  } catch {
    console.error('Firestore emulator not reachable. Start it first: npm run emulators');
    process.exit(1);
  }

  if (process.argv.includes('--reset')) {
    await fetch(`http://${HOST}:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
    await fetch(`http://${HOST}:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
    console.log('Emulators wiped.');
  }

  const staffUid = await ensureUser(ACCOUNTS.staff, { admin: true });
  const memberUid = await ensureUser(ACCOUNTS.member);

  await setDoc(`users/${memberUid}`, {
    id: memberUid,
    name: ACCOUNTS.member.displayName,
    email: ACCOUNTS.member.email,
    phone: '98400 12345',
    isOnboarded: true,
    fitnessLevel: 'Intermediate',
    fitnessGoal: 'Build muscle',
    workoutPreferences: ['Strength', 'HIIT'],
    membershipPlan: 'No active plan',
    membershipExpiry: 'N/A',
    avatar: null,
    notificationPreferences: { promotions: false, workoutSummaries: true },
  });

  for (const [id, workout] of Object.entries(catalogue)) await setDoc(`workouts/${id}`, workout);

  await setDoc('config/app', { checkInLocations: ['Main entrance'], wodWorkoutId: null });
  await setDoc('announcements/welcome', {
    title: 'Welcome to PowerHouse',
    body: 'This announcement was seeded into the local emulator. Edit it in the admin app and watch it change here.',
    pinned: true,
    published: true,
    createdAt: new Date(),
    expiresAt: null,
  });

  // Sports Zone starter content (from the coaching flyer). Edit it in the admin app.
  let turfDocs = 0;
  // The starter content plus SAMPLE prices and offers, so the booking flow can
  // be tried locally. The sample never reaches the live database.
  const turf = {};
  for (const source of [turfStarter, turfSample]) {
    for (const [collection, docs] of Object.entries(source)) {
      if (collection.startsWith('_')) continue;
      turf[collection] = turf[collection] ?? {};
      for (const [id, data] of Object.entries(docs)) turf[collection][id] = { ...(turf[collection][id] ?? {}), ...data };
    }
  }
  for (const [collection, docs] of Object.entries(turf)) {
    for (const [id, data] of Object.entries(docs)) {
      await setDoc(`${collection}/${id}`, data);
      turfDocs += 1;
    }
  }

  // A closure, a special-hours day and one evening already taken, relative to
  // today (venue time, Asia/Kolkata), so every slot state can be seen.
  const pad = n => String(n).padStart(2, '0');
  const istDate = offsetDays => {
    const d = new Date(Date.now() + 330 * 60_000 + offsetDays * 86_400_000);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  };
  const today = istDate(0);
  const startAt = (date, minutes) => Date.UTC(...date.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n)))) + (minutes - 330) * 60_000;
  await setDoc(`turfSpecialDates/${istDate(3)}`, { date: istDate(3), open: false, reason: 'Closed for maintenance' });
  await setDoc(`turfSpecialDates/${istDate(5)}`, { date: istDate(5), open: true, from: '08:00', to: '20:00', reason: 'Special hours' });
  await setDoc('turfBookings/TRF00000001', {
    userId: 'seed-other-member', name: 'Another player', phone: '9840000000', sportId: 'football', sportName: 'Football',
    date: today, startMin: 1080, endMin: 1140, cells: ['1800', '1830'], startAt: startAt(today, 1080),
    status: 'confirmed', holdExpiresAt: null, payment: 'venue', paymentStatus: 'unpaid',
    pricing: { base: 1000, discount: 0, total: 1000, offerId: null, offerTitle: null }, source: 'app', createdAt: Date.now(), confirmedAt: Date.now(),
  });
  await setDoc(`turfDays/${today}`, {
    date: today,
    cells: {
      1800: { b: 'TRF00000001', u: 'seed-other-member', s: 'booked' },
      1830: { b: 'TRF00000001', u: 'seed-other-member', s: 'booked' },
    },
  });
  turfDocs += 4;

  console.log(`Seeded local emulators (project ${PROJECT}):`);
  console.log(`  staff   ${ACCOUNTS.staff.email} / ${ACCOUNTS.staff.password}  (uid ${staffUid}, admin claim)`);
  console.log(`  member  ${ACCOUNTS.member.email} / ${ACCOUNTS.member.password}  (uid ${memberUid})`);
  console.log(`  ${Object.keys(catalogue).length} workouts, 1 check-in location, 1 announcement`);
  console.log(`  Sports Zone: ${turfDocs} documents (profile, home layout, hours, sports, coaching...)`);
  console.log(`Emulator UI: http://localhost:4000`);
}

main().catch(error => {
  console.error('Seeding failed:', error.message);
  process.exit(1);
});
