import { useEffect, useMemo, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { TextField } from '@/components/ui/text-field';
import { Chip } from '@/components/ui/chip';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';
import {
  CATEGORY_META,
  FORMAT_LABELS,
  LEVEL_LABELS,
  WORKOUT_CATEGORIES,
  WORKOUT_FORMATS,
  WORKOUT_LEVELS,
  type WorkoutCategory,
  type WorkoutFormat,
  type WorkoutLevel,
} from '@/constants/workout-types';
import { finalizeWorkout, validateWorkoutDraft } from '@/utils/workout-builder';
import {
  deleteCustomWorkout,
  getCustomWorkout,
  isCustomWorkoutId,
  saveCustomWorkout,
  type CustomWorkout,
} from '../../services/custom-workouts';
import { normalizeExercises, type Exercise, type Workout } from '../../services/firestore';
import { useUserStore } from '../../store/userStore';

/** Exercise fields as typed, converted to numbers only on save. */
interface ExerciseRow {
  name: string;
  sets: string;
  reps: string;
  rest: string;
  seconds: string;
  km: string;
  notes?: string;
}

const emptyRow = (): ExerciseRow => ({ name: '', sets: '3', reps: '10', rest: '60', seconds: '45', km: '', notes: undefined });

const toRow = (e: Exercise): ExerciseRow => ({
  name: e.name,
  sets: e.sets ? String(e.sets) : '',
  reps: e.reps ?? '',
  rest: e.restSeconds !== undefined ? String(e.restSeconds) : '',
  seconds: e.durationSeconds ? String(e.durationSeconds) : '',
  km: e.distanceKm ? String(e.distanceKm) : '',
  notes: e.notes,
});

const n = (text: string) => {
  const v = parseFloat(text.replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? v : undefined;
};

/** Only the fields that matter for the chosen format are kept. */
const toExercise = (row: ExerciseRow, format: WorkoutFormat): Exercise => {
  const base: Exercise = { name: row.name.trim(), ...(row.notes ? { notes: row.notes } : {}) };
  switch (format) {
    case 'sets':
      return {
        ...base,
        ...(n(row.sets) ? { sets: Math.round(n(row.sets)!) } : {}),
        ...(row.reps.trim() ? { reps: row.reps.trim() } : {}),
        ...(n(row.rest) !== undefined ? { restSeconds: Math.round(n(row.rest)!) } : {}),
      };
    case 'timed':
      return { ...base, ...(n(row.seconds) ? { durationSeconds: Math.round(n(row.seconds)!) } : {}) };
    case 'amrap':
    case 'emom':
      return { ...base, ...(row.reps.trim() ? { reps: row.reps.trim() } : {}) };
    case 'distance':
      return {
        ...base,
        ...(n(row.km) ? { distanceKm: n(row.km) } : {}),
        ...(!n(row.km) && n(row.seconds) ? { durationSeconds: Math.round(n(row.seconds)!) } : {}),
      };
    default:
      return base;
  }
};

/** Create a workout from scratch, or edit one of the member's own (`?id=custom_...`). */
export default function CustomWorkoutEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { user } = useUserStore();
  const editing = !!id && isCustomWorkoutId(id);

  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [source, setSource] = useState<CustomWorkout['source']>('manual');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<WorkoutCategory>('strength');
  const [format, setFormat] = useState<WorkoutFormat>('sets');
  const [level, setLevel] = useState<WorkoutLevel>('intermediate');
  const [equipment, setEquipment] = useState('');
  const [rounds, setRounds] = useState('3');
  const [work, setWork] = useState('40');
  const [rest, setRest] = useState('20');
  const [timeCap, setTimeCap] = useState('12');
  const [rows, setRows] = useState<ExerciseRow[]>([emptyRow()]);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (!editing) return;
    getCustomWorkout(id!)
      .then(w => {
        if (!w) return;
        setSource(w.source);
        setTitle(w.title);
        setDescription(w.description ?? '');
        setCategory(w.category ?? 'strength');
        setFormat(w.format ?? CATEGORY_META[w.category ?? 'strength'].defaultFormat);
        setLevel(w.level ?? 'intermediate');
        setEquipment((w.equipment ?? []).join(', '));
        if (w.rounds) setRounds(String(w.rounds));
        if (w.workSeconds) setWork(String(w.workSeconds));
        if (w.restSeconds !== undefined) setRest(String(w.restSeconds));
        if (w.timeCapMin) setTimeCap(String(w.timeCapMin));
        const exercises = normalizeExercises(w.exercises);
        setRows(exercises.length ? exercises.map(toRow) : [emptyRow()]);
      })
      .catch(error => Alert.alert('Could not load', error?.message ?? 'Please try again.'))
      .finally(() => setLoading(false));
  }, [editing, id]);

  const pickCategory = (c: WorkoutCategory) => {
    setCategory(c);
    // Follow the category's natural player until the member picks one themselves.
    setFormat(CATEGORY_META[c].defaultFormat);
  };

  const draft: Workout = useMemo(() => {
    const exercises = rows.filter(r => r.name.trim()).map(r => toExercise(r, format));
    return finalizeWorkout({
      title: title.trim(),
      ...(description.trim() ? { description: description.trim() } : {}),
      category,
      format,
      level,
      equipment: equipment.split(',').map(s => s.trim()).filter(Boolean).slice(0, 8),
      ...(format === 'interval'
        ? { rounds: n(rounds) ? Math.round(n(rounds)!) : 3, workSeconds: n(work) ?? 40, restSeconds: n(rest) ?? 20 }
        : {}),
      ...(format === 'amrap' || format === 'emom' ? { timeCapMin: n(timeCap) ? Math.round(n(timeCap)!) : 12 } : {}),
      exercises,
      duration: '',
      calories: '',
      intensity: 'Medium',
      image: '',
    });
  }, [title, description, category, format, level, equipment, rounds, work, rest, timeCap, rows]);

  const updateRow = (i: number, patch: Partial<ExerciseRow>) =>
    setRows(list => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const moveRow = (i: number, delta: number) =>
    setRows(list => {
      const j = i + delta;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const save = async () => {
    const problems = validateWorkoutDraft(draft);
    setErrors(problems);
    if (problems.length || !user) return;
    setSaving(true);
    try {
      const savedId = await saveCustomWorkout(user.id, draft, source, editing ? id : undefined);
      router.replace(`/workout/${savedId}` as any);
    } catch (error: any) {
      Alert.alert('Could not save', error?.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = () =>
    Alert.alert('Delete workout?', 'This cannot be undone. Your history is kept.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteCustomWorkout(id!);
            router.dismissTo('/workouts');
          } catch (error: any) {
            Alert.alert('Could not delete', error?.message ?? 'Please try again.');
          }
        },
      },
    ]);

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Edit workout" />
        <Skeleton height={50} />
        <Skeleton height={120} style={{ marginTop: Spacing.lg }} />
      </Screen>
    );
  }

  const numberField = (label: string, value: string, onChange: (v: string) => void) => (
    <View style={{ flex: 1 }}>
      <ThemedText type="label" style={styles.miniLabel}>{label}</ThemedText>
      <TextInput
        style={styles.miniInput}
        value={value}
        onChangeText={onChange}
        keyboardType="number-pad"
        accessibilityLabel={label}
      />
    </View>
  );

  return (
    <Screen keyboardShouldPersistTaps="handled">
      <ScreenHeader
        title={editing ? 'Edit workout' : 'New workout'}
        subtitle={`${draft.duration} · ${FORMAT_LABELS[format]}`}
      />

      <TextField label="Name" placeholder="e.g. Friday Leg Day" value={title} onChangeText={setTitle} maxLength={60} />
      <TextField
        label="Description (optional)"
        placeholder="What is this workout for?"
        value={description}
        onChangeText={setDescription}
        maxLength={240}
      />

      <ThemedText type="label" style={styles.label}>TYPE</ThemedText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.scroller}>
        {WORKOUT_CATEGORIES.map(c => (
          <Chip key={c} label={CATEGORY_META[c].label} emoji={CATEGORY_META[c].emoji} selected={category === c} onPress={() => pickCategory(c)} />
        ))}
      </ScrollView>

      <ThemedText type="label" style={styles.label}>HOW IT PLAYS</ThemedText>
      <View style={styles.wrap}>
        {WORKOUT_FORMATS.map(f => (
          <Chip key={f} label={FORMAT_LABELS[f]} selected={format === f} onPress={() => setFormat(f)} />
        ))}
      </View>

      <ThemedText type="label" style={styles.label}>LEVEL</ThemedText>
      <View style={styles.wrap}>
        {WORKOUT_LEVELS.map(l => (
          <Chip key={l} label={LEVEL_LABELS[l]} selected={level === l} onPress={() => setLevel(l)} />
        ))}
      </View>

      {format === 'interval' ? (
        <Card style={styles.settings}>
          {numberField('ROUNDS', rounds, setRounds)}
          {numberField('WORK (S)', work, setWork)}
          {numberField('REST (S)', rest, setRest)}
        </Card>
      ) : null}
      {format === 'amrap' || format === 'emom' ? (
        <Card style={styles.settings}>{numberField('TIME CAP (MIN)', timeCap, setTimeCap)}</Card>
      ) : null}

      <TextField
        label="Equipment (comma separated, blank for none)"
        icon="dumbbell"
        placeholder="Dumbbells, Bench"
        value={equipment}
        onChangeText={setEquipment}
        containerStyle={{ marginTop: Spacing.md }}
      />

      <ThemedText type="subtitle" style={styles.sectionTitle}>Exercises</ThemedText>
      {rows.map((row, i) => (
        <Card key={i} style={styles.exerciseCard}>
          <View style={styles.exerciseHeader}>
            <ThemedText type="smallBold" style={{ color: Colors.accent }}>{i + 1}</ThemedText>
            <TextInput
              style={styles.nameInput}
              value={row.name}
              onChangeText={name => updateRow(i, { name })}
              placeholder="Exercise name"
              placeholderTextColor={Colors.textMuted}
              accessibilityLabel={`Exercise ${i + 1} name`}
              maxLength={60}
            />
            <Pressable onPress={() => moveRow(i, -1)} disabled={i === 0} hitSlop={6} accessibilityLabel="Move up">
              <MaterialCommunityIcons name="chevron-up" size={22} color={i === 0 ? Colors.border : Colors.textMuted} />
            </Pressable>
            <Pressable onPress={() => moveRow(i, 1)} disabled={i === rows.length - 1} hitSlop={6} accessibilityLabel="Move down">
              <MaterialCommunityIcons name="chevron-down" size={22} color={i === rows.length - 1 ? Colors.border : Colors.textMuted} />
            </Pressable>
            <Pressable
              onPress={() => setRows(list => (list.length > 1 ? list.filter((_, j) => j !== i) : [emptyRow()]))}
              hitSlop={6}
              accessibilityLabel={`Remove exercise ${i + 1}`}
            >
              <MaterialCommunityIcons name="trash-can-outline" size={20} color={Colors.expiredRed} />
            </Pressable>
          </View>

          {format === 'sets' ? (
            <View style={styles.fieldRow}>
              {numberField('SETS', row.sets, sets => updateRow(i, { sets }))}
              <View style={{ flex: 1 }}>
                <ThemedText type="label" style={styles.miniLabel}>REPS</ThemedText>
                <TextInput style={styles.miniInput} value={row.reps} onChangeText={reps => updateRow(i, { reps })} accessibilityLabel="Reps" />
              </View>
              {numberField('REST (S)', row.rest, r => updateRow(i, { rest: r }))}
            </View>
          ) : null}
          {format === 'timed' ? (
            <View style={styles.fieldRow}>{numberField('HOLD (S)', row.seconds, seconds => updateRow(i, { seconds }))}</View>
          ) : null}
          {format === 'amrap' || format === 'emom' ? (
            <View style={styles.fieldRow}>
              <View style={{ flex: 1 }}>
                <ThemedText type="label" style={styles.miniLabel}>REPS</ThemedText>
                <TextInput style={styles.miniInput} value={row.reps} onChangeText={reps => updateRow(i, { reps })} accessibilityLabel="Reps" />
              </View>
            </View>
          ) : null}
          {format === 'distance' ? (
            <View style={styles.fieldRow}>
              <View style={{ flex: 1 }}>
                <ThemedText type="label" style={styles.miniLabel}>DISTANCE (KM)</ThemedText>
                <TextInput style={styles.miniInput} value={row.km} onChangeText={km => updateRow(i, { km })} keyboardType="decimal-pad" accessibilityLabel="Distance in kilometres" />
              </View>
              {numberField('OR TIME (S)', row.seconds, seconds => updateRow(i, { seconds }))}
            </View>
          ) : null}
        </Card>
      ))}

      <Button
        label="Add exercise"
        icon="plus"
        variant="ghost"
        onPress={() => setRows(list => (list.length < 30 ? [...list, emptyRow()] : list))}
      />

      {errors.length ? (
        <Card style={styles.errorCard}>
          {errors.map(e => (
            <ThemedText key={e} type="small" style={{ color: Colors.expiredText }}>• {e}</ThemedText>
          ))}
        </Card>
      ) : null}

      <Button label="Save workout" icon="content-save-outline" onPress={save} loading={saving} style={{ marginTop: Spacing.lg }} />
      {editing ? (
        <Button label="Delete workout" variant="ghost" onPress={confirmDelete} style={{ marginTop: Spacing.sm }} />
      ) : null}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  label: {
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
    marginTop: Spacing.xs,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  row: {
    gap: Spacing.sm,
  },
  scroller: {
    flexGrow: 0,
    marginBottom: Spacing.md,
  },
  settings: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  sectionTitle: {
    color: Colors.primary,
    marginTop: Spacing.lg,
    marginBottom: Spacing.md,
  },
  exerciseCard: {
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  exerciseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  nameInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: Colors.primary,
    paddingVertical: Spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  miniLabel: {
    color: Colors.textMuted,
    marginBottom: 4,
  },
  miniInput: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Layout.radius.sm,
    backgroundColor: Colors.background,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    fontSize: 15,
    color: Colors.primary,
    textAlign: 'center',
  },
  errorCard: {
    backgroundColor: Colors.expiredBg,
    marginTop: Spacing.md,
    gap: 4,
  },
}));
