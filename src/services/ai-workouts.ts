import {
  CATEGORY_META,
  WORKOUT_CATEGORIES,
  WORKOUT_FORMATS,
  type WorkoutCategory,
  type WorkoutLevel,
} from '@/constants/workout-types';
import { extractJson, sanitizeWorkout } from '@/utils/workout-builder';
import { chatCompletion, type ChatMessage } from './aiService';
import type { Workout } from './firestore';

export interface AiWorkoutRequest {
  goal: string;
  minutes: number;
  level: WorkoutLevel;
  equipment: string[];
  category: WorkoutCategory | null;
}

/** Exported for tests: the prompt is the contract with the model. */
export const buildWorkoutMessages = (request: AiWorkoutRequest): ChatMessage[] => {
  const system = [
    'You are a certified personal trainer writing workouts for a gym app.',
    'Reply with ONE JSON object and nothing else. No prose, no markdown.',
    'Schema:',
    '{',
    '  "title": string (max 40 chars),',
    '  "description": string (one sentence),',
    `  "category": one of ${WORKOUT_CATEGORIES.map(c => `"${c}"`).join(', ')},`,
    `  "format": one of ${WORKOUT_FORMATS.map(f => `"${f}"`).join(', ')},`,
    '  "level": "beginner" | "intermediate" | "advanced",',
    '  "equipment": string[],',
    '  "muscleGroups": string[],',
    '  "rounds"?: number, "workSeconds"?: number, "restSeconds"?: number   (interval only),',
    '  "timeCapMin"?: number   (amrap and emom only),',
    '  "exercises": [{ "name": string, "sets"?: number, "reps"?: string, "restSeconds"?: number,',
    '                  "durationSeconds"?: number, "distanceKm"?: number, "notes"?: string }]',
    '}',
    'Format rules:',
    '- sets: give every exercise sets, reps and restSeconds.',
    '- interval: set rounds, workSeconds and restSeconds; exercises need only a name.',
    '- timed: give every exercise durationSeconds.',
    '- amrap / emom: set timeCapMin; give every exercise reps.',
    '- distance: give the main exercise distanceKm.',
    'Use only the equipment listed. Keep total time close to the requested minutes.',
    'Use common exercise names (e.g. "Goblet Squat", "Push-ups", "Plank"). 3 to 10 exercises.',
    'Prioritise safety: no advanced moves for beginners.',
  ].join('\n');

  const user = [
    `Goal: ${request.goal.trim() || 'general fitness'}`,
    `Length: about ${request.minutes} minutes`,
    `Level: ${request.level}`,
    `Equipment available: ${request.equipment.length ? request.equipment.join(', ') : 'none (bodyweight only)'}`,
    request.category ? `Style: ${CATEGORY_META[request.category].label}` : 'Style: your choice',
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
};

export class AiWorkoutError extends Error {}

/** Asks the backend's AI route for a workout and returns it validated. */
export const generateWorkout = async (request: AiWorkoutRequest): Promise<Workout> => {
  let reply: string;
  try {
    const response = await chatCompletion(buildWorkoutMessages(request));
    reply = response.choices?.[0]?.message?.content ?? '';
  } catch (error: any) {
    console.warn('AI request failed:', error?.message);
    throw new AiWorkoutError(
      'Could not reach the AI coach. Check your connection, and that the PowerHouse backend is running.',
    );
  }

  const workout = sanitizeWorkout(extractJson(reply));
  if (!workout) {
    throw new AiWorkoutError('The AI coach replied with something unusable. Try again or rephrase your goal.');
  }
  return workout;
};
