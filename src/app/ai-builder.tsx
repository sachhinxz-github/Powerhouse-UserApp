import { useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { TextField } from '@/components/ui/text-field';
import { Chip } from '@/components/ui/chip';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Colors, Spacing, themed } from '@/constants/theme';
import {
  CATEGORY_META,
  FORMAT_LABELS,
  LEVEL_LABELS,
  resolveFormat,
  WORKOUT_CATEGORIES,
  WORKOUT_LEVELS,
  type WorkoutCategory,
  type WorkoutLevel,
} from '@/constants/workout-types';
import { generateWorkout } from '../services/ai-workouts';
import { saveCustomWorkout } from '../services/custom-workouts';
import { describeExercise, normalizeExercises, type Workout } from '../services/firestore';
import { useUserStore } from '../store/userStore';

const MINUTES = [15, 30, 45, 60];
const EQUIPMENT = ['Dumbbells', 'Barbell', 'Kettlebell', 'Pull-up bar', 'Resistance band', 'Treadmill', 'Yoga mat'];
const GOAL_IDEAS = ['Stronger legs', 'Burn fat fast', 'Fix my posture', 'Upper body pump', 'Relax and stretch'];

const levelFromProfile = (level?: string): WorkoutLevel => {
  const l = (level ?? '').toLowerCase();
  return (WORKOUT_LEVELS as readonly string[]).includes(l) ? (l as WorkoutLevel) : 'beginner';
};

/** Describe what you want; the AI coach writes a workout you can save and start. */
export default function AiBuilderScreen() {
  const router = useRouter();
  const { user } = useUserStore();

  const [goal, setGoal] = useState('');
  const [minutes, setMinutes] = useState(30);
  const [level, setLevel] = useState<WorkoutLevel>(() => levelFromProfile(user?.fitnessLevel));
  const [equipment, setEquipment] = useState<string[]>([]);
  const [category, setCategory] = useState<WorkoutCategory | null>(null);

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<Workout | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggleEquipment = (item: string) =>
    setEquipment(list => (list.includes(item) ? list.filter(e => e !== item) : [...list, item]));

  const generate = async () => {
    setGenerating(true);
    setError(null);
    setResult(null);
    try {
      setResult(await generateWorkout({ goal, minutes, level, equipment, category }));
    } catch (err: any) {
      setError(err?.message ?? 'Something went wrong.');
    } finally {
      setGenerating(false);
    }
  };

  const save = async (thenEdit: boolean) => {
    if (!user || !result) return;
    setSaving(true);
    try {
      const id = await saveCustomWorkout(user.id, result, 'ai');
      router.replace((thenEdit ? `/custom/edit?id=${id}` : `/workout/${id}`) as any);
    } catch (err: any) {
      Alert.alert('Could not save', err?.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const exercises = result ? normalizeExercises(result.exercises) : [];

  return (
    <Screen keyboardShouldPersistTaps="handled">
      <ScreenHeader title="AI workout builder" subtitle="Describe it, we'll write it" />

      <TextField
        label="What do you want to work on?"
        icon="creation"
        placeholder="e.g. Stronger legs, nothing jumpy"
        value={goal}
        onChangeText={setGoal}
        maxLength={160}
      />
      <View style={[styles.wrap, { marginTop: -Spacing.sm, marginBottom: Spacing.lg }]}>
        {GOAL_IDEAS.map(idea => (
          <Chip key={idea} label={idea} selected={goal === idea} onPress={() => setGoal(idea)} />
        ))}
      </View>

      <ThemedText type="label" style={styles.label}>LENGTH</ThemedText>
      <View style={styles.wrap}>
        {MINUTES.map(m => (
          <Chip key={m} label={`${m} min`} selected={minutes === m} onPress={() => setMinutes(m)} />
        ))}
      </View>

      <ThemedText type="label" style={styles.label}>LEVEL</ThemedText>
      <View style={styles.wrap}>
        {WORKOUT_LEVELS.map(l => (
          <Chip key={l} label={LEVEL_LABELS[l]} selected={level === l} onPress={() => setLevel(l)} />
        ))}
      </View>

      <ThemedText type="label" style={styles.label}>EQUIPMENT (NONE = BODYWEIGHT)</ThemedText>
      <View style={styles.wrap}>
        {EQUIPMENT.map(item => (
          <Chip key={item} label={item} selected={equipment.includes(item)} onPress={() => toggleEquipment(item)} />
        ))}
      </View>

      <ThemedText type="label" style={styles.label}>STYLE</ThemedText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={{ flexGrow: 0 }}>
        <Chip label="Any" selected={category === null} onPress={() => setCategory(null)} />
        {WORKOUT_CATEGORIES.map(c => (
          <Chip
            key={c}
            label={CATEGORY_META[c].label}
            emoji={CATEGORY_META[c].emoji}
            selected={category === c}
            onPress={() => setCategory(c)}
          />
        ))}
      </ScrollView>

      <Button
        label={result ? 'Generate another' : 'Generate workout'}
        icon="creation"
        onPress={generate}
        loading={generating}
        style={{ marginTop: Spacing.xl }}
      />

      {error ? (
        <Card style={styles.errorCard}>
          <MaterialCommunityIcons name="alert-circle-outline" size={20} color={Colors.expiredText} />
          <ThemedText type="small" style={{ color: Colors.expiredText, flex: 1 }}>{error}</ThemedText>
        </Card>
      ) : null}

      {result ? (
        <Animated.View entering={FadeInUp.springify()}>
          <Card elevation="md" style={styles.preview}>
            <ThemedText type="heading2" style={{ color: Colors.primary }}>{result.title}</ThemedText>
            {result.description ? (
              <ThemedText type="small" style={{ color: Colors.textMuted }}>{result.description}</ThemedText>
            ) : null}
            <View style={styles.wrap}>
              <Badge label={CATEGORY_META[result.category ?? 'strength'].label} tone="accent" />
              <Badge label={FORMAT_LABELS[resolveFormat(result)]} tone="neutral" />
              <Badge label={result.duration} tone="neutral" />
            </View>

            {exercises.map((exercise, i) => (
              <View key={`${exercise.name}-${i}`} style={styles.exerciseRow}>
                <ThemedText type="smallBold" style={{ color: Colors.accent, width: 20 }}>{i + 1}</ThemedText>
                <ThemedText type="defaultSemiBold" style={{ color: Colors.primary, flex: 1 }}>{exercise.name}</ThemedText>
                <ThemedText type="caption" style={{ color: Colors.textMuted }}>{describeExercise(exercise)}</ThemedText>
              </View>
            ))}

            <ThemedText type="caption" style={{ color: Colors.textMuted, marginTop: Spacing.xs }}>
              AI-generated. Check the moves suit you, and stop if anything hurts.
            </ThemedText>
          </Card>

          <Button label="Save and open" icon="content-save-outline" onPress={() => save(false)} loading={saving} />
          <Button
            label="Save and edit"
            variant="ghost"
            onPress={() => save(true)}
            disabled={saving}
            style={{ marginTop: Spacing.sm }}
          />
        </Animated.View>
      ) : null}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  label: {
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
    marginTop: Spacing.sm,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  row: {
    gap: Spacing.sm,
  },
  errorCard: {
    flexDirection: 'row',
    gap: Spacing.sm,
    alignItems: 'center',
    marginTop: Spacing.lg,
    backgroundColor: Colors.expiredBg,
  },
  preview: {
    marginTop: Spacing.xl,
    marginBottom: Spacing.lg,
    gap: Spacing.sm,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
}));
