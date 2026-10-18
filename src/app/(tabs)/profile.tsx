import { MaterialCommunityIcons } from '@expo/vector-icons';
import { View, StyleSheet, Pressable, Image, ActivityIndicator, Alert } from 'react-native';
import { Link } from 'expo-router';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import * as ImagePicker from 'expo-image-picker';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { IconChip } from '@/components/ui/icon-chip';
import { Button } from '@/components/ui/button';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { validateAvatarSize } from '@/utils/avatar';
import { expiryLine } from '@/utils/membership-status';
import { PROFILE_BACKDROP } from '@/constants/media';
import { imageSource } from '@/constants/venue';
import { useUserStore } from '../../store/userStore';
import { calculateStreak, subscribeToRecentCheckIns } from '../../services/checkins';
import { subscribeToWorkoutLogs, summarizeLogs } from '../../services/workout-logs';

type MenuLink = {
  href: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  description: string;
};

const MENU: MenuLink[] = [
  {
    href: '/membership',
    icon: 'card-account-details-outline',
    label: 'Membership',
    description: 'Your plan, pricing, and upgrades',
  },
  {
    href: '/check-in',
    icon: 'qrcode-scan',
    label: 'Check-in history',
    description: 'Your recent visits and streak',
  },
  {
    href: '/history',
    icon: 'history',
    label: 'Workout history',
    description: 'Every session you have logged',
  },
  {
    href: '/stats',
    icon: 'chart-bar',
    label: 'Stats & records',
    description: 'Streaks, weekly minutes, and personal bests',
  },
  {
    href: '/exercises',
    icon: 'book-open-variant',
    label: 'Exercise library',
    description: 'How to do every move, step by step',
  },
  {
    href: '/profile/personal-info',
    icon: 'account-edit-outline',
    label: 'Personal information',
    description: 'Name, contact details, and fitness profile',
  },
  {
    href: '/profile/payment',
    icon: 'credit-card-outline',
    label: 'Plan & payments',
    description: 'Your plan, renewal and how to pay',
  },
  {
    href: '/profile/notifications',
    icon: 'bell-outline',
    label: 'Notifications',
    description: 'Choose what we tell you about',
  },
  {
    href: '/profile/settings',
    icon: 'cog-outline',
    label: 'Settings',
    description: 'Language, theme, and support',
  },
];

export default function ProfileScreen() {
  const { user, logout, updateUser } = useUserStore();
  const [loadingAvatar, setLoadingAvatar] = useState(false);
  const [stats, setStats] = useState<{ sessions: number; minutes: number; streak: number } | null>(null);

  /*
   * Live rather than fetched once on mount: the profile tab stays mounted, so
   * a one-shot read left the totals stale - finishing a workout did not change
   * the numbers until the app was restarted.
   */
  useEffect(() => {
    if (!user) return;

    const unsubLogs = subscribeToWorkoutLogs(
      user.id,
      logs => {
        const summary = summarizeLogs(logs);
        setStats(prev => ({
          streak: prev?.streak ?? 0,
          sessions: summary.sessions,
          minutes: summary.totalMinutes,
        }));
      },
      error => console.error('Could not load workout stats:', error),
    );

    const unsubCheckIns = subscribeToRecentCheckIns(
      user.id,
      checkIns =>
        setStats(prev => ({
          sessions: prev?.sessions ?? 0,
          minutes: prev?.minutes ?? 0,
          streak: calculateStreak(checkIns),
        })),
      error => console.error('Could not load check-in stats:', error),
    );

    return () => {
      unsubLogs();
      unsubCheckIns();
    };
  }, [user]);

  const handlePickAvatar = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.2, // Low quality to ensure base64 string is small enough for Firestore
      base64: true,
    });

    if (!result.canceled && result.assets[0].base64) {
      const sizeError = validateAvatarSize(result.assets[0].base64);
      if (sizeError) {
        Alert.alert('Image too large', sizeError);
        return;
      }

      setLoadingAvatar(true);
      try {
        // Since Firebase Storage is disabled/requires billing, we store it as base64
        const base64Uri = `data:image/jpeg;base64,${result.assets[0].base64}`;
        await updateUser({ avatar: base64Uri });
      } catch (error: any) {
        Alert.alert('Error', error.message || 'Failed to update avatar');
      } finally {
        setLoadingAvatar(false);
      }
    }
  };

  const confirmLogout = () => {
    Alert.alert('Log out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => void logout() },
    ]);
  };

  if (!user) return null;

  const membershipLine = expiryLine(user.membershipExpiry);

  return (
    <Screen withTabInset>
      {/* Identity */}
      <Animated.View entering={FadeInDown.delay(60).springify()} style={styles.header}>
        {/* Soft photographic band behind the avatar, faded into the page. */}
        <View style={styles.headerBackdrop} pointerEvents="none">
          <ExpoImage
            source={imageSource(PROFILE_BACKDROP)}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={500}
            cachePolicy="memory-disk"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          <LinearGradient
            colors={['rgba(241,233,233,0.55)', 'rgba(241,233,233,1)']}
            style={StyleSheet.absoluteFill}
          />
        </View>

        <Pressable
          onPress={handlePickAvatar}
          disabled={loadingAvatar}
          accessibilityRole="button"
          accessibilityLabel="Change your profile photo"
          accessibilityState={{ busy: loadingAvatar }}
          style={({ pressed }) => [styles.avatarWrap, Elevation.lg, pressed && styles.pressed]}
        >
          {loadingAvatar ? (
            <ActivityIndicator size="large" color={Colors.onBrand} />
          ) : user.avatar ? (
            <Image source={{ uri: user.avatar }} style={styles.avatarImage} />
          ) : (
            <MaterialCommunityIcons name="account" size={44} color={Colors.onBrand} />
          )}

          {!loadingAvatar ? (
            <View style={styles.editBadge}>
              <MaterialCommunityIcons name="camera" size={13} color={Colors.onBrand} />
            </View>
          ) : null}
        </Pressable>

        <ThemedText type="heading1" style={styles.name}>{user.name}</ThemedText>
        <ThemedText type="body" style={{ color: Colors.textMuted }}>{user.email}</ThemedText>

        <View style={{ marginTop: Spacing.md }}>
          <Badge label={user.membershipPlan} tone="accent" />
        </View>
      </Animated.View>

      {/* Stats */}
      <Animated.View entering={FadeInUp.delay(120).springify()}>
        <Card style={styles.statsCard}>
          <View style={styles.statBox}>
            <ThemedText type="heading1" style={styles.statValue}>
              {stats ? stats.sessions : '--'}
            </ThemedText>
            <ThemedText type="label" style={styles.statLabel}>Workouts</ThemedText>
          </View>

          <View style={styles.statDivider} />

          <View style={styles.statBox}>
            <ThemedText type="heading1" style={styles.statValue}>
              {stats ? stats.minutes : '--'}
            </ThemedText>
            <ThemedText type="label" style={styles.statLabel}>Minutes</ThemedText>
          </View>

          <View style={styles.statDivider} />

          <View style={styles.statBox}>
            <ThemedText type="heading1" style={styles.statValue}>
              {stats ? stats.streak : '--'}
            </ThemedText>
            <ThemedText type="label" style={styles.statLabel}>Streak</ThemedText>
          </View>
        </Card>
      </Animated.View>

      {membershipLine ? (
        <ThemedText type="caption" style={styles.renewal}>
          Membership: {membershipLine}
        </ThemedText>
      ) : null}

      {/* Account menu */}
      <Animated.View entering={FadeInUp.delay(180).springify()}>
        <ThemedText type="subtitle" style={styles.sectionTitle}>Account</ThemedText>

        <View style={[styles.menuGroup, Elevation.sm]}>
          {MENU.map((item, index) => (
            <View key={item.href}>
              {index > 0 ? <View style={styles.menuDivider} /> : null}
              <Link href={item.href as any} asChild>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={item.label}
                  accessibilityHint={item.description}
                >
                  {({ pressed }) => (
                    <View style={[styles.menuItem, pressed && styles.menuItemPressed]}>
                      <IconChip name={item.icon} />
                      <View style={styles.menuText}>
                        <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
                          {item.label}
                        </ThemedText>
                        <ThemedText
                          type="caption"
                          style={{ color: Colors.textMuted }}
                          numberOfLines={1}
                        >
                          {item.description}
                        </ThemedText>
                      </View>
                      <MaterialCommunityIcons
                        name="chevron-right"
                        size={22}
                        color={Colors.textMuted}
                      />
                    </View>
                  )}
                </Pressable>
              </Link>
            </View>
          ))}
        </View>
      </Animated.View>

      <Animated.View entering={FadeInUp.delay(240).springify()}>
        <Button
          label="Log out"
          icon="logout"
          variant="danger"
          onPress={confirmLogout}
          accessibilityHint="Signs you out of the app"
        />
      </Animated.View>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  header: {
    alignItems: 'center',
    marginBottom: Spacing.xl,
    paddingTop: Spacing.lg,
  },
  headerBackdrop: {
    position: 'absolute',
    top: -Spacing.xl,
    left: -Spacing.lg,
    right: -Spacing.lg,
    height: 150,
    overflow: 'hidden',
  },
  avatarWrap: {
    width: 100,
    height: 100,
    borderRadius: Layout.radius.full,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: Colors.surface,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  editBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: Colors.accent,
    width: 26,
    height: 26,
    borderRadius: Layout.radius.full,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: Colors.surface,
  },
  name: {
    color: Colors.primary,
    marginTop: Spacing.md,
    textAlign: 'center',
  },
  statsCard: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statValue: {
    color: Colors.primary,
  },
  statLabel: {
    color: Colors.textMuted,
  },
  statDivider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: Colors.border,
    marginHorizontal: Spacing.sm,
  },
  renewal: {
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: Spacing.sm,
  },
  sectionTitle: {
    color: Colors.primary,
    marginTop: Spacing.xl,
    marginBottom: Spacing.md,
  },
  menuGroup: {
    backgroundColor: Colors.surface,
    borderRadius: Layout.radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    marginBottom: Spacing.xl,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
  },
  menuItemPressed: {
    backgroundColor: Colors.background,
  },
  menuText: {
    flex: 1,
    gap: 1,
  },
  menuDivider: {
    height: 1,
    backgroundColor: Colors.border,
    marginLeft: 40 + Spacing.lg + Spacing.md,
  },
  pressed: {
    opacity: 0.85,
  },
}));
