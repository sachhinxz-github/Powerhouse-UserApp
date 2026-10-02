/**
 * One-off seeding of the shared `workouts` collection.
 *
 * This deliberately lives OUTSIDE the user app. Firestore rules make those
 * collections read-only for members, so this script must authenticate as a
 * staff account holding the `admin` custom claim (see firestore.rules).
 *
 * Usage:
 *   SEED_EMAIL=staff@yourgym.com SEED_PASSWORD=... node scripts/seed-firestore.mjs
 */
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { collection, getDocs, getFirestore, addDoc } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyBxCuyZj93RpKgdhlO1133ug9ncXf90JL0',
  authDomain: 'powerhouse-project-c4714.firebaseapp.com',
  projectId: 'powerhouse-project-c4714',
  storageBucket: 'powerhouse-project-c4714.appspot.com',
  messagingSenderId: '119005605613',
  appId: '1:119005605613:web:91a998052081726eeaa6e4',
};

const WORKOUTS = [
  { title: 'Full Body HIIT', type: 'High Intensity', duration: '45 Min', intensity: 'High', calories: '500 kcal', image: 'https://images.unsplash.com/photo-1601422407692-ec4eeec1d9b3?w=800&q=80', exercises: ['Burpees', 'Jump Squats', 'Mountain Climbers', 'High Knees', 'Plank Jacks'], description: 'A high-octane full-body workout designed to burn fat and increase cardiovascular endurance.' },
  { title: 'Core Crusher', type: 'Strength', duration: '30 Min', intensity: 'Medium', calories: '300 kcal', image: 'https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?w=800&q=80', exercises: ['Plank', 'Crunches', 'Leg Raises', 'Russian Twists', 'Bicycle Crunches'], description: 'Focused entirely on building core stability and carving out your abs.' },
  { title: 'Upper Body Pump', type: 'Strength', duration: '60 Min', intensity: 'High', calories: '600 kcal', image: 'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?w=800&q=80', exercises: ['Bench Press', 'Pull-ups', 'Overhead Press', 'Bicep Curls', 'Tricep Dips'], description: 'Build muscle and strength in your chest, back, shoulders, and arms.' },
  { title: 'Recovery Yoga', type: 'Flexibility', duration: '45 Min', intensity: 'Low', calories: '150 kcal', image: 'https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=800&q=80', exercises: ['Downward Dog', 'Childs Pose', 'Cobra', 'Warrior II', 'Tree Pose'], description: 'Relax your mind and stretch your muscles with this gentle recovery flow.' },
];

async function main() {
  const { SEED_EMAIL, SEED_PASSWORD } = process.env;
  if (!SEED_EMAIL || !SEED_PASSWORD) {
    console.error('Set SEED_EMAIL and SEED_PASSWORD to a staff account with the admin claim.');
    process.exit(1);
  }

  const app = initializeApp(firebaseConfig);
  await signInWithEmailAndPassword(getAuth(app), SEED_EMAIL, SEED_PASSWORD);
  const db = getFirestore(app);

  const workoutsRef = collection(db, 'workouts');

  if (!(await getDocs(workoutsRef)).empty) {
    console.log('Workouts already seeded — nothing to do.');
    process.exit(0);
  }

  for (const w of WORKOUTS) await addDoc(workoutsRef, w);

  console.log(`Seeded ${WORKOUTS.length} workouts.`);
  process.exit(0);
}

main().catch(err => {
  console.error('Seeding failed:', err.message);
  process.exit(1);
});
