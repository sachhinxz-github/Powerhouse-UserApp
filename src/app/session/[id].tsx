import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';

import { Screen } from '@/components/ui/screen';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { AmrapPlayer } from '@/components/session/amrap-player';
import { DistancePlayer } from '@/components/session/distance-player';
import { SetsPlayer } from '@/components/session/sets-player';
import { TimerPlayer } from '@/components/session/timer-player';
import type { PlayerProps } from '@/components/session/session-kit';
import { Layout, Spacing } from '@/constants/theme';
import { resolveFormat, type WorkoutFormat } from '@/constants/workout-types';
import { getWorkoutById, normalizeExercises, Workout } from '../../services/firestore';

const PLAYERS: Record<WorkoutFormat, (props: PlayerProps) => React.JSX.Element | null> = {
  sets: SetsPlayer,
  interval: TimerPlayer,
  timed: TimerPlayer,
  emom: TimerPlayer,
  amrap: AmrapPlayer,
  distance: DistancePlayer,
};

/** Loads the workout, then hands off to the player for its format. */
export default function WorkoutSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  // Nobody wants the screen to lock mid-set or mid-countdown.
  useKeepAwake();

  const [workout, setWorkout] = useState<Workout | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    getWorkoutById(id)
      .then(setWorkout)
      .catch(error => console.error('Failed to load workout:', error))
      .finally(() => setLoading(false));
  }, [id]);

  const exercises = useMemo(() => normalizeExercises(workout?.exercises), [workout]);

  if (loading) {
    return (
      <Screen>
        <Skeleton height={28} width="50%" />
        <Skeleton height={10} style={{ marginTop: Spacing.lg }} />
        <Skeleton height={160} radius={Layout.radius.xl} style={{ marginTop: Spacing.xl }} />
      </Screen>
    );
  }

  if (!workout || exercises.length === 0) {
    return (
      <Screen>
        <EmptyState
          icon="playlist-remove"
          title="Nothing to do here"
          message="This workout has no exercises listed."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  const Player = PLAYERS[resolveFormat(workout)];

  return (
    <Screen>
      <Player workout={workout} exercises={exercises} />
    </Screen>
  );
}
