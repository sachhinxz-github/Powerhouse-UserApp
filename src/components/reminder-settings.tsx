import { useState } from 'react';
import { Alert, StyleSheet, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { IconChip } from '@/components/ui/icon-chip';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { scheduleWorkoutReminders, type ReminderSchedule } from '../services/push';
import { useUserStore } from '../store/userStore';

/** Monday-first for display; values are expo-notifications weekdays (1 = Sunday). */
const DAYS: { label: string; value: number }[] = [
  { label: 'Mon', value: 2 },
  { label: 'Tue', value: 3 },
  { label: 'Wed', value: 4 },
  { label: 'Thu', value: 5 },
  { label: 'Fri', value: 6 },
  { label: 'Sat', value: 7 },
  { label: 'Sun', value: 1 },
];

const TIMES = [6, 7, 9, 12, 17, 18, 19, 20];

const timeLabel = (hour: number) => {
  const suffix = hour < 12 ? 'am' : 'pm';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${suffix}`;
};

const DEFAULT: ReminderSchedule = { enabled: false, weekdays: [2, 4, 6], hour: 18, minute: 0 };

/** Pick days and a time; the phone reminds the member to train every week. */
export function ReminderSettings() {
  const { user, updateUser } = useUserStore();
  const [schedule, setSchedule] = useState<ReminderSchedule>(user?.workoutReminders ?? DEFAULT);
  const [saving, setSaving] = useState(false);

  const toggleDay = (value: number) =>
    setSchedule(s => ({
      ...s,
      weekdays: s.weekdays.includes(value) ? s.weekdays.filter(d => d !== value) : [...s.weekdays, value],
    }));

  const apply = async () => {
    setSaving(true);
    try {
      const outcome = await scheduleWorkoutReminders(schedule);
      if (outcome === 'denied') {
        Alert.alert('Permission needed', 'Allow notifications for PowerHouse in your device settings.');
        return;
      }
      if (outcome === 'unsupported') {
        Alert.alert('Not available here', 'Reminders need the PowerHouse app on a phone.');
        return;
      }
      await updateUser({ workoutReminders: schedule });
      Alert.alert(
        outcome === 'scheduled' ? 'Reminders set' : 'Reminders off',
        outcome === 'scheduled'
          ? `We'll nudge you at ${timeLabel(schedule.hour)} on ${DAYS.filter(d => schedule.weekdays.includes(d.value)).map(d => d.label).join(', ')}.`
          : 'You will not get workout reminders.',
      );
    } catch (error: any) {
      Alert.alert('Could not save reminders', error?.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.group, Elevation.sm]}>
      <View style={styles.row}>
        <IconChip name="alarm" background={Colors.accentSoft} color={Colors.accent} />
        <View style={{ flex: 1 }}>
          <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>Workout reminders</ThemedText>
          <ThemedText type="caption" style={{ color: Colors.textMuted }}>A weekly nudge on the days you train</ThemedText>
        </View>
        <Switch
          trackColor={{ false: Colors.border, true: Colors.accent }}
          thumbColor={Colors.surface}
          ios_backgroundColor={Colors.border}
          value={schedule.enabled}
          onValueChange={enabled => setSchedule(s => ({ ...s, enabled }))}
          accessibilityLabel="Workout reminders"
        />
      </View>

      {schedule.enabled ? (
        <View style={styles.body}>
          <ThemedText type="label" style={styles.label}>DAYS</ThemedText>
          <View style={styles.wrap}>
            {DAYS.map(d => (
              <Chip key={d.value} label={d.label} selected={schedule.weekdays.includes(d.value)} onPress={() => toggleDay(d.value)} />
            ))}
          </View>
          <ThemedText type="label" style={styles.label}>TIME</ThemedText>
          <View style={styles.wrap}>
            {TIMES.map(h => (
              <Chip key={h} label={timeLabel(h)} selected={schedule.hour === h} onPress={() => setSchedule(s => ({ ...s, hour: h, minute: 0 }))} />
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.body}>
        <Button
          label="Save reminders"
          size="sm"
          variant="secondary"
          onPress={apply}
          loading={saving}
          disabled={schedule.enabled && schedule.weekdays.length === 0}
        />
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  group: {
    backgroundColor: Colors.surface,
    borderRadius: Layout.radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
  },
  body: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.lg,
  },
  label: {
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
}));
