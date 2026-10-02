import { useEffect, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { View, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInUp, Layout as ReanimatedLayout } from 'react-native-reanimated';

import { Link } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing, MaxContentWidth, BottomTabInset, Layout } from '@/constants/theme';
import { getWorkouts, Workout, seedDatabase } from '../services/firestore';

const getIconForType = (type: string) => {
  if (type.toLowerCase().includes('cardio') || type.toLowerCase().includes('hiit') || type.toLowerCase().includes('intensity')) return '🏃‍♂️';
  if (type.toLowerCase().includes('strength') || type.toLowerCase().includes('pump')) return '🏋️‍♂️';
  if (type.toLowerCase().includes('yoga') || type.toLowerCase().includes('core') || type.toLowerCase().includes('flexibility')) return '🧘‍♀️';
  return '🦾';
};

export default function WorkoutsScreen() {
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = async () => {
    try {
      let data = await getWorkouts();
      // Auto-seed if database is completely empty
      if (data.length === 0) {
        console.log('No workouts found. Seeding database...');
        await seedDatabase();
        data = await getWorkouts(); // fetch again
      }
      setWorkouts(data);
    } catch (error) {
      console.error('Error fetching workouts:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  return (
    <LinearGradient colors={[Colors.background, '#ffffff', '#E491C922']} style={styles.container}>
      <ScrollView 
        contentContainerStyle={{ paddingBottom: BottomTabInset + Spacing.xl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        <SafeAreaView style={styles.safeArea}>
          <ThemedText type="title" style={styles.pageTitle}>Workouts</ThemedText>

          {loading ? (
            <ActivityIndicator size="large" color={Colors.accent} style={{ marginTop: Spacing.xl }} />
          ) : (
            workouts.map((workout, index) => (
              <Link key={workout.id} href={`/workout/${workout.id}` as any} asChild>
                <Pressable>
                  <Animated.View 
                    entering={FadeInUp.delay(index * 100).springify()}
                    layout={ReanimatedLayout.springify()}
                    style={styles.card}
                  >
                    <View style={styles.iconContainer}>
                      <Text style={{ fontSize: 24 }}>{getIconForType(workout.type)}</Text>
                    </View>
                    <View style={styles.detailsContainer}>
                      <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>{workout.title}</ThemedText>
                      <View style={styles.metaRow}>
                        <ThemedText type="small" style={{ color: Colors.textMuted }}>{workout.duration}</ThemedText>
                        <View style={styles.dot} />
                        <ThemedText type="small" style={{ color: Colors.textMuted }}>{workout.intensity}</ThemedText>
                      </View>
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={24} color={Colors.textMuted} />
                  </Animated.View>
                </Pressable>
              </Link>
            ))
          )}
        </SafeAreaView>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xl,
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    width: '100%',
  },
  pageTitle: {
    color: Colors.primary,
    marginBottom: Spacing.xl,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    padding: Spacing.lg,
    borderRadius: Layout.radius.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  detailsContainer: {
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.textMuted,
    marginHorizontal: Spacing.sm,
  }
});


