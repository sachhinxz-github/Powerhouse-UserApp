/**
 * Seeds the shared `workouts` collection.
 *
 * This deliberately lives OUTSIDE the user app. Firestore rules make those
 * collections read-only for members, so this script must authenticate as a
 * staff account holding the `admin` custom claim (see firestore.rules).
 *
 * Each workout is written under a stable slug id, so re-running the script
 * updates the catalogue in place instead of duplicating it.
 *
 * Usage:
 *   SEED_EMAIL=staff@yourgym.com SEED_PASSWORD=... node scripts/seed-firestore.mjs
 *   ... node scripts/seed-firestore.mjs --prune   # also delete docs not listed below
 */
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { collection, deleteDoc, doc, getDocs, getFirestore, setDoc } from 'firebase/firestore';
import catalogue from '../src/constants/catalogue.json' with { type: 'json' };

const firebaseConfig = {
  apiKey: 'AIzaSyBxCuyZj93RpKgdhlO1133ug9ncXf90JL0',
  authDomain: 'powerhouse-project-c4714.firebaseapp.com',
  projectId: 'powerhouse-project-c4714',
  storageBucket: 'powerhouse-project-c4714.appspot.com',
  messagingSenderId: '119005605613',
  appId: '1:119005605613:web:91a998052081726eeaa6e4',
};

/** Single source of truth, also used by the app's dev demo mode. */
const WORKOUTS = catalogue;

async function main() {
  const { SEED_EMAIL, SEED_PASSWORD } = process.env;
  if (!SEED_EMAIL || !SEED_PASSWORD) {
    console.error('Set SEED_EMAIL and SEED_PASSWORD for a staff account with the admin claim.');
    process.exit(1);
  }

  const app = initializeApp(firebaseConfig);
  await signInWithEmailAndPassword(getAuth(app), SEED_EMAIL, SEED_PASSWORD);
  const db = getFirestore(app);
  const workoutsRef = collection(db, 'workouts');

  const ids = Object.keys(WORKOUTS);
  for (const id of ids) await setDoc(doc(workoutsRef, id), WORKOUTS[id]);
  console.log(`Upserted ${ids.length} workouts.`);

  // Anything else is a leftover (e.g. the original random-id seed docs).
  const leftovers = (await getDocs(workoutsRef)).docs.filter(d => !ids.includes(d.id));
  if (leftovers.length === 0) {
    process.exit(0);
  }

  if (process.argv.includes('--prune')) {
    for (const d of leftovers) await deleteDoc(d.ref);
    console.log(`Pruned ${leftovers.length} workouts not in the seed list.`);
  } else {
    console.log(
      `${leftovers.length} other workout(s) left untouched: ${leftovers
        .map(d => `${d.id} (${d.data().title})`)
        .join(', ')}. Re-run with --prune to delete them.`,
    );
  }
  process.exit(0);
}

main().catch(err => {
  console.error('Seeding failed:', err.message);
  process.exit(1);
});
