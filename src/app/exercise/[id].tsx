import { useEffect, useMemo, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';
import { getLibraryExercise } from '@/constants/exercise-library';
import { CATEGORY_META } from '@/constants/workout-types';
import { exerciseKey, personalRecords } from '@/utils/stats';
import { getWorkoutLogs, type WorkoutLog } from '../../services/workout-logs';
import { useUserStore } from '../../store/userStore';
import { useContentStore } from '@/store/contentStore';

/** How-to guide for one exercise, plus the member's best lift if they have one. */
export default function ExerciseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useUserStore();
  const library = useContentStore(s => s.exercises);
  const exercise = id ? getLibraryExercise(id, library) : null;

  const [logs, setLogs] = useState<WorkoutLog[]>([]);
  useEffect(() => {
    if (!user) return;
    getWorkoutLogs(user.id, 200)
      .then(setLogs)
      .catch(error => console.warn('Could not load logs for records:', error));
  }, [user]);

  const record = useMemo(() => {
    if (!exercise) return null;
    const records = personalRecords(logs);
    for (const name of [exercise.name, ...(exercise.aliases ?? [])]) {
      const hit = records.get(exerciseKey(name));
      if (hit) return hit;
    }
    return null;
  }, [logs, exercise]);

  if (!exercise) {
    return (
      <Screen>
        <ScreenHeader title="Exercise" />
        <EmptyState
          icon="magnify-close"
          title="Exercise not found"
          message="It may have been renamed."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  const category = CATEGORY_META[exercise.category];

  return (
    <Screen>
      <ScreenHeader title={exercise.name} subtitle={category.label} />

      <View style={styles.hero}>
        {exercise.imageUrl ? (
          <Image source={{ uri: exercise.imageUrl }} style={styles.heroImage} resizeMode="cover" />
        ) : (
          <ThemedText style={styles.heroEmoji}>{category.emoji}</ThemedText>
        )}
      </View>

      <View style={styles.tagGroup}>
        <ThemedText type="label" style={styles.label}>MUSCLES</ThemedText>
        <View style={styles.tagRow}>
          {exercise.muscles.map(m => <Badge key={m} label={m} tone="accent" />)}
        </View>
      </View>

      <View style={styles.tagGroup}>
        <ThemedText type="label" style={styles.label}>EQUIPMENT</ThemedText>
        <View style={styles.tagRow}>
          {exercise.equipment.length > 0 ? (
            exercise.equipment.map(e => <Badge key={e} label={e} tone="neutral" />)
          ) : (
            <Badge label="None needed" tone="success" />
          )}
        </View>
      </View>

      {record ? (
        <Card style={styles.recordCard}>
          <MaterialCommunityIcons name="trophy" size={24} color={Colors.expiringAmber} />
          <View style={{ flex: 1 }}>
            <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
              Your best: {record.bestWeightKg} kg × {record.repsAtBest}
            </ThemedText>
            <ThemedText type="caption" style={{ color: Colors.textMuted }}>
              Estimated 1-rep max {record.bestOneRepMax} kg
            </ThemedText>
          </View>
        </Card>
      ) : null}

      <ThemedText type="subtitle" style={styles.sectionTitle}>How to do it</ThemedText>
      {exercise.steps.map((step, i) => (
        <View key={i} style={styles.stepRow}>
          <View style={styles.stepIndex}>
            <ThemedText type="smallBold" style={{ color: Colors.accent }}>{i + 1}</ThemedText>
          </View>
          <ThemedText type="body" style={styles.stepText}>{step}</ThemedText>
        </View>
      ))}

      {exercise.tips?.length ? (
        <>
          <ThemedText type="subtitle" style={styles.sectionTitle}>Coaching tips</ThemedText>
          {exercise.tips.map((tip, i) => (
            <View key={i} style={styles.tipRow}>
              <MaterialCommunityIcons name="lightbulb-on-outline" size={18} color={Colors.accent} />
              <ThemedText type="body" style={styles.stepText}>{tip}</ThemedText>
            </View>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  hero: {
    height: 140,
    borderRadius: Layout.radius.xl,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.lg,
    overflow: 'hidden',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroEmoji: {
    fontSize: 64,
    lineHeight: 76,
  },
  tagGroup: {
    gap: Spacing.xs,
    marginBottom: Spacing.md,
  },
  label: {
    color: Colors.textMuted,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  recordCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginTop: Spacing.sm,
  },
  sectionTitle: {
    color: Colors.primary,
    marginTop: Spacing.xl,
    marginBottom: Spacing.md,
  },
  stepRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  stepIndex: {
    width: 28,
    height: 28,
    borderRadius: Layout.radius.full,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    flex: 1,
    color: Colors.primary,
  },
  tipRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
}));
