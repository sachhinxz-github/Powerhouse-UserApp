import React, { useState } from 'react';
import { View, StyleSheet, Pressable, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { useUserStore } from '../store/userStore';

const WORKOUT_PREFERENCES = [
  'Yoga', 'HIIT', 'Strength', 'Cardio', 'CrossFit', 'Pilates', 'Running',
];

const GENDERS = ['Female', 'Male', 'Other', 'Prefer not to say'];
const FITNESS_LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
const FITNESS_GOALS = ['Lose weight', 'Build muscle', 'Stay active', 'Improve endurance'];

/** Selectable pill. Used for every fixed-choice field on this screen. */
function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.chipSelected,
        pressed && styles.chipPressed,
      ]}
    >
      <ThemedText
        type="small"
        style={{ color: selected ? Colors.surface : Colors.textPrimary }}
      >
        {label}
      </ThemedText>
    </Pressable>
  );
}

export default function OnboardingScreen() {
  const { updateUser } = useUserStore();

  const [age, setAge] = useState('');
  const [gender, setGender] = useState('');
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [fitnessGoal, setFitnessGoal] = useState('');
  const [fitnessLevel, setFitnessLevel] = useState('');
  const [selectedPreferences, setSelectedPreferences] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const togglePreference = (pref: string) => {
    setSelectedPreferences(prev =>
      prev.includes(pref) ? prev.filter(p => p !== pref) : [...prev, pref],
    );
  };

  // Light progress signal so the form feels finishable rather than open-ended.
  const answered = [age, gender, height, weight, fitnessGoal, fitnessLevel]
    .filter(Boolean).length + (selectedPreferences.length > 0 ? 1 : 0);
  const progress = answered / 7;

  const handleComplete = async () => {
    setLoading(true);
    try {
      await updateUser({
        age,
        gender,
        height,
        weight,
        fitnessGoal,
        fitnessLevel,
        workoutPreferences: selectedPreferences,
        isOnboarded: true,
      });
    } catch (error: any) {
      // updateUser rolls its optimistic state back, so the member stays on
      // onboarding rather than being dropped into a half-saved profile.
      Alert.alert(
        'Could not save profile',
        error?.message || 'Please check your connection and try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.flex}
    >
      <Screen keyboardShouldPersistTaps="handled">
        <Animated.View entering={ZoomIn.delay(80).springify()} style={styles.header}>
          <ThemedText type="label" style={{ color: Colors.accent }}>Step 1 of 1</ThemedText>
          <ThemedText type="title" style={styles.title}>
            Let&apos;s personalize your experience
          </ThemedText>
          <ThemedText type="body" style={{ color: Colors.textMuted }}>
            Tell us a bit about yourself so we can tailor your workout recommendations.
          </ThemedText>

          <View style={styles.progress}>
            <ProgressBar value={progress} accessibilityLabel="Profile completeness" />
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(180).springify()} style={[styles.card, Elevation.md]}>
          <View style={styles.row}>
            <TextField
              label="Age"
              placeholder="25"
              value={age}
              onChangeText={setAge}
              keyboardType="numeric"
              maxLength={3}
              containerStyle={styles.rowItem}
            />
            <TextField
              label="Height (cm)"
              placeholder="170"
              value={height}
              onChangeText={setHeight}
              keyboardType="numeric"
              maxLength={3}
              containerStyle={styles.rowItemLast}
            />
          </View>

          <TextField
            label="Weight (kg)"
            placeholder="65"
            value={weight}
            onChangeText={setWeight}
            keyboardType="numeric"
            maxLength={3}
          />

          <Field label="Gender">
            {GENDERS.map(option => (
              <Chip
                key={option}
                label={option}
                selected={gender === option}
                onPress={() => setGender(gender === option ? '' : option)}
              />
            ))}
          </Field>

          <Field label="Fitness goal">
            {FITNESS_GOALS.map(option => (
              <Chip
                key={option}
                label={option}
                selected={fitnessGoal === option}
                onPress={() => setFitnessGoal(fitnessGoal === option ? '' : option)}
              />
            ))}
          </Field>

          <Field label="Fitness level">
            {FITNESS_LEVELS.map(option => (
              <Chip
                key={option}
                label={option}
                selected={fitnessLevel === option}
                onPress={() => setFitnessLevel(fitnessLevel === option ? '' : option)}
              />
            ))}
          </Field>

          <Field label="Workout preferences">
            {WORKOUT_PREFERENCES.map(pref => (
              <Chip
                key={pref}
                label={pref}
                selected={selectedPreferences.includes(pref)}
                onPress={() => togglePreference(pref)}
              />
            ))}
          </Field>

          <Button
            label="Complete profile"
            onPress={handleComplete}
            loading={loading}
            style={{ marginTop: Spacing.md }}
            accessibilityHint="Saves your details and opens the app"
          />

          <ThemedText type="caption" style={styles.skipNote}>
            You can change any of this later in your profile.
          </ThemedText>
        </Animated.View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

/** Labelled group of chips. */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <ThemedText type="label" style={styles.fieldLabel}>{label}</ThemedText>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  flex: {
    flex: 1,
  },
  header: {
    marginBottom: Spacing.xl,
  },
  title: {
    color: Colors.primary,
    marginTop: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  progress: {
    marginTop: Spacing.lg,
  },
  card: {
    backgroundColor: Colors.surface,
    padding: Spacing.xl,
    borderRadius: Layout.radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  row: {
    flexDirection: 'row',
  },
  rowItem: {
    flex: 1,
    marginRight: Spacing.md,
  },
  rowItemLast: {
    flex: 1,
  },
  field: {
    marginBottom: Spacing.lg,
  },
  fieldLabel: {
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Layout.radius.full,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipSelected: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  chipPressed: {
    opacity: 0.75,
  },
  skipNote: {
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: Spacing.md,
  },
}));
