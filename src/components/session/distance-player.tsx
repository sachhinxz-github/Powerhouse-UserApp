import { useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { TextField } from '@/components/ui/text-field';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';
import { formatClock, formatPace } from '@/utils/session-timeline';
import { describeExercise } from '../../services/firestore';
import { playerStyles, SessionTopBar, useFinishSession, useSessionClock, type PlayerProps } from './session-kit';

/**
 * Cardio logged by distance. The app has no GPS tracking, so the member
 * enters how far they went (treadmill, bike or rower readout) and the player
 * times it and works out pace.
 */
export function DistancePlayer({ workout, exercises }: PlayerProps) {
  const { startedAt, elapsed } = useSessionClock();
  const { finish, saving, confirmQuit } = useFinishSession(workout, startedAt, elapsed);

  const targetKm = exercises.reduce((sum, e) => sum + (e.distanceKm ?? 0), 0);
  const [distanceText, setDistanceText] = useState('');

  // Accept "5,2" as well as "5.2" for locales that use a decimal comma.
  const distanceKm = parseFloat(distanceText.replace(',', '.'));
  const validDistance = Number.isFinite(distanceKm) && distanceKm > 0 && distanceKm < 1000;
  const pace = validDistance ? formatPace(distanceKm, elapsed) : null;

  const save = (finished: boolean) => {
    const covered = validDistance ? Math.round(distanceKm * 100) / 100 : 0;
    return finish(
      {
        completedExercises: covered > 0 ? exercises.length : 0,
        totalExercises: exercises.length,
        finished,
        distanceKm: covered,
      },
      covered > 0 ? `${covered} km${pace ? ` · ${pace}` : ''}.` : 'no distance logged.',
    );
  };

  return (
    <>
      <SessionTopBar
        elapsed={elapsed}
        badge={targetKm > 0 ? `Target ${targetKm} km` : 'Cardio'}
        onClose={() => confirmQuit(validDistance, () => void save(false))}
      />

      <ThemedText type="title" style={playerStyles.title} numberOfLines={1}>{workout.title}</ThemedText>

      <Card elevation="md" style={styles.statCard}>
        <View style={styles.stat}>
          <MaterialCommunityIcons name="timer-outline" size={20} color={Colors.accent} />
          <ThemedText style={styles.statValue}>{formatClock(elapsed)}</ThemedText>
          <ThemedText type="label" style={{ color: Colors.textMuted }}>TIME</ThemedText>
        </View>
        <View style={styles.divider} />
        <View style={styles.stat}>
          <MaterialCommunityIcons name="speedometer" size={20} color={Colors.accent} />
          <ThemedText style={styles.statValue}>{pace ?? '--'}</ThemedText>
          <ThemedText type="label" style={{ color: Colors.textMuted }}>PACE</ThemedText>
        </View>
      </Card>

      <TextField
        label="Distance covered (km)"
        icon="map-marker-distance"
        placeholder={targetKm > 0 ? String(targetKm) : 'e.g. 5'}
        keyboardType="decimal-pad"
        value={distanceText}
        onChangeText={setDistanceText}
        error={distanceText && !validDistance ? 'Enter a distance in kilometres.' : undefined}
        returnKeyType="done"
      />

      <Button
        label="Finish and save"
        icon="flag-checkered"
        onPress={() => void save(!targetKm || (validDistance && distanceKm >= targetKm))}
        disabled={!validDistance}
        loading={saving}
        accessibilityHint="Saves this session to your history"
      />

      <ThemedText type="subtitle" style={[playerStyles.listTitle, { marginTop: Spacing.xl }]}>
        The plan
      </ThemedText>
      {exercises.map((exercise, i) => (
        <View key={`${exercise.name}-${i}`} style={playerStyles.listRow}>
          <MaterialCommunityIcons name="run" size={20} color={Colors.accent} />
          <View style={{ flex: 1 }}>
            <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>{exercise.name}</ThemedText>
            {exercise.notes ? (
              <ThemedText type="caption" style={{ color: Colors.textMuted }}>{exercise.notes}</ThemedText>
            ) : null}
          </View>
          {describeExercise(exercise) ? (
            <ThemedText type="caption" style={{ color: Colors.textMuted }}>
              {describeExercise(exercise)}
            </ThemedText>
          ) : null}
        </View>
      ))}
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  statCard: {
    flexDirection: 'row',
    marginTop: Spacing.lg,
    marginBottom: Spacing.xl,
    borderRadius: Layout.radius.xl,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: Spacing.md,
  },
  statValue: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
    color: Colors.primary,
    fontVariant: ['tabular-nums'],
  },
  divider: {
    width: 1,
    backgroundColor: Colors.border,
  },
}));
