import { useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { EmptyState } from '@/components/ui/empty-state';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';
import { dayKeyFor, getProgram, programProgress } from '@/constants/programs';
import { LEVEL_LABELS } from '@/constants/workout-types';
import { useUserStore } from '../../store/userStore';
import { useContentStore } from '@/store/contentStore';

/** A program's weeks and days, with enrol / leave and per-day progress. */
export default function ProgramDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, updateUser } = useUserStore();
  const programList = useContentStore(s => s.programs);
  const [busy, setBusy] = useState(false);
  const program = id ? getProgram(id, programList) : null;

  if (!program || !user) {
    return (
      <Screen>
        <ScreenHeader title="Program" />
        <EmptyState icon="calendar-remove" title="Program not found" actionLabel="Go back" onAction={() => router.back()} />
      </Screen>
    );
  }

  const enrolled = user.activeProgram?.programId === program.id;
  const completed = enrolled ? (user.activeProgram?.completedDays ?? []) : [];
  const progress = programProgress(program, completed);

  const setActive = async (next: typeof user.activeProgram) => {
    setBusy(true);
    try {
      await updateUser({ activeProgram: next });
    } catch {
      Alert.alert('Could not update', 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const enrol = () => {
    const start = () =>
      setActive({ programId: program.id, startedAt: new Date().toISOString(), completedDays: [] });
    if (user.activeProgram && !enrolled) {
      Alert.alert('Switch program?', 'Your progress in your current program will be reset.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Switch', onPress: start },
      ]);
    } else {
      void start();
    }
  };

  const leave = () =>
    Alert.alert('Leave program?', 'Your progress in this program will be cleared.', [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => void setActive(null) },
    ]);

  const openDay = (workoutId: string, key: string) =>
    router.push((enrolled ? `/workout/${workoutId}?program=${program.id}&day=${key}` : `/workout/${workoutId}`) as any);

  return (
    <Screen>
      <ScreenHeader title={program.title} subtitle={`${program.weeks.length} weeks · ${LEVEL_LABELS[program.level]}`} />

      <Card style={styles.intro}>
        <ThemedText style={styles.emoji}>{program.emoji}</ThemedText>
        <ThemedText type="body" style={{ color: Colors.primary, textAlign: 'center' }}>{program.description}</ThemedText>
        <View style={styles.badges}>
          <Badge label={program.goal} tone="accent" />
          <Badge label={`${progress.total} sessions`} tone="neutral" />
        </View>
        {enrolled ? (
          <View style={{ alignSelf: 'stretch', marginTop: Spacing.sm }}>
            <ProgressBar value={progress.done / progress.total} accessibilityLabel="Program progress" />
            <ThemedText type="caption" style={{ color: Colors.textMuted, textAlign: 'center', marginTop: 4 }}>
              {progress.next ? `${progress.done} of ${progress.total} done` : 'Program complete! 🎉'}
            </ThemedText>
          </View>
        ) : null}
      </Card>

      {enrolled && progress.next ? (
        <Button
          label={`Start next: ${progress.next.entry.title}`}
          icon="play"
          onPress={() => openDay(progress.next!.entry.workoutId, progress.next!.key)}
        />
      ) : !enrolled ? (
        <Button label="Start this program" icon="flag-outline" onPress={enrol} loading={busy} />
      ) : null}

      {program.weeks.map((days, w) => (
        <View key={w} style={styles.week}>
          <ThemedText type="label" style={styles.weekTitle}>WEEK {w + 1}</ThemedText>
          {days.map((entry, d) => {
            const key = dayKeyFor(w, d);
            const done = completed.includes(key);
            const isNext = enrolled && progress.next?.key === key;
            return (
              <Pressable
                key={key}
                onPress={() => openDay(entry.workoutId, key)}
                accessibilityRole="button"
                accessibilityLabel={`Week ${w + 1} day ${d + 1}: ${entry.title}${done ? ', done' : ''}`}
                style={({ pressed }) => [styles.dayRow, isNext && styles.dayNext, pressed && { opacity: 0.85 }]}
              >
                <MaterialCommunityIcons
                  name={done ? 'check-circle' : isNext ? 'play-circle' : 'circle-outline'}
                  size={22}
                  color={done ? Colors.activeGreen : isNext ? Colors.accent : Colors.border}
                />
                <View style={{ flex: 1 }}>
                  <ThemedText type="caption" style={{ color: Colors.textMuted }}>Day {d + 1}</ThemedText>
                  <ThemedText
                    type="defaultSemiBold"
                    style={{ color: done ? Colors.textMuted : Colors.primary }}
                  >
                    {entry.title}
                  </ThemedText>
                </View>
                <MaterialCommunityIcons name="chevron-right" size={20} color={Colors.textMuted} />
              </Pressable>
            );
          })}
        </View>
      ))}

      {enrolled ? (
        <Button label="Leave program" variant="ghost" onPress={leave} disabled={busy} style={{ marginTop: Spacing.md }} />
      ) : null}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  intro: {
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  emoji: {
    fontSize: 44,
    lineHeight: 52,
  },
  badges: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  week: {
    marginTop: Spacing.xl,
  },
  weekTitle: {
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
    marginLeft: Spacing.xs,
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderRadius: Layout.radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.sm,
  },
  dayNext: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accentSoft,
  },
}));
