import { chatCompletion } from './aiService';
import { AiWorkoutError, buildWorkoutMessages, generateWorkout, type AiWorkoutRequest } from './ai-workouts';

// Hoisted above the imports by babel-jest.
jest.mock('./aiService', () => ({ chatCompletion: jest.fn() }));

const request: AiWorkoutRequest = {
  goal: 'Stronger legs',
  minutes: 30,
  level: 'beginner',
  equipment: ['Dumbbells'],
  category: 'strength',
};

const reply = (content: string) =>
  (chatCompletion as jest.Mock).mockResolvedValueOnce({ choices: [{ message: { role: 'assistant', content } }] });

describe('buildWorkoutMessages', () => {
  it('puts the member request in the user message', () => {
    const [, user] = buildWorkoutMessages(request);
    expect(user.content).toContain('Stronger legs');
    expect(user.content).toContain('about 30 minutes');
    expect(user.content).toContain('Dumbbells');
    expect(user.content).toContain('Style: Strength');
  });

  it('says bodyweight only when no equipment is selected', () => {
    const [, user] = buildWorkoutMessages({ ...request, equipment: [] });
    expect(user.content).toContain('none (bodyweight only)');
  });

  it('demands JSON in the system message', () => {
    const [system] = buildWorkoutMessages(request);
    expect(system.role).toBe('system');
    expect(system.content).toContain('ONE JSON object');
  });
});

describe('generateWorkout', () => {
  it('returns a sanitized workout from a fenced reply', async () => {
    reply('```json\n{"title":"Leg Builder","category":"strength","format":"sets","exercises":[{"name":"Goblet Squat","sets":3,"reps":"10"}]}\n```');
    const workout = await generateWorkout(request);
    expect(workout.title).toBe('Leg Builder');
    expect(workout.exercises).toHaveLength(1);
  });

  it('explains when the reply is unusable', async () => {
    reply('Sorry, I cannot help with that.');
    await expect(generateWorkout(request)).rejects.toBeInstanceOf(AiWorkoutError);
  });

  it('explains when the backend is unreachable', async () => {
    (chatCompletion as jest.Mock).mockRejectedValueOnce(new Error('Network Error'));
    await expect(generateWorkout(request)).rejects.toThrow(/backend is running/);
  });
});
