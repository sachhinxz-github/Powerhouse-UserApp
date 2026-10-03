import { useEffect, useRef, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Link } from 'expo-router';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { findLibraryExercise } from '@/constants/exercise-library';
import { formatClock } from '@/utils/session-timeline';
import { findNewRecords, lastPerformance, parseRepTarget } from '@/utils/stats';
import { describeExercise, type Exercise } from '../../services/firestore';
import { getWorkoutLogs, type ExerciseLog, type WorkoutLog } from '../../services/workout-logs';
import { useUserStore } from '../../store/userStore';
import {
  haptic,
  playerStyles,
  SessionTopBar,
  useFinishSession,
  useSessionClock,
  useSessionCues,
  type PlayerProps,
} from './session-kit';
import { useContentStore } from '@/store/contentStore';

interface SetRow {
  weight: string;
  reps: string;
  done: boolean;
}

/** Decimal comma tolerant; empty or junk becomes undefined rather than 0. */
const toNumber = (text: string) => {
  const n = parseFloat(text.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/**
 * Starting rows for an exercise: the planned number of sets, prefilled with
 * what the member lifted last time, falling back to the planned rep target.
 */
const plannedRows = (exercise: Exercise, history: WorkoutLog[] | null): SetRow[] => {
  const previous = history ? lastPerformance(history, exercise.name) : null;
  const count = Math.max(exercise.sets ?? 1, 1);
  const targetReps = parseRepTarget(exercise.reps);

  return Array.from({ length: count }, (_, k) => {
    const prev = previous?.[k] ?? previous?.[previous.length - 1];
    return {
      weight: prev?.weightKg ? String(prev.weightKg) : '',
      reps: prev?.reps ? String(prev.reps) : targetReps ? String(targetReps) : '',
      done: false,
    };
  });
};

/** Strength: log weight and reps set by set, with a rest timer after each. */
export function SetsPlayer({ workout, exercises }: PlayerProps) {
  const { user } = useUserStore();
  const library = useContentStore(s => s.exercises);
  const { startedAt, nowMs, elapsed } = useSessionClock();
  const { finish, saving, confirmQuit } = useFinishSession(workout, startedAt, elapsed);
  const cues = useSessionCues();

  const [currentIndex, setCurrentIndex] = useState(0);
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null);
  /** Rows the member has touched. Untouched exercises fall back to `plannedRows`. */
  const [edited, setEdited] = useState<Record<number, SetRow[]>>({});
  const [history, setHistory] = useState<WorkoutLog[] | null>(null);

  // Previous sessions, for prefill and PR detection. Failure only loses prefill.
  useEffect(() => {
    if (!user) return;
    getWorkoutLogs(user.id, 100)
      .then(setHistory)
      .catch(error => {
        console.warn('Could not load history for prefill:', error);
        setHistory([]);
      });
  }, [user]);

  const rowsFor = (i: number) => edited[i] ?? plannedRows(exercises[i], history);
  const isExerciseDone = (i: number) => rowsFor(i).every(r => r.done);

  // Rest is derived, not stored as a counter, so no state is written per tick.
  const restRemaining =
    restEndsAt === null ? null : Math.max(0, Math.ceil((restEndsAt - nowMs) / 1000));
  const isResting = restRemaining !== null && restRemaining > 0;

  // Buzz once when a rest period runs out.
  const wasResting = useRef(false);
  useEffect(() => {
    if (wasResting.current && !isResting) cues.go();
    wasResting.current = isResting;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isResting]);

  const total = exercises.length;
  const doneCount = exercises.filter((_, i) => isExerciseDone(i)).length;
  const allDone = total > 0 && doneCount === total;
  const anySetDone = exercises.some((_, i) => rowsFor(i).some(r => r.done));

  const updateRows = (i: number, change: (rows: SetRow[]) => SetRow[]) =>
    setEdited(prev => ({ ...prev, [i]: change(prev[i] ?? plannedRows(exercises[i], history)) }));

  const editField = (i: number, k: number, field: 'weight' | 'reps', value: string) =>
    updateRows(i, rows => rows.map((r, j) => (j === k ? { ...r, [field]: value } : r)));

  const toggleSet = (i: number, k: number) => {
    haptic.tap();
    const rows = rowsFor(i);
    const nowDone = !rows[k].done;
    const next = rows.map((r, j) => (j === k ? { ...r, done: nowDone } : r));
    setEdited(prev => ({ ...prev, [i]: next }));
    if (!nowDone) return;

    const exerciseFinished = next.every(r => r.done);
    const isLastOverall = exerciseFinished && i === total - 1;
    const rest = exercises[i].restSeconds;
    if (rest && !isLastOverall) setRestEndsAt(Date.now() + rest * 1000);

    if (exerciseFinished && i < total - 1) setCurrentIndex(i + 1);
  };

  const addSet = (i: number) => {
    haptic.tap();
    updateRows(i, rows => {
      const last = rows[rows.length - 1];
      return [...rows, { weight: last?.weight ?? '', reps: last?.reps ?? '', done: false }];
    });
  };

  const save = (finished: boolean) => {
    const logged: ExerciseLog[] = exercises
      .map((exercise, i) => ({
        name: exercise.name,
        sets: rowsFor(i)
          .filter(r => r.done)
          .map(r => {
            const weightKg = toNumber(r.weight);
            const reps = toNumber(r.reps);
            // Omit absent fields: Firestore rejects undefined inside arrays.
            return { ...(weightKg ? { weightKg } : {}), ...(reps ? { reps: Math.round(reps) } : {}) };
          }),
      }))
      .filter(e => e.sets.length > 0);

    const records = findNewRecords(history ?? [], logged);
    const volume = Math.round(
      logged.reduce((sum, e) => sum + e.sets.reduce((s, set) => s + (set.weightKg ?? 0) * (set.reps ?? 0), 0), 0),
    );

    const lines = [
      `${doneCount} of ${total} exercises${volume > 0 ? ` · ${volume.toLocaleString()} kg lifted` : ''}.`,
      ...records.map(r => `🏆 ${r.name}: ${r.weightKg} kg × ${r.reps} (was ${r.previousKg} kg)`),
    ];

    return finish(
      { completedExercises: doneCount, totalExercises: total, finished, exercises: logged },
      lines.join('\n'),
      records.length > 0 ? 'New personal record! 🏆' : undefined,
    );
  };

  const current = exercises[currentIndex];
  const target = describeExercise(current);
  const rows = rowsFor(currentIndex);
  const nextSet = rows.findIndex(r => !r.done);
  const libraryEntry = findLibraryExercise(current.name, library);

  return (
    <>
      <SessionTopBar
        elapsed={elapsed}
        badge={`${doneCount}/${total}`}
        onClose={() => confirmQuit(anySetDone, () => void save(false))}
        muted={cues.muted}
        onToggleMute={cues.toggleMute}
      />

      <ThemedText type="title" style={styles.title} numberOfLines={1}>{workout.title}</ThemedText>

      <View style={styles.progress}>
        <ProgressBar
          value={total > 0 ? doneCount / total : 0}
          accessibilityLabel={`${doneCount} of ${total} exercises complete`}
        />
      </View>

      {isResting ? (
        <Animated.View entering={FadeIn} style={[styles.restCard, Elevation.md]}>
          <MaterialCommunityIcons name="timer-sand" size={22} color={Colors.expiringText} />
          <View style={{ flex: 1 }}>
            <ThemedText type="defaultSemiBold" style={{ color: Colors.expiringText }}>
              Rest · {formatClock(restRemaining)}
            </ThemedText>
            <ThemedText type="caption" style={{ color: Colors.expiringText }}>
              Up next: {current.name}
            </ThemedText>
          </View>
          <Pressable
            onPress={() => setRestEndsAt(null)}
            accessibilityRole="button"
            accessibilityLabel="Skip rest"
            hitSlop={8}
          >
            <ThemedText type="smallBold" style={{ color: Colors.expiringText }}>Skip</ThemedText>
          </Pressable>
        </Animated.View>
      ) : null}

      <Animated.View entering={FadeInUp.springify()} key={currentIndex}>
        <Card elevation="md" style={styles.currentCard}>
          <View style={styles.cardHeader}>
            <ThemedText type="label" style={{ color: Colors.textMuted }}>
              Exercise {currentIndex + 1} of {total}
            </ThemedText>
            {libraryEntry ? (
              <Link href={`/exercise/${libraryEntry.id}` as any} asChild>
                <Pressable accessibilityRole="link" hitSlop={8} style={styles.howTo}>
                  <MaterialCommunityIcons name="information-outline" size={15} color={Colors.accent} />
                  <ThemedText type="smallBold" style={{ color: Colors.accent }}>How to</ThemedText>
                </Pressable>
              </Link>
            ) : null}
          </View>

          <ThemedText type="heading1" style={styles.currentName}>{current.name}</ThemedText>

          {target ? (
            <View style={styles.targetRow}>
              <MaterialCommunityIcons name="repeat" size={16} color={Colors.accent} />
              <ThemedText type="defaultSemiBold" style={{ color: Colors.accent }}>Target {target}</ThemedText>
            </View>
          ) : null}

          {current.notes ? (
            <ThemedText type="small" style={{ color: Colors.textMuted, marginTop: Spacing.sm }}>
              {current.notes}
            </ThemedText>
          ) : null}

          {/* Set table */}
          <View style={styles.setHeader}>
            <ThemedText type="label" style={[styles.colSet, styles.headerText]}>SET</ThemedText>
            <ThemedText type="label" style={[styles.colInput, styles.headerText]}>KG</ThemedText>
            <ThemedText type="label" style={[styles.colInput, styles.headerText]}>REPS</ThemedText>
            <View style={styles.colCheck} />
          </View>

          {rows.map((row, k) => (
            <View key={k} style={[styles.setRow, row.done && styles.setRowDone]}>
              <ThemedText type="smallBold" style={[styles.colSet, { color: Colors.primary }]}>{k + 1}</ThemedText>
              <TextInput
                style={[styles.input, styles.colInput]}
                value={row.weight}
                onChangeText={v => editField(currentIndex, k, 'weight', v)}
                keyboardType="decimal-pad"
                placeholder="-"
                placeholderTextColor={Colors.textMuted}
                accessibilityLabel={`Set ${k + 1} weight in kilograms`}
                selectTextOnFocus
              />
              <TextInput
                style={[styles.input, styles.colInput]}
                value={row.reps}
                onChangeText={v => editField(currentIndex, k, 'reps', v)}
                keyboardType="number-pad"
                placeholder="-"
                placeholderTextColor={Colors.textMuted}
                accessibilityLabel={`Set ${k + 1} reps`}
                selectTextOnFocus
              />
              <Pressable
                onPress={() => toggleSet(currentIndex, k)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: row.done }}
                accessibilityLabel={`Set ${k + 1} done`}
                hitSlop={8}
                style={styles.colCheck}
              >
                <MaterialCommunityIcons
                  name={row.done ? 'check-circle' : 'checkbox-blank-circle-outline'}
                  size={28}
                  color={row.done ? Colors.activeGreen : Colors.border}
                />
              </Pressable>
            </View>
          ))}

          <Pressable onPress={() => addSet(currentIndex)} accessibilityRole="button" style={styles.addSet} hitSlop={6}>
            <MaterialCommunityIcons name="plus" size={16} color={Colors.accent} />
            <ThemedText type="smallBold" style={{ color: Colors.accent }}>Add set</ThemedText>
          </Pressable>

          <View style={styles.currentActions}>
            <Button
              label={nextSet === -1 ? 'All sets done' : `Complete set ${nextSet + 1}`}
              icon={nextSet === -1 ? 'check' : undefined}
              onPress={() => nextSet !== -1 && toggleSet(currentIndex, nextSet)}
              disabled={nextSet === -1}
              variant={nextSet === -1 ? 'secondary' : 'primary'}
            />

            <View style={styles.navRow}>
              <Button
                label="Previous"
                variant="ghost"
                size="sm"
                fullWidth={false}
                disabled={currentIndex === 0}
                onPress={() => {
                  haptic.tap();
                  setCurrentIndex(i => Math.max(0, i - 1));
                }}
              />
              <Button
                label="Next exercise"
                variant="ghost"
                size="sm"
                fullWidth={false}
                disabled={currentIndex >= total - 1}
                onPress={() => {
                  haptic.tap();
                  setCurrentIndex(i => Math.min(total - 1, i + 1));
                }}
              />
            </View>
          </View>
        </Card>
      </Animated.View>

      <ThemedText type="subtitle" style={styles.listTitle}>All exercises</ThemedText>

      {exercises.map((exercise, index) => {
        const isDone = isExerciseDone(index);
        const isCurrent = index === currentIndex;
        const exerciseRows = rowsFor(index);
        const setsDone = exerciseRows.filter(r => r.done).length;

        return (
          <Pressable
            key={`${exercise.name}-${index}`}
            onPress={() => {
              haptic.tap();
              setCurrentIndex(index);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${exercise.name}${isDone ? ', completed' : ''}`}
            accessibilityState={{ selected: isCurrent }}
            style={({ pressed }) => [
              styles.listRow,
              isCurrent && styles.listRowCurrent,
              pressed && styles.pressed,
            ]}
          >
            <MaterialCommunityIcons
              name={isDone ? 'check-circle' : 'circle-outline'}
              size={22}
              color={isDone ? Colors.activeGreen : Colors.border}
            />
            <View style={{ flex: 1 }}>
              <ThemedText
                type="defaultSemiBold"
                style={{
                  color: isDone ? Colors.textMuted : Colors.primary,
                  textDecorationLine: isDone ? 'line-through' : 'none',
                }}
              >
                {exercise.name}
              </ThemedText>
              <ThemedText type="caption" style={{ color: Colors.textMuted }}>
                {setsDone}/{exerciseRows.length} sets
                {describeExercise(exercise) ? ` · ${describeExercise(exercise)}` : ''}
              </ThemedText>
            </View>
          </Pressable>
        );
      })}

      <Button
        label={allDone ? 'Finish workout' : `Finish (${doneCount}/${total})`}
        icon="flag-checkered"
        onPress={() => void save(allDone)}
        loading={saving}
        style={{ marginTop: Spacing.xl }}
        accessibilityHint="Saves this session to your history"
      />
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  ...playerStyles,
  restCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.expiringBg,
    borderRadius: Layout.radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  currentCard: {
    marginBottom: Spacing.xl,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  howTo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  currentName: {
    color: Colors.primary,
    marginTop: Spacing.xs,
  },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.sm,
  },
  setHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: Spacing.lg,
    marginBottom: Spacing.xs,
    gap: Spacing.sm,
  },
  headerText: {
    color: Colors.textMuted,
    textAlign: 'center',
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Layout.radius.sm,
  },
  setRowDone: {
    backgroundColor: Colors.activeBg,
  },
  colSet: {
    width: 36,
    textAlign: 'center',
  },
  colInput: {
    flex: 1,
  },
  colCheck: {
    width: 44,
    alignItems: 'center',
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Layout.radius.sm,
    backgroundColor: Colors.background,
    paddingVertical: Spacing.sm,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '600',
    color: Colors.primary,
  },
  addSet: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    marginTop: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  currentActions: {
    marginTop: Spacing.lg,
    gap: Spacing.sm,
  },
  navRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
}));
