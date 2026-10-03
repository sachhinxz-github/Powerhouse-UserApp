import { useCallback, useEffect, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Alert, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { setAudioModeAsync, useAudioPlayer, type AudioPlayer } from 'expo-audio';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Timestamp } from 'firebase/firestore';

import { ThemedText } from '@/components/themed-text';
import { Badge } from '@/components/ui/badge';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';
import { resolveCategory, resolveFormat } from '@/constants/workout-types';
import { formatClock } from '@/utils/session-timeline';
import type { Exercise, Workout } from '../../services/firestore';
import type { NewWorkoutLog } from '../../services/workout-logs';
import { saveWorkoutLog } from '../../services/offline';
import { useUserStore } from '../../store/userStore';

/** Props every format player receives from the session route. */
export interface PlayerProps {
  workout: Workout;
  exercises: Exercise[];
}

export const haptic = {
  tap: () => {
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  },
  strong: () => {
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
  },
  success: () => {
    if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  },
  warning: () => {
    if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  },
};

const TICK_SOUND = require('../../../assets/sounds/tick.wav');
const GO_SOUND = require('../../../assets/sounds/go.wav');
const MUTE_KEY = 'session.soundMuted';

const replay = (player: AudioPlayer) => {
  try {
    player.seekTo(0);
    player.play();
  } catch (error) {
    // A missing audio route must never break the workout.
    console.warn('Could not play cue:', error);
  }
};

/**
 * Sound + haptic cues for timer players: a tick for the final seconds, a
 * "go" tone when work starts or the session ends. Sound can be muted; the
 * choice is remembered on this device. Haptics always fire.
 */
export function useSessionCues() {
  const tickPlayer = useAudioPlayer(TICK_SOUND);
  const goPlayer = useAudioPlayer(GO_SOUND);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    // Mix with the member's music rather than stopping it.
    setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
    AsyncStorage.getItem(MUTE_KEY)
      .then(value => setMuted(value === '1'))
      .catch(() => {});
  }, []);

  const toggleMute = useCallback(() => {
    setMuted(prev => {
      AsyncStorage.setItem(MUTE_KEY, prev ? '0' : '1').catch(() => {});
      return !prev;
    });
  }, []);

  return {
    muted,
    toggleMute,
    tick: () => {
      haptic.tap();
      if (!muted) replay(tickPlayer);
    },
    go: () => {
      haptic.strong();
      if (!muted) replay(goPlayer);
    },
    rest: () => {
      haptic.warning();
      if (!muted) replay(tickPlayer);
    },
    done: () => {
      haptic.success();
      if (!muted) replay(goPlayer);
    },
  };
}

/**
 * Wall-clock session timer. Deriving from Date.now() rather than counting
 * ticks keeps it honest when the app is backgrounded and intervals throttle.
 * Lazy state initialisers rather than refs: these are read during render.
 */
export function useSessionClock() {
  const [startedAt] = useState(() => Timestamp.now());
  const [startedAtMs] = useState(() => Date.now());
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    // 250ms so countdowns flip close to the real second boundary.
    const timer = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  return {
    startedAt,
    nowMs,
    elapsed: Math.max(0, Math.floor((nowMs - startedAtMs) / 1000)),
  };
}

type LogExtras = Pick<NewWorkoutLog, 'completedExercises' | 'totalExercises' | 'finished'> &
  Partial<Pick<NewWorkoutLog, 'rounds' | 'distanceKm' | 'exercises'>>;

/** Saves the session to workoutLogs, then leaves the player with a summary. */
export function useFinishSession(workout: Workout, startedAt: Timestamp, elapsed: number) {
  const router = useRouter();
  const { user, updateUser } = useUserStore();
  const { program, day } = useLocalSearchParams<{ program?: string; day?: string }>();
  const [saving, setSaving] = useState(false);

  const finish = useCallback(
    async (extras: LogExtras, summary: string, title?: string) => {
      if (!user || !workout.id) return;
      setSaving(true);
      try {
        const outcome = await saveWorkoutLog({
          userId: user.id,
          workoutId: workout.id,
          workoutTitle: workout.title,
          category: resolveCategory(workout),
          format: resolveFormat(workout),
          startedAt,
          durationSeconds: elapsed,
          ...extras,
        });

        // Opened from a program day: tick it off. Only a finished session counts,
        // and a failure here must not lose the log that was already saved.
        const active = user.activeProgram;
        if (extras.finished && program && day && active?.programId === program && !active.completedDays.includes(day)) {
          await updateUser({
            activeProgram: { ...active, completedDays: [...active.completedDays, day] },
          }).catch(error => console.warn('Could not update program progress:', error));
        }

        router.back();
        const message = `${workout.title} · ${formatClock(elapsed)} · ${summary}`;
        Alert.alert(
          title ?? (extras.finished ? 'Workout complete' : 'Session saved'),
          outcome === 'queued'
            ? `${message}

You're offline, so this was saved on your phone and will sync automatically.`
            : message,
          [
            { text: 'Share', onPress: () => void Share.share({ message: `💪 ${message}

Trained at PowerHouse Fitness Studio` }) },
            { text: 'Done', style: 'cancel' },
          ],
        );
      } catch (error: any) {
        console.error('Could not save workout log:', error);
        Alert.alert('Could not save', error?.message || 'Your session was not recorded.');
      } finally {
        setSaving(false);
      }
    },
    [user, workout, startedAt, elapsed, router, program, day, updateUser],
  );

  /** Leave immediately when nothing happened, otherwise offer to save. */
  const confirmQuit = useCallback(
    (hasProgress: boolean, saveProgress: () => void) => {
      if (!hasProgress) {
        router.back();
        return;
      }
      Alert.alert('End session?', 'Your progress so far will be saved.', [
        { text: 'Keep going', style: 'cancel' },
        { text: 'End and save', onPress: saveProgress },
      ]);
    },
    [router],
  );

  return { finish, saving, confirmQuit };
}

/** Close button, running clock, and a progress badge. */
export function SessionTopBar({
  elapsed,
  badge,
  onClose,
  muted,
  onToggleMute,
}: {
  elapsed: number;
  badge: string;
  onClose: () => void;
  /** Pass both to show a sound toggle next to the clock. */
  muted?: boolean;
  onToggleMute?: () => void;
}) {
  return (
    <View style={styles.topBar}>
      <Pressable
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="End session"
        hitSlop={12}
        style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
      >
        <MaterialCommunityIcons name="close" size={22} color={Colors.primary} />
      </Pressable>

      <View style={styles.clock}>
        <MaterialCommunityIcons name="timer-outline" size={16} color={Colors.accent} />
        <ThemedText type="heading3" style={{ color: Colors.primary }}>
          {formatClock(elapsed)}
        </ThemedText>
        {onToggleMute ? (
          <Pressable
            onPress={onToggleMute}
            accessibilityRole="switch"
            accessibilityLabel="Sound cues"
            accessibilityState={{ checked: !muted }}
            hitSlop={10}
          >
            <MaterialCommunityIcons
              name={muted ? 'volume-off' : 'volume-high'}
              size={18}
              color={muted ? Colors.textMuted : Colors.accent}
            />
          </Pressable>
        ) : null}
      </View>

      <Badge label={badge} tone="accent" />
    </View>
  );
}

/** Layout shared by every format player. */
export const playerStyles = themed(() => StyleSheet.create({
  title: {
    color: Colors.primary,
  },
  progress: {
    marginTop: Spacing.md,
    marginBottom: Spacing.lg,
  },
  listTitle: {
    color: Colors.primary,
    marginBottom: Spacing.md,
  },
  listRow: {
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
  listRowCurrent: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accentSoft,
  },
  pressed: {
    opacity: 0.85,
  },
}));

const styles = themed(() => StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.lg,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: Layout.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  clock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.surface,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderRadius: Layout.radius.full,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pressed: {
    opacity: 0.85,
  },
}));
