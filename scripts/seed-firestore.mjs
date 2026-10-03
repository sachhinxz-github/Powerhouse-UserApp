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

const firebaseConfig = {
  apiKey: 'AIzaSyBxCuyZj93RpKgdhlO1133ug9ncXf90JL0',
  authDomain: 'powerhouse-project-c4714.firebaseapp.com',
  projectId: 'powerhouse-project-c4714',
  storageBucket: 'powerhouse-project-c4714.appspot.com',
  messagingSenderId: '119005605613',
  appId: '1:119005605613:web:91a998052081726eeaa6e4',
};

const img = id => `https://images.unsplash.com/${id}?w=800&q=80`;

/** Fills the legacy display strings from the structured fields. */
const workout = w => ({
  duration: `${w.durationMin} Min`,
  equipment: [],
  ...w,
});

const WORKOUTS = {
  // ---- Strength (sets) ----
  'upper-body-pump': workout({
    title: 'Upper Body Pump', category: 'strength', format: 'sets', level: 'intermediate',
    intensity: 'High', durationMin: 50, calories: '450 kcal', image: img('photo-1581009146145-b5ef050c2e1e'),
    equipment: ['Barbell', 'Dumbbells', 'Pull-up bar'], muscleGroups: ['Chest', 'Back', 'Shoulders', 'Arms'],
    description: 'Build muscle and strength in your chest, back, shoulders, and arms.',
    exercises: [
      { name: 'Bench Press', sets: 4, reps: '8', restSeconds: 90 },
      { name: 'Pull-ups', sets: 4, reps: 'to failure', restSeconds: 90 },
      { name: 'Overhead Press', sets: 3, reps: '10', restSeconds: 75 },
      { name: 'Bicep Curls', sets: 3, reps: '12', restSeconds: 60 },
      { name: 'Tricep Dips', sets: 3, reps: '12', restSeconds: 60 },
    ],
  }),
  'leg-day-foundations': workout({
    title: 'Leg Day Foundations', category: 'strength', format: 'sets', level: 'beginner',
    intensity: 'Medium', durationMin: 40, calories: '380 kcal', image: img('photo-1434608519344-49d77a699e1d'),
    equipment: ['Dumbbells'], muscleGroups: ['Quads', 'Glutes', 'Hamstrings'],
    description: 'Learn the big lower-body patterns with manageable weights and full rest.',
    exercises: [
      { name: 'Goblet Squat', sets: 3, reps: '12', restSeconds: 75, notes: 'Chest up, knees track over toes.' },
      { name: 'Romanian Deadlift', sets: 3, reps: '10', restSeconds: 75 },
      { name: 'Reverse Lunge', sets: 3, reps: '10 each', restSeconds: 60 },
      { name: 'Glute Bridge', sets: 3, reps: '15', restSeconds: 45 },
      { name: 'Calf Raise', sets: 3, reps: '20', restSeconds: 45 },
    ],
  }),
  'bodyweight-strength': workout({
    title: 'Bodyweight Strength', category: 'strength', format: 'sets', level: 'beginner',
    intensity: 'Medium', durationMin: 30, calories: '260 kcal', image: img('photo-1598971639058-fab3c3109a00'),
    muscleGroups: ['Full body'],
    description: 'No kit, no excuses. A full-body strength session you can do anywhere.',
    exercises: [
      { name: 'Push-ups', sets: 3, reps: '12', restSeconds: 60 },
      { name: 'Air Squats', sets: 3, reps: '20', restSeconds: 60 },
      { name: 'Pike Push-ups', sets: 3, reps: '8', restSeconds: 60 },
      { name: 'Single-leg Glute Bridge', sets: 3, reps: '10 each', restSeconds: 45 },
      { name: 'Superman Hold', sets: 3, reps: '30s', restSeconds: 45 },
    ],
  }),

  // ---- HIIT (interval) ----
  'full-body-hiit': workout({
    title: 'Full Body HIIT', category: 'hiit', format: 'interval', level: 'advanced',
    intensity: 'High', durationMin: 20, calories: '400 kcal', image: img('photo-1601422407692-ec4eeec1d9b3'),
    muscleGroups: ['Full body'], rounds: 4, workSeconds: 40, restSeconds: 20,
    description: 'A high-octane full-body workout designed to burn fat and boost endurance.',
    exercises: [
      { name: 'Burpees' }, { name: 'Jump Squats' }, { name: 'Mountain Climbers' },
      { name: 'High Knees' }, { name: 'Plank Jacks' },
    ],
  }),
  'tabata-express': workout({
    title: 'Tabata Express', category: 'hiit', format: 'interval', level: 'intermediate',
    intensity: 'High', durationMin: 12, calories: '220 kcal', image: img('photo-1517836357463-d25dfeac3438'),
    muscleGroups: ['Legs', 'Core'], rounds: 8, workSeconds: 20, restSeconds: 10,
    description: 'Classic Tabata: 20 seconds all-out, 10 seconds rest, eight rounds.',
    exercises: [{ name: 'Squat Jumps' }, { name: 'Push-ups' }, { name: 'Bicycle Crunches' }],
  }),

  // ---- Cardio (distance) ----
  'treadmill-5k': workout({
    title: 'Treadmill 5K', category: 'cardio', format: 'distance', level: 'intermediate',
    intensity: 'Medium', durationMin: 30, calories: '350 kcal', image: img('photo-1571008887538-b36bb32f4571'),
    equipment: ['Treadmill'], muscleGroups: ['Legs', 'Cardio'],
    description: 'A steady 5K. Log your distance from the treadmill at the end to track your pace.',
    exercises: [
      { name: 'Warm-up walk', durationSeconds: 300, notes: 'Easy pace, 1% incline.' },
      { name: 'Run', distanceKm: 5, notes: 'Hold a pace you could still talk at.' },
      { name: 'Cool-down walk', durationSeconds: 300 },
    ],
  }),
  'rower-intervals': workout({
    title: 'Rower 2K Test', category: 'cardio', format: 'distance', level: 'advanced',
    intensity: 'High', durationMin: 20, calories: '250 kcal', image: img('photo-1519505907962-0a6cb0167c73'),
    equipment: ['Rowing machine'], muscleGroups: ['Back', 'Legs', 'Cardio'],
    description: 'The benchmark rowing test. Go hard for 2,000 metres and log your time.',
    exercises: [
      { name: 'Easy row warm-up', durationSeconds: 300 },
      { name: '2K row', distanceKm: 2, notes: 'Legs, then body, then arms.' },
    ],
  }),

  // ---- CrossFit (amrap / emom) ----
  'cindy-amrap': workout({
    title: 'Cindy', category: 'crossfit', format: 'amrap', level: 'intermediate',
    intensity: 'High', durationMin: 20, calories: '420 kcal', image: img('photo-1534258936925-c58bed479fcb'),
    equipment: ['Pull-up bar'], muscleGroups: ['Full body'], timeCapMin: 20,
    description: 'The classic benchmark: as many rounds as possible in 20 minutes.',
    exercises: [
      { name: 'Pull-ups', reps: '5' },
      { name: 'Push-ups', reps: '10' },
      { name: 'Air Squats', reps: '15' },
    ],
  }),
  'kettlebell-emom': workout({
    title: 'Kettlebell EMOM', category: 'crossfit', format: 'emom', level: 'intermediate',
    intensity: 'High', durationMin: 12, calories: '260 kcal', image: img('photo-1517963879433-6ad2b056d712'),
    equipment: ['Kettlebell'], muscleGroups: ['Glutes', 'Shoulders', 'Core'], timeCapMin: 12,
    description: 'A new move at the top of every minute. Rest whatever is left of the minute.',
    exercises: [
      { name: 'Kettlebell Swings', reps: '15' },
      { name: 'Goblet Squats', reps: '10' },
      { name: 'Push Press', reps: '8 each' },
    ],
  }),

  // ---- Core (timed) ----
  'core-crusher': workout({
    title: 'Core Crusher', category: 'core', format: 'timed', level: 'intermediate',
    intensity: 'Medium', durationMin: 8, calories: '150 kcal', image: img('photo-1571019614242-c5c5dee9f50b'),
    muscleGroups: ['Abs', 'Obliques'], restSeconds: 15,
    description: 'Timed holds and burners for core stability. The timer does the counting.',
    exercises: [
      { name: 'Plank', durationSeconds: 60 },
      { name: 'Crunches', durationSeconds: 45 },
      { name: 'Leg Raises', durationSeconds: 45 },
      { name: 'Russian Twists', durationSeconds: 45 },
      { name: 'Side Plank (left)', durationSeconds: 30 },
      { name: 'Side Plank (right)', durationSeconds: 30 },
      { name: 'Hollow Hold', durationSeconds: 30 },
    ],
  }),

  // ---- Yoga (timed) ----
  'recovery-yoga': workout({
    title: 'Recovery Yoga', category: 'yoga', format: 'timed', level: 'beginner',
    intensity: 'Low', durationMin: 10, calories: '90 kcal', image: img('photo-1544367567-0f2fcb009e0b'),
    equipment: ['Yoga mat'], muscleGroups: ['Full body'],
    description: 'Relax your mind and stretch your muscles with this gentle recovery flow.',
    exercises: [
      { name: "Child's Pose", durationSeconds: 90 },
      { name: 'Cat-Cow', durationSeconds: 60 },
      { name: 'Downward Dog', durationSeconds: 60 },
      { name: 'Cobra', durationSeconds: 45 },
      { name: 'Warrior II (left)', durationSeconds: 45 },
      { name: 'Warrior II (right)', durationSeconds: 45 },
      { name: 'Tree Pose (left)', durationSeconds: 45 },
      { name: 'Tree Pose (right)', durationSeconds: 45 },
      { name: 'Savasana', durationSeconds: 180 },
    ],
  }),
  'sun-salutation-flow': workout({
    title: 'Sun Salutation Flow', category: 'yoga', format: 'timed', level: 'intermediate',
    intensity: 'Medium', durationMin: 6, calories: '110 kcal', image: img('photo-1506126613408-eca07ce68773'),
    equipment: ['Yoga mat'], muscleGroups: ['Full body'],
    description: 'An energising morning flow linking breath to movement.',
    exercises: [
      { name: 'Mountain Pose', durationSeconds: 30 },
      { name: 'Forward Fold', durationSeconds: 45 },
      { name: 'Plank', durationSeconds: 30 },
      { name: 'Chaturanga to Upward Dog', durationSeconds: 45 },
      { name: 'Downward Dog', durationSeconds: 60 },
      { name: 'Low Lunge (left)', durationSeconds: 45 },
      { name: 'Low Lunge (right)', durationSeconds: 45 },
      { name: 'Chair Pose', durationSeconds: 45 },
    ],
  }),

  // ---- Pilates (timed) ----
  'pilates-core-flow': workout({
    title: 'Pilates Core Flow', category: 'pilates', format: 'timed', level: 'beginner',
    intensity: 'Low', durationMin: 6, calories: '120 kcal', image: img('photo-1518611012118-696072aa579a'),
    equipment: ['Yoga mat'], muscleGroups: ['Core', 'Glutes'], restSeconds: 10,
    description: 'Controlled mat Pilates for deep core strength and posture.',
    exercises: [
      { name: 'The Hundred', durationSeconds: 60 },
      { name: 'Roll Up', durationSeconds: 45 },
      { name: 'Single Leg Circles', durationSeconds: 60 },
      { name: 'Rolling Like a Ball', durationSeconds: 45 },
      { name: 'Single Leg Stretch', durationSeconds: 45 },
      { name: 'Swimming', durationSeconds: 45 },
    ],
  }),

  // ---- Mobility (timed) ----
  'desk-worker-mobility': workout({
    title: 'Desk Worker Mobility', category: 'mobility', format: 'timed', level: 'beginner',
    intensity: 'Low', durationMin: 6, calories: '50 kcal', image: img('photo-1552196563-55cd4e45efb3'),
    muscleGroups: ['Hips', 'Thoracic spine', 'Shoulders'],
    description: 'Undo a day of sitting: open the hips, upper back and shoulders.',
    exercises: [
      { name: 'Neck Rolls', durationSeconds: 45 },
      { name: 'Thoracic Rotations', durationSeconds: 60 },
      { name: '90/90 Hip Switches', durationSeconds: 60 },
      { name: "World's Greatest Stretch", durationSeconds: 90 },
      { name: 'Wall Angels', durationSeconds: 60 },
      { name: 'Deep Squat Hold', durationSeconds: 60 },
    ],
  }),

  // ---- Stretching (timed) ----
  'post-run-stretch': workout({
    title: 'Post-Run Stretch', category: 'stretching', format: 'timed', level: 'beginner',
    intensity: 'Low', durationMin: 5, calories: '30 kcal', image: img('photo-1566241142559-40e1dab266c6'),
    muscleGroups: ['Hamstrings', 'Quads', 'Calves', 'Hips'],
    description: 'Cool down properly after a run to stay loose for the next one.',
    exercises: [
      { name: 'Standing Quad Stretch (left)', durationSeconds: 30 },
      { name: 'Standing Quad Stretch (right)', durationSeconds: 30 },
      { name: 'Hamstring Stretch', durationSeconds: 60 },
      { name: 'Calf Stretch (left)', durationSeconds: 30 },
      { name: 'Calf Stretch (right)', durationSeconds: 30 },
      { name: 'Pigeon Pose (left)', durationSeconds: 60 },
      { name: 'Pigeon Pose (right)', durationSeconds: 60 },
    ],
  }),

  // ---- Boxing (interval) ----
  'boxing-bag-rounds': workout({
    title: 'Heavy Bag Rounds', category: 'boxing', format: 'interval', level: 'intermediate',
    intensity: 'High', durationMin: 23, calories: '420 kcal', image: img('photo-1549719386-74dfcbf7dbed'),
    equipment: ['Heavy bag', 'Gloves'], muscleGroups: ['Shoulders', 'Core', 'Cardio'],
    rounds: 3, workSeconds: 180, restSeconds: 60,
    description: 'Three-minute rounds with a minute of rest, just like the real thing.',
    exercises: [
      { name: 'Jab-Cross combos', notes: 'Stay on your toes, hands up.' },
      { name: 'Hooks and uppercuts' },
    ],
  }),
  'shadow-boxing-hiit': workout({
    title: 'Shadow Boxing Burn', category: 'boxing', format: 'interval', level: 'beginner',
    intensity: 'Medium', durationMin: 15, calories: '200 kcal', image: img('photo-1517438322307-e67111335449'),
    muscleGroups: ['Shoulders', 'Cardio'], rounds: 3, workSeconds: 45, restSeconds: 15,
    description: 'No bag needed. Footwork and combos to music.',
    exercises: [
      { name: 'Jab-Cross' }, { name: 'Slip and Counter' }, { name: 'Hook-Hook-Cross' },
      { name: 'Fast Feet' }, { name: 'Speed Punches' },
    ],
  }),

  // ---- More strength variety ----
  'push-pull-legs-power': workout({
    title: 'Powerlifting Basics', category: 'strength', format: 'sets', level: 'advanced',
    intensity: 'High', durationMin: 60, calories: '500 kcal', image: img('photo-1534367507873-d2d7e24c797f'),
    equipment: ['Barbell', 'Squat rack', 'Bench'], muscleGroups: ['Full body'],
    description: 'Heavy squat, bench and deadlift with long rests between top sets.',
    exercises: [
      { name: 'Back Squat', sets: 5, reps: '5', restSeconds: 180 },
      { name: 'Bench Press', sets: 5, reps: '5', restSeconds: 180 },
      { name: 'Deadlift', sets: 3, reps: '3', restSeconds: 240 },
    ],
  }),
};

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
