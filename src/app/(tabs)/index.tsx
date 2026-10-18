import React, { useEffect, useMemo, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Pressable, View, Image } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Image as ExpoImage } from 'expo-image';

import { HOME_HERO_BACKDROP } from '@/constants/media';
import { imageSource } from '@/constants/venue';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { IconChip } from '@/components/ui/icon-chip';
import { Skeleton } from '@/components/ui/skeleton';
import { ForYou } from '@/components/for-you';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { findPlanByName, formatInr } from '@/constants/membership';
import { expiryBadge, expiryLine, expiryStatus } from '@/utils/membership-status';
import { visibleAnnouncements } from '../../services/content';
import { useUserStore } from '../../store/userStore';
import {
  CheckIn,
  dayKey,
  isActiveVisit,
  subscribeToRecentCheckIns,
} from '../../services/checkins';
import { useContentStore } from '@/store/contentStore';

const greetingFor = (hour: number) => {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
};

/** First name only - a full name overflows the header on narrow screens. */
const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] || name;

const formatTime = (stamp?: { toDate: () => Date }) => {
  try {
    return stamp?.toDate().toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

type QuickAction = {
  key: string;
  label: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  background: string;
  color: string;
  onPress: () => void;
  hint: string;
};

export default function HomeScreen() {
  const { user } = useUserStore();
  const router = useRouter();
  const plans = useContentStore(s => s.plans);
  const allAnnouncements = useContentStore(s => s.announcements);
  const announcements = useMemo(() => visibleAnnouncements(allAnnouncements).slice(0, 3), [allAnnouncements]);
  const [todayVisit, setTodayVisit] = useState<CheckIn | null>(null);
  const [loading, setLoading] = useState(true);

  const greeting = useMemo(() => greetingFor(new Date().getHours()), []);

  // Today's gym visit drives the status card that replaced class booking.
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeToRecentCheckIns(
      user.id,
      records => {
        const today = dayKey();
        setTodayVisit(records.find(r => r.day === today) ?? null);
        setLoading(false);
      },
      error => {
        console.error('Failed to load today’s visit', error);
        setLoading(false);
      },
    );
    return unsubscribe;
  }, [user]);

  if (!user) return null;

  const actions: QuickAction[] = [
    {
      key: 'workouts',
      label: 'Workouts',
      icon: 'dumbbell',
      background: Colors.accent,
      color: Colors.onBrand,
      onPress: () => router.push('/workouts'),
      hint: 'Browse the workout catalogue',
    },
    {
      key: 'checkin',
      label: isActiveVisit(todayVisit) ? 'Check out' : 'Check in',
      icon: 'qrcode-scan',
      background: '#2A2D6B',
      color: Colors.onBrand,
      onPress: () => router.push('/check-in'),
      hint: 'Record your arrival and departure',
    },
    {
      key: 'membership',
      label: 'Membership',
      icon: 'card-account-details-outline',
      background: Colors.softPink,
      color: '#15173D',
      onPress: () => router.push('/membership'),
      hint: 'View and change your plan',
    },
  ];

  const plan = findPlanByName(user.membershipPlan, plans);
  const planBadge = expiryBadge(expiryStatus(user.membershipExpiry));
  const planLine = expiryLine(user.membershipExpiry);
  const active = isActiveVisit(todayVisit);

  return (
    <Screen withTabInset>
      {/* Header */}
      <Animated.View entering={FadeInDown.delay(60).springify()} style={styles.header}>
        <View style={styles.greetingBlock}>
          <ThemedText type="small" style={{ color: Colors.textMuted }}>{greeting},</ThemedText>
          <ThemedText type="title" style={styles.name} numberOfLines={1}>
            {firstNameOf(user.name)}
          </ThemedText>
        </View>

        <Pressable
          onPress={() => router.push('/profile')}
          accessibilityRole="button"
          accessibilityLabel="Open your profile"
          style={({ pressed }) => [styles.avatar, pressed && styles.pressedSoft]}
        >
          {user.avatar ? (
            <Image source={{ uri: user.avatar }} style={styles.avatarImage} />
          ) : (
            <MaterialCommunityIcons name="account" size={28} color={Colors.onBrand} />
          )}
        </Pressable>
      </Animated.View>

      {/* Membership hero */}
      <Animated.View entering={FadeInUp.delay(120).springify()}>
        <Pressable
          onPress={() => router.push('/membership')}
          accessibilityRole="button"
          accessibilityLabel={`${user.membershipPlan}. View membership plans.`}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <LinearGradient
            colors={['#15173D', '#2A2D6B']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.hero, Elevation.lg]}
          >
            {/* The real gym front, washed into the card so the text stays readable. */}
            <ExpoImage source={imageSource(HOME_HERO_BACKDROP)} style={[StyleSheet.absoluteFill, { opacity: 0.38 }]} contentFit="cover" transition={400} />
            <LinearGradient colors={['rgba(21,23,61,0.2)', 'rgba(21,23,61,0.85)']} style={StyleSheet.absoluteFill} />
            <View style={styles.heroTop}>
              <View style={styles.heroCrown}>
                <MaterialCommunityIcons name="crown" size={18} color={Colors.expiringAmber} />
              </View>
              {planBadge ? <Badge label={planBadge.label} tone={planBadge.tone} /> : null}
            </View>

            <ThemedText type="heading2" style={{ color: Colors.onBrand, marginTop: Spacing.md }}>
              {user.membershipPlan}
            </ThemedText>

            <View style={styles.heroFooter}>
              <ThemedText type="caption" style={{ color: Colors.onBrandSoft, flex: 1 }}>
                {planLine
                  ? planLine
                  : plan
                    ? `${formatInr(plan.priceInr)} · ${plan.months} month${plan.months === 1 ? '' : 's'}`
                    : 'Tap to choose a plan'}
              </ThemedText>
              <MaterialCommunityIcons name="chevron-right" size={20} color={Colors.onBrandSoft} />
            </View>
          </LinearGradient>
        </Pressable>
      </Animated.View>

      {/* Quick actions */}
      <Animated.View entering={FadeInUp.delay(180).springify()}>
        <ThemedText type="subtitle" style={styles.sectionTitle}>Quick actions</ThemedText>
        <View style={styles.actionsGrid}>
          {actions.map(action => (
            <Pressable
              key={action.key}
              onPress={action.onPress}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              accessibilityHint={action.hint}
              style={({ pressed }) => [styles.actionButton, Elevation.sm, pressed && styles.pressed]}
            >
              <IconChip
                name={action.icon}
                background={action.background}
                color={action.color}
                size={46}
              />
              <ThemedText type="smallBold" style={{ color: Colors.primary }} numberOfLines={1}>
                {action.label}
              </ThemedText>
            </Pressable>
          ))}
        </View>
      </Animated.View>

      {/* Workout of the day */}
      <Animated.View entering={FadeInUp.delay(210).springify()}>
        <Pressable
          onPress={() => router.push('/wod')}
          accessibilityRole="button"
          accessibilityLabel="Workout of the day"
          accessibilityHint="Opens today's featured workout"
          style={({ pressed }) => [pressed && styles.pressed, { marginBottom: Spacing.xl }]}
        >
          <LinearGradient
            colors={[Colors.accent, '#B93BB9']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.wodCard, Elevation.md]}
          >
            <View style={styles.wodIcon}>
              <MaterialCommunityIcons name="fire" size={22} color={Colors.expiringAmber} />
            </View>
            <View style={styles.planBody}>
              <ThemedText type="label" style={{ color: Colors.onBrandSoft }}>
                Featured today
              </ThemedText>
              <ThemedText type="heading3" style={{ color: Colors.onBrand }}>
                Workout of the day
              </ThemedText>
            </View>
            <MaterialCommunityIcons name="arrow-right" size={22} color={Colors.onBrand} />
          </LinearGradient>
        </Pressable>
      </Animated.View>

      {/* Program progress and recommendations */}
      <ForYou />

      {/* Today's visit */}
      <Animated.View entering={FadeInUp.delay(240).springify()}>
        <ThemedText type="subtitle" style={styles.sectionTitle}>Today&apos;s visit</ThemedText>

        {loading ? (
          <Card>
            <View style={styles.planRow}>
              <Skeleton width={44} height={44} radius={Layout.radius.md} />
              <View style={styles.planBody}>
                <Skeleton width="55%" height={15} />
                <Skeleton width="40%" height={12} style={{ marginTop: Spacing.sm }} />
              </View>
            </View>
          </Card>
        ) : (
          <Pressable
            onPress={() => router.push('/check-in')}
            accessibilityRole="button"
            accessibilityLabel={
              active
                ? 'You are checked in. Open check-in to check out.'
                : 'Open check-in'
            }
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Card
              style={
                active
                  ? { borderColor: 'rgba(34,197,94,0.45)', backgroundColor: Colors.activeBg }
                  : undefined
              }
            >
              <View style={styles.planRow}>
                <IconChip
                  name={active ? 'run' : todayVisit ? 'check-circle-outline' : 'qrcode-scan'}
                  background={active ? 'rgba(34,197,94,0.15)' : Colors.accentSoft}
                  color={active ? Colors.activeText : Colors.accent}
                  size={44}
                />
                <View style={styles.planBody}>
                  <ThemedText
                    type="defaultSemiBold"
                    style={{ color: active ? Colors.activeText : Colors.primary }}
                  >
                    {active
                      ? 'You are in the gym'
                      : todayVisit
                        ? 'Visit complete'
                        : 'Not checked in yet'}
                  </ThemedText>
                  <ThemedText
                    type="small"
                    style={{ color: active ? Colors.activeText : Colors.textMuted }}
                  >
                    {active
                      ? `Since ${formatTime(todayVisit?.timestamp)} · tap to check out`
                      : todayVisit
                        ? `${todayVisit.durationMinutes ?? 0} min · ${formatTime(todayVisit.timestamp)} to ${formatTime(todayVisit.checkOutAt)}`
                        : 'Scan the gym code when you arrive'}
                  </ThemedText>
                </View>
                <MaterialCommunityIcons
                  name="chevron-right"
                  size={22}
                  color={active ? Colors.activeText : Colors.textMuted}
                />
              </View>
            </Card>
          </Pressable>
        )}
      </Animated.View>

      {/* Announcements, published from the admin app */}
      {announcements.length > 0 ? (
        <Animated.View entering={FadeInUp.delay(300).springify()} style={{ marginTop: Spacing.xl }}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>Studio announcements</ThemedText>
          {announcements.map(item => (
            <Card
              key={item.id}
              elevation="flat"
              style={{
                backgroundColor: Colors.activeBg,
                borderColor: 'rgba(34,197,94,0.35)',
                marginBottom: Spacing.sm,
                overflow: 'hidden',
                padding: 0,
              }}
            >
              {item.imageUrl ? (
                <Image source={{ uri: item.imageUrl }} style={styles.announcementImage} resizeMode="cover" />
              ) : null}
              <View style={[styles.planRow, { padding: Spacing.lg }]}>
                <IconChip
                  name={item.pinned ? 'pin' : 'bullhorn-variant-outline'}
                  background="rgba(34,197,94,0.15)"
                  color={Colors.activeText}
                  size={44}
                />
                <View style={styles.planBody}>
                  <ThemedText type="defaultSemiBold" style={{ color: Colors.activeText }}>
                    {item.title}
                  </ThemedText>
                  <ThemedText type="small" style={{ color: Colors.activeText }}>
                    {item.body}
                  </ThemedText>
                </View>
              </View>
            </Card>
          ))}
        </Animated.View>
      ) : null}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  announcementImage: {
    width: '100%',
    height: 140,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  greetingBlock: {
    flex: 1,
    marginRight: Spacing.md,
  },
  name: {
    color: Colors.primary,
    marginTop: 2,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: Layout.radius.full,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: Colors.surface,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  hero: {
    overflow: 'hidden',
    borderRadius: Layout.radius.xl,
    padding: Spacing.xl,
    marginBottom: Spacing.xl,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroCrown: {
    width: 34,
    height: 34,
    borderRadius: Layout.radius.full,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  sectionTitle: {
    color: Colors.primary,
    marginBottom: Spacing.md,
  },
  actionsGrid: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginBottom: Spacing.xl,
  },
  actionButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.xs,
    backgroundColor: Colors.surface,
    borderRadius: Layout.radius.lg,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  wodCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderRadius: Layout.radius.lg,
    padding: Spacing.lg,
  },
  wodIcon: {
    width: 42,
    height: 42,
    borderRadius: Layout.radius.full,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  planBody: {
    flex: 1,
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.99 }],
  },
  pressedSoft: {
    opacity: 0.75,
  },
}));
