import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, ScrollView, Pressable, ActivityIndicator, Image, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing, MaxContentWidth, Layout } from '@/constants/theme';
import { getWorkoutById, Workout } from '../../services/firestore';

const getIconForType = (type: string) => {
  if (type.toLowerCase().includes('cardio') || type.toLowerCase().includes('hiit') || type.toLowerCase().includes('intensity')) return '🏃‍♂️';
  if (type.toLowerCase().includes('strength') || type.toLowerCase().includes('pump')) return '🏋️‍♂️';
  if (type.toLowerCase().includes('yoga') || type.toLowerCase().includes('core') || type.toLowerCase().includes('flexibility')) return '🧘‍♀️';
  return '🦾';
};

export default function WorkoutDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  
  const [workout, setWorkout] = useState<Workout | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchWorkout = async () => {
      if (id) {
        try {
          const data = await getWorkoutById(id);
          setWorkout(data);
        } catch (error) {
          console.error("Failed to load workout:", error);
        } finally {
          setLoading(false);
        }
      }
    };
    fetchWorkout();
  }, [id]);

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (!workout) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ThemedText type="body" style={{ color: Colors.textMuted }}>Workout not found.</ThemedText>
        <Pressable style={styles.startButton} onPress={() => router.back()}>
           <ThemedText type="heading3" style={{ color: Colors.surface, paddingHorizontal: Spacing.xl }}>Go Back</ThemedText>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: Spacing.xl }}>
      <SafeAreaView style={styles.safeArea}>
        
        {/* Header */}
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <MaterialCommunityIcons name="arrow-left" size={28} color={Colors.primary} />
          </Pressable>
          <ThemedText type="heading2" style={{ color: Colors.primary }}>{workout.title}</ThemedText>
          <View style={{ width: 28 }} />
        </View>

        {/* Image Header */}
        {workout.image && (
          <Image source={{ uri: workout.image }} style={styles.heroImage} />
        )}

        {/* Info */}
        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Text style={{ fontSize: 24 }}>⏱️</Text>
            <ThemedText type="defaultSemiBold" style={{ color: Colors.primary, marginLeft: Spacing.sm }}>
              {workout.duration}
            </ThemedText>
          </View>
          <View style={styles.infoRow}>
            <Text style={{ fontSize: 24 }}>{getIconForType(workout.type)}</Text>
            <ThemedText type="defaultSemiBold" style={{ color: Colors.primary, marginLeft: Spacing.sm }}>
              {workout.type}
            </ThemedText>
          </View>
          <View style={styles.infoRow}>
            <Text style={{ fontSize: 24 }}>🔥</Text>
            <ThemedText type="defaultSemiBold" style={{ color: Colors.primary, marginLeft: Spacing.sm }}>
              {workout.calories}
            </ThemedText>
          </View>
        </View>

        {/* Description */}
        {workout.description && (
          <ThemedText type="body" style={{ color: Colors.textMuted, marginBottom: Spacing.xl }}>
            {workout.description}
          </ThemedText>
        )}

        {/* Exercises */}
        <ThemedText type="heading3" style={styles.sectionTitle}>Workout Plan</ThemedText>
        
        {workout.exercises && workout.exercises.map((exercise: string, index: number) => (
          <View key={index} style={styles.exerciseCard}>
            <View style={styles.exerciseIndex}>
              <ThemedText type="smallBold" style={{ color: Colors.surface }}>{index + 1}</ThemedText>
            </View>
            <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>{exercise}</ThemedText>
          </View>
        ))}

        {/* Start Button */}
        <Pressable style={styles.startButton} onPress={() => alert('Workout Started!')}>
          <ThemedText type="heading3" style={{ color: Colors.surface }}>Start Workout</ThemedText>
        </Pressable>

      </SafeAreaView>
    </ScrollView>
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
  heroImage: {
    width: '100%',
    height: 200,
    borderRadius: Layout.radius.lg,
    marginBottom: Spacing.xl,
  },
  infoCard: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: Colors.surface,
    padding: Spacing.lg,
    borderRadius: Layout.radius.lg,
    marginBottom: Spacing.xl,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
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
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  startButton: {
    backgroundColor: Colors.accent,
    paddingVertical: Spacing.lg,
    borderRadius: Layout.radius.lg,
    alignItems: 'center',
    marginTop: Spacing.xl,
  },
});
