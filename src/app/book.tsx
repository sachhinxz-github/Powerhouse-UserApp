import React, { useEffect, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, ScrollView, Pressable, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Animated, { FadeInUp, Layout } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing, MaxContentWidth, Layout as ThemeLayout } from '@/constants/theme';
import { getClasses, bookClass, GymClass, getUserBookings } from '../services/firestore';
import { useUserStore } from '../store/userStore';

export default function BookScreen() {
  const router = useRouter();
  const { user } = useUserStore();
  const [classes, setClasses] = useState<GymClass[]>([]);
  const [bookedClassIds, setBookedClassIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [bookingClassId, setBookingClassId] = useState<string | null>(null);

  useEffect(() => {
    const fetchClassesAndBookings = async () => {
      try {
        const [classesData, bookingsData] = await Promise.all([
          getClasses(),
          user ? getUserBookings(user.id) : Promise.resolve([])
        ]);
        setClasses(classesData);
        setBookedClassIds(new Set(bookingsData.map(b => b.classId)));
      } catch (error) {
        console.error('Error fetching classes and bookings:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchClassesAndBookings();
  }, [user]);

  const handleBook = async (classItem: GymClass) => {
    if (!user) return;
    setBookingClassId(classItem.id || null);
    try {
      await bookClass(user.id, classItem.id!);
      alert(`Successfully booked ${classItem.title}!`);
      setBookedClassIds(prev => new Set(prev).add(classItem.id!));
    } catch (error: any) {
      alert(error.message);
    } finally {
      setBookingClassId(null);
    }
  };

  const getIconForType = (type: string) => {
    switch (type) {
      case 'Yoga': return 'yoga';
      case 'Cardio': return 'run';
      case 'Strength': return 'weight-lifter';
      case 'CrossFit': return 'human-handsdown';
      default: return 'dumbbell';
    }
  };

  return (
    <LinearGradient colors={[Colors.background, '#ffffff', '#E491C922']} style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: Spacing.xl }}>
        <SafeAreaView style={styles.safeArea}>
          
          {/* Header */}
          <View style={styles.header}>
            <Pressable onPress={() => router.back()} style={styles.backBtn}>
              <MaterialCommunityIcons name="arrow-left" size={28} color={Colors.primary} />
            </Pressable>
            <ThemedText type="heading2" style={{ color: Colors.primary }}>Book a Class</ThemedText>
            <View style={{ width: 28 }} />
          </View>

          <ThemedText type="heading3" style={styles.dateHeader}>Today's Schedule</ThemedText>

          {loading ? (
            <ActivityIndicator size="large" color={Colors.accent} style={{ marginTop: Spacing.xl }} />
          ) : (
            classes.map((item, index) => (
              <Animated.View 
                key={item.id} 
                entering={FadeInUp.delay(index * 100).springify()}
                layout={Layout.springify()}
                style={styles.classCard}
              >
                <View style={styles.classIcon}>
                  <MaterialCommunityIcons name={getIconForType(item.type) as any} size={28} color={Colors.surface} />
                </View>
                <View style={styles.classDetails}>
                  <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>{item.title}</ThemedText>
                  <ThemedText type="small" style={{ color: Colors.textMuted }}>{item.time} • Instructor: {item.instructor}</ThemedText>
                  <ThemedText type="caption" style={{ color: Colors.expiringAmber, marginTop: Spacing.xs }}>
                    {item.totalSpots - item.spots} spots left
                  </ThemedText>
                </View>
                <Pressable 
                  style={[
                    styles.bookBtn, 
                    (item.totalSpots - item.spots <= 0 || bookingClassId === item.id || bookedClassIds.has(item.id!)) && styles.bookBtnDisabled
                  ]} 
                  onPress={() => handleBook(item)}
                  disabled={item.totalSpots - item.spots <= 0 || bookingClassId === item.id || bookedClassIds.has(item.id!)}
                >
                  {bookingClassId === item.id ? (
                    <ActivityIndicator size="small" color={Colors.surface} />
                  ) : (
                    <ThemedText type="smallBold" style={{ color: Colors.surface }}>
                      {bookedClassIds.has(item.id!) ? 'Booked' : item.totalSpots - item.spots <= 0 ? 'Full' : 'Book'}
                    </ThemedText>
                  )}
                </Pressable>
              </Animated.View>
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
  dateHeader: {
    color: Colors.textMuted,
    marginBottom: Spacing.md,
  },
  classCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    padding: Spacing.lg,
    borderRadius: ThemeLayout.radius.lg,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  classIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  classDetails: {
    flex: 1,
  },
  bookBtn: {
    backgroundColor: Colors.accent,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: ThemeLayout.radius.full,
    minWidth: 80,
    alignItems: 'center',
  },
  bookBtnDisabled: {
    backgroundColor: Colors.textMuted,
  },
});
