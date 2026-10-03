import type { WorkoutCategory } from './workout-types';

/**
 * Built-in exercise reference. Workouts store exercises by name only, so
 * entries are matched by name or alias (see `findLibraryExercise`) rather than
 * by id. Static on purpose: this is coaching content, not member data.
 */
export interface LibraryExercise {
  id: string;
  name: string;
  aliases?: string[];
  category: WorkoutCategory;
  muscles: string[];
  equipment: string[];
  steps: string[];
  tips?: string[];
  /** Optional demo photo or GIF, uploaded from the admin app. */
  imageUrl?: string;
}

export const EXERCISE_LIBRARY: LibraryExercise[] = [
  // ---- Strength ----
  {
    id: 'bench-press', name: 'Bench Press', category: 'strength',
    muscles: ['Chest', 'Triceps', 'Front delts'], equipment: ['Barbell', 'Bench'],
    steps: [
      'Lie on the bench with eyes under the bar and feet flat on the floor.',
      'Grip slightly wider than shoulder width and unrack with straight arms.',
      'Lower the bar to mid-chest with elbows about 45° from your body.',
      'Press back up to straight arms, keeping shoulder blades pinned.',
    ],
    tips: ['Keep your glutes on the bench.', 'Use a spotter or safety arms when going heavy.'],
  },
  {
    id: 'back-squat', name: 'Back Squat', aliases: ['Squat', 'Barbell Squat'], category: 'strength',
    muscles: ['Quads', 'Glutes', 'Core'], equipment: ['Barbell', 'Squat rack'],
    steps: [
      'Set the bar across your upper back, not your neck.',
      'Stand with feet shoulder-width, toes slightly out.',
      'Brace your core, then sit down and back until thighs are at least parallel.',
      'Drive up through the whole foot to standing.',
    ],
    tips: ['Knees track over toes.', 'Keep your chest up throughout.'],
  },
  {
    id: 'deadlift', name: 'Deadlift', category: 'strength',
    muscles: ['Hamstrings', 'Glutes', 'Back'], equipment: ['Barbell'],
    steps: [
      'Stand with mid-foot under the bar, feet hip-width.',
      'Hinge and grip just outside your legs.',
      'Flatten your back, chest up, and take the slack out of the bar.',
      'Push the floor away and stand tall, then lower with control.',
    ],
    tips: ['The bar stays in contact with your legs.', 'Never round your lower back.'],
  },
  {
    id: 'romanian-deadlift', name: 'Romanian Deadlift', aliases: ['RDL'], category: 'strength',
    muscles: ['Hamstrings', 'Glutes'], equipment: ['Dumbbells'],
    steps: [
      'Stand holding weights in front of your thighs, soft knees.',
      'Push your hips back, sliding the weights down your legs.',
      'Stop when you feel a strong hamstring stretch, back flat.',
      'Squeeze your glutes to return to standing.',
    ],
  },
  {
    id: 'overhead-press', name: 'Overhead Press', aliases: ['Shoulder Press', 'Military Press'], category: 'strength',
    muscles: ['Shoulders', 'Triceps'], equipment: ['Barbell'],
    steps: [
      'Hold the bar at your collarbones, grip just outside shoulders.',
      'Squeeze glutes and brace your core.',
      'Press straight up, moving your head back out of the way.',
      'Lock out overhead with the bar over mid-foot.',
    ],
  },
  {
    id: 'pull-up', name: 'Pull-up', aliases: ['Pull-ups', 'Pullups', 'Chin-up'], category: 'strength',
    muscles: ['Lats', 'Biceps', 'Upper back'], equipment: ['Pull-up bar'],
    steps: [
      'Hang from the bar with hands just wider than shoulders.',
      'Pull your shoulder blades down and back.',
      'Pull until your chin clears the bar.',
      'Lower all the way down with control.',
    ],
    tips: ['Use a band for assistance while building strength.'],
  },
  {
    id: 'bicep-curl', name: 'Bicep Curl', aliases: ['Bicep Curls', 'Dumbbell Curl'], category: 'strength',
    muscles: ['Biceps'], equipment: ['Dumbbells'],
    steps: [
      'Stand tall holding dumbbells at your sides, palms forward.',
      'Curl the weights up, keeping elbows pinned to your sides.',
      'Squeeze at the top, then lower slowly.',
    ],
  },
  {
    id: 'tricep-dip', name: 'Tricep Dip', aliases: ['Tricep Dips', 'Dips'], category: 'strength',
    muscles: ['Triceps', 'Chest'], equipment: ['Bench'],
    steps: [
      'Hands on the edge of a bench behind you, legs out front.',
      'Bend your elbows to lower until upper arms are parallel to the floor.',
      'Press back up to straight arms.',
    ],
  },
  {
    id: 'goblet-squat', name: 'Goblet Squat', aliases: ['Goblet Squats'], category: 'strength',
    muscles: ['Quads', 'Glutes'], equipment: ['Dumbbell or kettlebell'],
    steps: [
      'Hold one weight against your chest with both hands.',
      'Squat down between your knees, elbows inside them.',
      'Drive back up, keeping the weight close.',
    ],
  },
  {
    id: 'reverse-lunge', name: 'Reverse Lunge', aliases: ['Lunge', 'Lunges'], category: 'strength',
    muscles: ['Quads', 'Glutes'], equipment: [],
    steps: [
      'Stand tall, then step one foot back.',
      'Lower until both knees are at about 90°.',
      'Push through the front heel to return. Alternate legs.',
    ],
  },
  {
    id: 'glute-bridge', name: 'Glute Bridge', aliases: ['Single-leg Glute Bridge'], category: 'strength',
    muscles: ['Glutes', 'Hamstrings'], equipment: [],
    steps: [
      'Lie on your back, knees bent, feet flat.',
      'Drive through your heels to lift your hips.',
      'Squeeze your glutes at the top, then lower slowly.',
    ],
  },
  {
    id: 'calf-raise', name: 'Calf Raise', category: 'strength',
    muscles: ['Calves'], equipment: [],
    steps: ['Stand on the balls of your feet.', 'Rise as high as you can.', 'Lower slowly below level if on a step.'],
  },
  {
    id: 'push-up', name: 'Push-up', aliases: ['Push-ups', 'Pushups', 'Pike Push-ups'], category: 'strength',
    muscles: ['Chest', 'Triceps', 'Core'], equipment: [],
    steps: [
      'Start in a high plank with hands under shoulders.',
      'Lower your chest to just above the floor, elbows at 45°.',
      'Push back up, keeping your body in one straight line.',
    ],
    tips: ['Drop to your knees to make it easier.'],
  },
  {
    id: 'air-squat', name: 'Air Squat', aliases: ['Air Squats', 'Bodyweight Squat'], category: 'strength',
    muscles: ['Quads', 'Glutes'], equipment: [],
    steps: ['Feet shoulder-width apart.', 'Sit hips back and down below parallel.', 'Stand up tall, squeezing glutes.'],
  },
  {
    id: 'superman-hold', name: 'Superman Hold', category: 'core',
    muscles: ['Lower back', 'Glutes'], equipment: [],
    steps: ['Lie face down, arms overhead.', 'Lift arms, chest and legs off the floor.', 'Hold, breathing steadily.'],
  },

  // ---- HIIT / CrossFit ----
  {
    id: 'burpee', name: 'Burpee', aliases: ['Burpees'], category: 'hiit',
    muscles: ['Full body'], equipment: [],
    steps: [
      'From standing, squat and place your hands on the floor.',
      'Jump your feet back to a plank and lower your chest.',
      'Jump your feet back in and explode up with a jump.',
    ],
  },
  {
    id: 'jump-squat', name: 'Jump Squat', aliases: ['Jump Squats', 'Squat Jumps'], category: 'hiit',
    muscles: ['Quads', 'Glutes', 'Calves'], equipment: [],
    steps: ['Squat down.', 'Explode up into a jump.', 'Land softly and go straight into the next rep.'],
  },
  {
    id: 'mountain-climber', name: 'Mountain Climber', aliases: ['Mountain Climbers'], category: 'hiit',
    muscles: ['Core', 'Shoulders'], equipment: [],
    steps: ['Start in a high plank.', 'Drive one knee to your chest, then switch quickly.', 'Keep your hips low.'],
  },
  {
    id: 'high-knees', name: 'High Knees', category: 'hiit',
    muscles: ['Legs', 'Cardio'], equipment: [],
    steps: ['Run on the spot.', 'Drive each knee up to hip height.', 'Pump your arms.'],
  },
  {
    id: 'plank-jack', name: 'Plank Jack', aliases: ['Plank Jacks'], category: 'hiit',
    muscles: ['Core', 'Shoulders'], equipment: [],
    steps: ['Hold a high plank.', 'Jump your feet wide, then back together.', 'Keep your hips still.'],
  },
  {
    id: 'kettlebell-swing', name: 'Kettlebell Swing', aliases: ['Kettlebell Swings'], category: 'crossfit',
    muscles: ['Glutes', 'Hamstrings', 'Core'], equipment: ['Kettlebell'],
    steps: [
      'Hinge and hike the bell back between your legs.',
      'Snap your hips forward to float the bell to chest height.',
      'Let it fall back and hinge into the next rep.',
    ],
    tips: ['It is a hip hinge, not a squat or an arm raise.'],
  },
  {
    id: 'push-press', name: 'Push Press', category: 'crossfit',
    muscles: ['Shoulders', 'Legs'], equipment: ['Kettlebell or barbell'],
    steps: ['Dip at the knees.', 'Drive up and use that momentum to press overhead.', 'Lower to the shoulders.'],
  },

  // ---- Core ----
  {
    id: 'plank', name: 'Plank', category: 'core',
    muscles: ['Core', 'Shoulders'], equipment: [],
    steps: ['Forearms under shoulders, legs straight.', 'Squeeze glutes and brace your stomach.', 'Hold a straight line from head to heels.'],
    tips: ["Don't let your hips sag."],
  },
  {
    id: 'side-plank', name: 'Side Plank', category: 'core',
    muscles: ['Obliques'], equipment: [],
    steps: ['Lie on your side, elbow under shoulder.', 'Lift your hips into a straight line.', 'Hold, then switch sides.'],
  },
  {
    id: 'crunch', name: 'Crunch', aliases: ['Crunches'], category: 'core',
    muscles: ['Abs'], equipment: [],
    steps: ['Lie on your back, knees bent.', 'Curl your shoulders off the floor.', 'Lower slowly.'],
  },
  {
    id: 'bicycle-crunch', name: 'Bicycle Crunch', aliases: ['Bicycle Crunches'], category: 'core',
    muscles: ['Abs', 'Obliques'], equipment: [],
    steps: ['Hands by your head, legs lifted.', 'Bring opposite elbow to knee while extending the other leg.', 'Alternate sides.'],
  },
  {
    id: 'leg-raise', name: 'Leg Raise', aliases: ['Leg Raises'], category: 'core',
    muscles: ['Lower abs'], equipment: [],
    steps: ['Lie flat, legs straight.', 'Raise your legs to vertical.', 'Lower slowly without touching the floor.'],
  },
  {
    id: 'russian-twist', name: 'Russian Twist', aliases: ['Russian Twists'], category: 'core',
    muscles: ['Obliques'], equipment: [],
    steps: ['Sit with knees bent, lean back slightly.', 'Rotate your torso side to side.', 'Lift your feet to make it harder.'],
  },
  {
    id: 'hollow-hold', name: 'Hollow Hold', category: 'core',
    muscles: ['Abs'], equipment: [],
    steps: ['Lie on your back, arms overhead.', 'Lift shoulders and legs, pressing your lower back down.', 'Hold.'],
  },

  // ---- Yoga / Pilates / Mobility ----
  {
    id: 'downward-dog', name: 'Downward Dog', category: 'yoga',
    muscles: ['Hamstrings', 'Shoulders', 'Calves'], equipment: ['Yoga mat'],
    steps: ['From all fours, lift your hips up and back.', 'Press your heels toward the floor.', 'Lengthen your spine.'],
  },
  {
    id: 'childs-pose', name: "Child's Pose", aliases: ['Childs Pose'], category: 'yoga',
    muscles: ['Back', 'Hips'], equipment: ['Yoga mat'],
    steps: ['Kneel and sit back on your heels.', 'Fold forward, arms extended.', 'Breathe slowly.'],
  },
  {
    id: 'cobra', name: 'Cobra', category: 'yoga',
    muscles: ['Lower back', 'Chest'], equipment: ['Yoga mat'],
    steps: ['Lie face down, hands under shoulders.', 'Press up gently, lifting your chest.', 'Keep your hips down.'],
  },
  {
    id: 'warrior-ii', name: 'Warrior II', category: 'yoga',
    muscles: ['Legs', 'Hips'], equipment: ['Yoga mat'],
    steps: ['Wide stance, front foot forward.', 'Bend the front knee over the ankle.', 'Arms out at shoulder height, gaze forward.'],
  },
  {
    id: 'tree-pose', name: 'Tree Pose', category: 'yoga',
    muscles: ['Balance', 'Hips'], equipment: [],
    steps: ['Stand on one leg.', 'Place the other foot on your calf or thigh, not the knee.', 'Hands at heart or overhead.'],
  },
  {
    id: 'cat-cow', name: 'Cat-Cow', category: 'mobility',
    muscles: ['Spine'], equipment: ['Yoga mat'],
    steps: ['On all fours.', 'Inhale, drop your belly and lift your head.', 'Exhale, round your back.'],
  },
  {
    id: 'the-hundred', name: 'The Hundred', category: 'pilates',
    muscles: ['Abs'], equipment: ['Yoga mat'],
    steps: ['Lie on your back, legs at tabletop or extended.', 'Lift your head and shoulders.', 'Pump your arms, breathing in for 5, out for 5.'],
  },
  {
    id: 'worlds-greatest-stretch', name: "World's Greatest Stretch", category: 'mobility',
    muscles: ['Hips', 'Thoracic spine', 'Hamstrings'], equipment: [],
    steps: ['Step into a deep lunge.', 'Place the same-side elbow to the floor inside your foot.', 'Rotate and reach that arm to the ceiling.'],
  },
  {
    id: 'pigeon-pose', name: 'Pigeon Pose', category: 'stretching',
    muscles: ['Glutes', 'Hips'], equipment: ['Yoga mat'],
    steps: ['From a plank, bring one knee behind the same wrist.', 'Extend the other leg back.', 'Fold forward over the front leg.'],
  },
  {
    id: 'hamstring-stretch', name: 'Hamstring Stretch', category: 'stretching',
    muscles: ['Hamstrings'], equipment: [],
    steps: ['Sit with one leg straight.', 'Hinge from the hips toward your toes.', 'Keep your back long.'],
  },

  // ---- Boxing ----
  {
    id: 'jab-cross', name: 'Jab-Cross', aliases: ['Jab-Cross combos'], category: 'boxing',
    muscles: ['Shoulders', 'Core'], equipment: [],
    steps: ['Stand in your guard, lead foot forward.', 'Jab with the lead hand, snapping it back.', 'Rotate your back hip to throw the cross.'],
    tips: ['Return to your guard after every punch.'],
  },
];

/** Lowercase, drop side qualifiers like "(left)", collapse whitespace. */
const normalise = (name: string) =>
  name
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

const matchKey = (list: LibraryExercise[], key: string) =>
  list.find(entry => [entry.name, ...(entry.aliases ?? [])].some(k => normalise(k) === key)) ?? null;

/**
 * Library entry for a workout's exercise name, tolerating plurals and side
 * labels. `list` defaults to the built-in library; screens pass the live one.
 */
export const findLibraryExercise = (
  name: string,
  list: LibraryExercise[] = EXERCISE_LIBRARY,
): LibraryExercise | null => {
  const key = normalise(name);
  return matchKey(list, key) ?? matchKey(list, key.replace(/s$/, ''));
};

export const getLibraryExercise = (
  id: string,
  list: LibraryExercise[] = EXERCISE_LIBRARY,
): LibraryExercise | null => list.find(e => e.id === id) ?? null;
