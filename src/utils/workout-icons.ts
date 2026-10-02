/**
 * Emoji shown for a workout, derived from its free-text `type` field.
 * Shared by the workouts list and the workout detail screen.
 */
export const getEmojiForWorkoutType = (type: string) => {
  const t = type.toLowerCase();
  if (t.includes('cardio') || t.includes('hiit') || t.includes('intensity')) return '🏃‍♂️';
  if (t.includes('strength') || t.includes('pump')) return '🏋️‍♂️';
  if (t.includes('yoga') || t.includes('core') || t.includes('flexibility')) return '🧘‍♀️';
  return '🦾';
};
