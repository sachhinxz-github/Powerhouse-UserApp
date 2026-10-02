import { useEffect, useMemo, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { IconChip } from '@/components/ui/icon-chip';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonList } from '@/components/ui/skeleton';
import { Colors, Elevation, Layout, Spacing } from '@/constants/theme';
import { EMPTY_STATE_IMAGES } from '@/constants/media';
import { subscribeToWorkoutLogs, summarizeLogs, WorkoutLog } from '../services/workout-logs';
import { useUserStore } from '../store/userStore';

const formatDuration = (seconds: number) => {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  return `${hours}h ${mins % 60}m`;
};

const formatDate = (log: WorkoutLog) => {
  try {
    return log.completedAt.toDate().toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return '';
  }
};

const formatTime = (log: WorkoutLog) => {
  try {
    return log.completedAt.toDate().toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

/**
 * Session history.
 *
 * The player has always written `workoutLogs`, but nothing read them back -
 * the only surface was three aggregate numbers on the profile. This is the
 * read side of that data.
 */
export default function HistoryScreen() {
  const router = useRouter();
  const { user } = useUserStore();

  const [logs, setLogs] = useState<WorkoutLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeToWorkoutLogs(
      user.id,
      records => {
        setLogs(records);
        setLoading(false);
      },
      error => {
        console.error('Could not load workout history:', error);
        setLoading(false);
      },
    );
    return unsubscribe;
  }, [user]);

  const summary = useMemo(() => summarizeLogs(logs), [logs]);

  if (!user) return null;

  return (
    <Screen>
      <ScreenHeader
        title="Workout history"
        subtitle={
          loading
            ? undefined
            : `${summary.sessions} ${summary.sessions === 1 ? 'session' : 'sessions'} logged`
        }
      />

      {!loading && logs.length > 0 ? (
        <Animated.View entering={FadeInUp.delay(60).springify()}>
          <Card style={styles.summaryCard}>
            <View style={styles.stat}>
              <ThemedText type="heading1" style={{ color: Colors.primary }}>
                {summary.sessions}
              </ThemedText>
              <ThemedText type="label" style={{ color: Colors.textMuted }}>Sessions</ThemedText>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.stat}>
              <ThemedText type="heading1" style={{ color: Colors.primary }}>
                {summary.finished}
              </ThemedText>
              <ThemedText type="label" style={{ color: Colors.textMuted }}>Completed</ThemedText>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.stat}>
              <ThemedText type="heading1" style={{ color: Colors.primary }}>
                {summary.totalMinutes}
              </ThemedText>
              <ThemedText type="label" style={{ color: Colors.textMuted }}>Minutes</ThemedText>
            </View>
          </Card>
        </Animated.View>
      ) : null}

      {loading ? (
        <SkeletonList count={4} />
      ) : logs.length === 0 ? (
        <EmptyState
          image={EMPTY_STATE_IMAGES.history}
          icon="history"
          title="No sessions yet"
          message="Start a workout and it will show up here with your time and progress."
          actionLabel="Browse workouts"
          onAction={() => router.push('/workouts')}
        />
      ) : (
        logs.map((log, index) => (
          <Animated.View
            key={log.id}
            entering={FadeInUp.delay(Math.min(index, 8) * 50).springify()}
            style={[styles.row, Elevation.sm]}
          >
            <IconChip
              name={log.finished ? 'check-circle-outline' : 'progress-clock'}
              background={log.finished ? 'rgba(34,197,94,0.12)' : Colors.expiringBg}
              color={log.finished ? Colors.activeText : Colors.expiringText}
              size={44}
            />

            <View style={styles.rowBody}>
              <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }} numberOfLines={1}>
                {log.workoutTitle}
              </ThemedText>
              <View style={styles.metaRow}>
                <MaterialCommunityIcons name="calendar" size={13} color={Colors.textMuted} />
                <ThemedText type="small" style={styles.meta}>{formatDate(log)}</ThemedText>
                <View style={styles.dot} />
                <MaterialCommunityIcons name="clock-outline" size={13} color={Colors.textMuted} />
                <ThemedText type="small" style={styles.meta}>
                  {formatDuration(log.durationSeconds)}
                </ThemedText>
              </View>
              <ThemedText type="caption" style={{ color: Colors.textMuted }}>
                {log.completedExercises} of {log.totalExercises} exercises · {formatTime(log)}
              </ThemedText>
            </View>

            <Badge
              label={log.finished ? 'Done' : 'Partial'}
              tone={log.finished ? 'success' : 'warning'}
            />
          </Animated.View>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statDivider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: Colors.border,
    marginHorizontal: Spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    padding: Spacing.lg,
    borderRadius: Layout.radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.md,
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  meta: {
    color: Colors.textMuted,
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: Colors.textMuted,
    marginHorizontal: Spacing.xs,
  },
});
