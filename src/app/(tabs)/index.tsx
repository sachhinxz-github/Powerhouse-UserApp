import React, { useEffect, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Pressable, View, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, useRouter } from 'expo-router';
import Animated, { FadeInDown, FadeInRight, ZoomIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';

import { ThemedText } from '@/components/themed-text';
import { BottomTabInset, MaxContentWidth, Spacing, Colors } from '@/constants/theme';
import { useUserStore } from '../store/userStore';
import { getClasses, GymClass } from '../services/firestore';

export default function HomeScreen() {
  const { user } = useUserStore();
  const router = useRouter();
  const [upcomingClass, setUpcomingClass] = useState<GymClass | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const classes = await getClasses();
        if (classes.length > 0) {
          setUpcomingClass(classes[0]); // Pick the first one for "Today's Plan"
        }
      } catch (error) {
        console.error('Failed to fetch dashboard data', error);
      } finally {
        setLoading(false);
      }
    };
    fetchDashboardData();
  }, []);

  if (!user) return null;

  return (
    <LinearGradient colors={[Colors.background, '#ffffff', '#E491C922']} style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: BottomTabInset + Spacing.xl }} showsVerticalScrollIndicator={false}>
        <SafeAreaView style={styles.safeArea}>
          
          {/* Header Section */}
          <Animated.View entering={FadeInDown.delay(100).springify()} style={styles.header}>
            <View>
              <ThemedText type="small" style={{ color: Colors.textMuted }}>
                Welcome back,
              </ThemedText>
              <ThemedText type="title" style={{ color: Colors.primary }}>{user.name}</ThemedText>
            </View>
            <View style={styles.avatarContainer}>
              <MaterialCommunityIcons name="account" size={32} color={Colors.surface} />
            </View>
          </Animated.View>

          {/* Membership Status */}
          <Animated.View entering={ZoomIn.delay(200).springify()} style={styles.card}>
            <View style={styles.cardHeader}>
              <MaterialCommunityIcons name="crown" size={24} color={Colors.expiringAmber} />
              <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>{user.membershipPlan}</ThemedText>
            </View>
            <ThemedText type="small" style={{ color: Colors.textMuted, marginTop: Spacing.sm }}>
              Valid until {user.membershipExpiry}
            </ThemedText>
          </Animated.View>

          {/* Quick Actions */}
          <Animated.View entering={FadeInRight.delay(300).springify()}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              Quick Actions
            </ThemedText>
            <View style={styles.actionsGrid}>
              
              <Link href="/workouts" asChild>
                <Pressable style={styles.actionButton}>
                  <View style={[styles.actionIconBg, { backgroundColor: Colors.accent }]}>
                    <MaterialCommunityIcons name="dumbbell" size={24} color={Colors.surface} />
                  </View>
                  <ThemedText type="smallBold" style={{ color: Colors.primary }}>Workouts</ThemedText>
                </Pressable>
              </Link>

              <Pressable style={styles.actionButton} onPress={() => alert('Check-in successful! Welcome to the gym.')}>
                <View style={[styles.actionIconBg, { backgroundColor: Colors.primary }]}>
                  <MaterialCommunityIcons name="qrcode-scan" size={24} color={Colors.surface} />
                </View>
                <ThemedText type="smallBold" style={{ color: Colors.primary }}>Check-in</ThemedText>
              </Pressable>

              <Link href="/book" asChild>
                <Pressable style={styles.actionButton}>
                  <View style={[styles.actionIconBg, { backgroundColor: Colors.softPink }]}>
                    <MaterialCommunityIcons name="calendar-check" size={24} color={Colors.primary} />
                  </View>
                  <ThemedText type="smallBold" style={{ color: Colors.primary }}>Book</ThemedText>
                </Pressable>
              </Link>

            </View>
          </Animated.View>

          {/* Recent Activity */}
          <Animated.View entering={FadeInDown.delay(400).springify()}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              Today's Plan
            </ThemedText>
            {loading ? (
              <ActivityIndicator size="small" color={Colors.accent} />
            ) : upcomingClass ? (
              <Pressable style={styles.card} onPress={() => router.push('/book')}>
                <View style={styles.activityRow}>
                  <View style={styles.activityIcon}>
                    <MaterialCommunityIcons name="run" size={24} color={Colors.accent} />
                  </View>
                  <View style={styles.activityDetails}>
                    <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>{upcomingClass.title}</ThemedText>
                    <ThemedText type="small" style={{ color: Colors.textMuted }}>{upcomingClass.time} • Instructor: {upcomingClass.instructor}</ThemedText>
                  </View>
                </View>
              </Pressable>
            ) : (
              <ThemedText type="small" style={{ color: Colors.textMuted }}>No upcoming classes today.</ThemedText>
            )}
          </Animated.View>

          {/* Studio Announcements */}
          <Animated.View entering={FadeInDown.delay(500).springify()}>
            <ThemedText type="subtitle" style={[styles.sectionTitle, { marginTop: Spacing.lg }]}>
              Studio Announcements
            </ThemedText>
            <View style={[styles.card, { backgroundColor: Colors.activeBg, borderColor: Colors.activeGreen }]}>
              <View style={styles.activityRow}>
                <MaterialCommunityIcons name="bullhorn" size={24} color={Colors.activeText} />
                <View style={styles.activityDetails}>
                  <ThemedText type="defaultSemiBold" style={{ color: Colors.activeText }}>New Yoga Classes</ThemedText>
                  <ThemedText type="small" style={{ color: Colors.activeText }}>Join us this weekend for sunrise yoga!</ThemedText>
                </View>
              </View>
            </View>
          </Animated.View>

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
    paddingTop: Spacing.xl,
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    width: '100%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  avatarContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  card: {
    padding: Spacing.lg,
    borderRadius: 16,
    marginBottom: Spacing.xl,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  sectionTitle: {
    marginBottom: Spacing.md,
    color: Colors.primary,
  },
  actionsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.xl,
  },
  actionButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: 16,
    marginHorizontal: Spacing.sm,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  actionIconBg: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  activityIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(152,37,152,0.1)', // accent with opacity
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityDetails: {
    flex: 1,
  },
});
