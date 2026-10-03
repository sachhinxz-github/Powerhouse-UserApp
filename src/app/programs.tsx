import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Badge } from '@/components/ui/badge';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { programProgress } from '@/constants/programs';
import { LEVEL_LABELS } from '@/constants/workout-types';
import { useUserStore } from '../store/userStore';
import { useContentStore } from '@/store/contentStore';

/** Multi-week plans. The one the member is following is pinned first. */
export default function ProgramsScreen() {
  const { user } = useUserStore();
  const programList = useContentStore(s => s.programs);
  const activeId = user?.activeProgram?.programId;
  const ordered = [...programList].sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId));

  return (
    <Screen>
      <ScreenHeader title="Programs" subtitle="Follow a plan week by week" />

      {ordered.map((program, index) => {
        const active = program.id === activeId;
        const progress = active ? programProgress(program, user?.activeProgram?.completedDays ?? []) : null;
        const perWeek = program.weeks[0]?.length ?? 0;

        return (
          <Link key={program.id} href={`/program/${program.id}` as any} asChild>
            <Pressable accessibilityRole="button" style={({ pressed }) => pressed && { opacity: 0.9 }}>
              <Animated.View
                entering={FadeInUp.delay(Math.min(index, 6) * 60).springify()}
                style={[styles.card, active && styles.cardActive, Elevation.sm]}
              >
                {program.imageUrl ? (
                  <Image source={{ uri: program.imageUrl }} style={styles.emojiTile} resizeMode="cover" />
                ) : (
                  <View style={styles.emojiTile}>
                    <Text style={styles.emoji}>{program.emoji}</Text>
                  </View>
                )}
                <View style={{ flex: 1, gap: 4 }}>
                  <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>{program.title}</ThemedText>
                  <ThemedText type="small" style={{ color: Colors.textMuted }}>
                    {program.weeks.length} weeks · {perWeek} days/week
                  </ThemedText>
                  <View style={styles.badges}>
                    {active ? <Badge label="Active" tone="success" /> : null}
                    <Badge label={LEVEL_LABELS[program.level]} tone="neutral" />
                    <Badge label={program.goal} tone="accent" />
                  </View>
                  {progress ? (
                    <View style={{ marginTop: Spacing.xs }}>
                      <ProgressBar value={progress.done / progress.total} accessibilityLabel="Program progress" />
                      <ThemedText type="caption" style={{ color: Colors.textMuted, marginTop: 4 }}>
                        {progress.done} of {progress.total} sessions done
                      </ThemedText>
                    </View>
                  ) : null}
                </View>
                <MaterialCommunityIcons name="chevron-right" size={22} color={Colors.textMuted} />
              </Animated.View>
            </Pressable>
          </Link>
        );
      })}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  card: {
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
  cardActive: {
    borderColor: Colors.accent,
  },
  emojiTile: {
    width: 52,
    height: 52,
    borderRadius: Layout.radius.md,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: {
    fontSize: 26,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
}));
