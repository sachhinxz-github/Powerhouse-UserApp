import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, ScrollView, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInUp, ZoomIn } from 'react-native-reanimated';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing, MaxContentWidth, Layout } from '@/constants/theme';
import { getWorkouts, Workout } from '../services/firestore';

export default function WODScreen() {
  const router = useRouter();
  const [workout, setWorkout] = useState<Workout | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchWOD = async () => {
      try {
        const workouts = await getWorkouts();
        if (workouts.length > 0) {
          // Mock picking a "Workout of the Day" by using the first one or a specific logic
          // For now, we just pick a random one daily (using date as seed) or simply the first one
          const today = new Date().getDay();
          setWorkout(workouts[today % workouts.length]);
        }
      } catch (error) {
        console.error('Failed to fetch WOD:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchWOD();
  }, []);

  return (
    <LinearGradient colors={[Colors.background, '#ffffff', '#E491C922']} style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: Spacing.xl }} showsVerticalScrollIndicator={false}>
        <SafeAreaView style={styles.safeArea}>
          
          {/* Header */}
          <View style={styles.header}>
            <Pressable onPress={() => router.back()} style={styles.backBtn}>
              <MaterialCommunityIcons name="arrow-left" size={28} color={Colors.primary} />
            </Pressable>
            <ThemedText type="heading2" style={{ color: Colors.primary }}>Workout of the Day</ThemedText>
            <View style={{ width: 28 }} />
          </View>

          {loading ? (
            <ActivityIndicator size="large" color={Colors.accent} style={{ marginTop: Spacing.xl }} />
          ) : !workout ? (
            <ThemedText type="body" style={{ color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.xl }}>
              No workouts found for today.
            </ThemedText>
          ) : (
            <>
              {/* Hero Section */}
              <Animated.View entering={ZoomIn.delay(100).springify()} style={styles.heroCard}>
                {workout.image ? (
                  <Image source={{ uri: workout.image }} style={styles.heroImage} />
                ) : (
                  <MaterialCommunityIcons name="fire" size={48} color={Colors.expiringAmber} style={styles.heroIcon} />
                )}
                
                <View style={styles.heroContent}>
                  <ThemedText type="title" style={{ color: Colors.surface, textAlign: 'center' }}>{workout.title}</ThemedText>
                  <ThemedText type="body" style={{ color: Colors.surface, textAlign: 'center', marginTop: Spacing.sm, opacity: 0.9 }}>
                    {workout.type} • {workout.duration} • {workout.intensity}
                  </ThemedText>
                  {workout.description && (
                    <ThemedText type="caption" style={{ color: Colors.surface, textAlign: 'center', marginTop: Spacing.md, opacity: 0.8 }}>
                      {workout.description}
                    </ThemedText>
                  )}
                </View>
              </Animated.View>

              {/* Exercises */}
              <ThemedText type="heading3" style={styles.sectionTitle}>Exercises</ThemedText>
              
              {workout.exercises.map((exercise, index) => (
                <Animated.View 
                  key={index} 
                  entering={FadeInUp.delay(200 + index * 100).springify()}
                  style={styles.exerciseCard}
                >
                  <View style={styles.exerciseIndex}>
                    <ThemedText type="smallBold" style={{ color: Colors.accent }}>{index + 1}</ThemedText>
                  </View>
                  <View style={styles.exerciseDetails}>
                    <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>{exercise}</ThemedText>
                    {/* Hardcoding reps/duration per exercise for now since our model just has an array of strings */}
                    <ThemedText type="small" style={{ color: Colors.textMuted }}>Complete set</ThemedText>
                  </View>
                </Animated.View>
              ))}

              {/* Start Button */}
              <Animated.View entering={FadeInUp.delay(800).springify()}>
                <Pressable style={styles.startButton} onPress={() => alert('Workout Started!')}>
                  <ThemedText type="heading3" style={{ color: Colors.surface }}>Start Workout</ThemedText>
                </Pressable>
              </Animated.View>
            </>
          )}

        </SafeAreaView>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    width: '100%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.xl,
  },
  backBtn: {
    padding: Spacing.xs,
  },
  heroCard: {
    backgroundColor: Colors.primary,
    borderRadius: Layout.radius.lg,
    overflow: 'hidden',
    alignItems: 'center',
    marginBottom: Spacing.xl,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  heroImage: {
    width: '100%',
    height: 180,
    opacity: 0.8,
  },
  heroContent: {
    padding: Spacing.xl,
    width: '100%',
    alignItems: 'center',
  },
  heroIcon: {
    marginTop: Spacing.xl,
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    color: Colors.primary,
    marginBottom: Spacing.md,
  },
  exerciseCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    padding: Spacing.md,
    borderRadius: Layout.radius.md,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  exerciseIndex: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(152,37,152,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  exerciseDetails: {
    flex: 1,
  },
  startButton: {
    backgroundColor: Colors.accent,
    paddingVertical: Spacing.lg,
    borderRadius: Layout.radius.lg,
    alignItems: 'center',
    marginTop: Spacing.xl,
  },
});
