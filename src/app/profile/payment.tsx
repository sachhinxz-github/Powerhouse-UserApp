import { useEffect, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Badge } from '@/components/ui/badge';
import { IconChip } from '@/components/ui/icon-chip';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { findPlanByName, formatInr } from '@/constants/membership';
import { expiryBadge, expiryLine, expiryStatus } from '@/utils/membership-status';
import { MembershipRequest, subscribeToMembershipRequest } from '../../services/membership';
import { useUserStore } from '../../store/userStore';
import { useContentStore } from '@/store/contentStore';

/**
 * Plan and payments. Payment is taken at the studio when staff approve a plan
 * request in the admin app, so there are no cards or online charges here:
 * the screen shows the member's real plan, any open request, and how to pay.
 */
const HOW_IT_WORKS: { icon: keyof typeof MaterialCommunityIcons.glyphMap; title: string; body: string }[] = [
  {
    icon: 'gesture-tap',
    title: 'Choose a plan in the app',
    body: 'Pick a membership or personal training plan. This sends a request to the team.',
  },
  {
    icon: 'cash-register',
    title: 'Pay at the front desk',
    body: 'Cash, UPI or card at the studio. The team confirms your plan once it is paid.',
  },
  {
    icon: 'check-decagram',
    title: 'Your plan goes live',
    body: 'Your plan and end date update here straight away.',
  },
];

export default function PaymentScreen() {
  const { user } = useUserStore();
  const router = useRouter();
  const plans = useContentStore(s => s.plans);
  const [request, setRequest] = useState<MembershipRequest | null>(null);

  useEffect(() => {
    if (!user) return;
    return subscribeToMembershipRequest(
      user.id,
      setRequest,
      error => console.error('Could not load membership request:', error),
    );
  }, [user]);

  if (!user) return null;

  const plan = findPlanByName(user.membershipPlan, plans);
  const status = plan ? expiryStatus(user.membershipExpiry) : 'none';
  const badge = expiryBadge(status);
  const line = plan ? expiryLine(user.membershipExpiry) : null;
  const pending = request?.status === 'pending' ? request : null;

  return (
    <Screen>
      <ScreenHeader title="Plan & payments" />

      {/* Current plan */}
      <Animated.View entering={FadeInDown.delay(60).springify()}>
        <LinearGradient
          colors={['#15173D', '#2A2D6B']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.planCard, Elevation.lg]}
        >
          <View style={styles.planHeader}>
            <ThemedText type="label" style={{ color: Colors.onBrandSoft }}>Your plan</ThemedText>
            {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
          </View>

          <ThemedText type="heading1" style={{ color: Colors.onBrand, marginTop: Spacing.sm }}>
            {plan ? user.membershipPlan : 'No active plan'}
          </ThemedText>
          <ThemedText type="small" style={{ color: Colors.onBrandSoft, marginTop: Spacing.xs }}>
            {plan
              ? `${formatInr(plan.priceInr)} for ${plan.months} month${plan.months === 1 ? '' : 's'}`
              : 'Choose a plan to start training with us.'}
          </ThemedText>
          {line ? (
            <ThemedText type="small" style={{ color: Colors.onBrandSoft, marginTop: 2 }}>
              {line}
            </ThemedText>
          ) : null}

          <Pressable
            onPress={() => router.push('/membership')}
            accessibilityRole="button"
            accessibilityLabel={plan ? 'Renew or change your plan' : 'Choose a plan'}
            style={({ pressed }) => [styles.manageBtn, pressed && styles.pressed]}
          >
            <ThemedText type="smallBold" style={{ color: Colors.onBrand }}>
              {plan ? (status === 'expired' || status === 'expiring' ? 'Renew plan' : 'Change plan') : 'Choose a plan'}
            </ThemedText>
            <MaterialCommunityIcons name="chevron-right" size={16} color={Colors.onBrand} />
          </Pressable>
        </LinearGradient>
      </Animated.View>

      {/* Open request, waiting for payment */}
      {pending ? (
        <Animated.View entering={FadeInDown.delay(100).springify()} style={styles.pending}>
          <MaterialCommunityIcons name="clock-outline" size={20} color={Colors.expiringText} />
          <View style={styles.rowText}>
            <ThemedText type="defaultSemiBold" style={{ color: Colors.expiringText }}>
              {pending.planName} · {formatInr(pending.priceInr)}
            </ThemedText>
            <ThemedText type="caption" style={{ color: Colors.expiringText }}>
              Requested. Pay at the front desk and the team will confirm it.
            </ThemedText>
          </View>
        </Animated.View>
      ) : null}

      {/* How paying works */}
      <Animated.View entering={FadeInDown.delay(140).springify()} style={styles.section}>
        <ThemedText type="label" style={styles.sectionTitle}>How payment works</ThemedText>

        <View style={[styles.group, Elevation.sm]}>
          {HOW_IT_WORKS.map((step, index) => (
            <View key={step.title}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <View style={styles.row} accessible accessibilityLabel={`${step.title}. ${step.body}`}>
                <IconChip name={step.icon} background={Colors.primarySoft} color={Colors.accent} />
                <View style={styles.rowText}>
                  <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
                    {step.title}
                  </ThemedText>
                  <ThemedText type="caption" style={{ color: Colors.textMuted }}>{step.body}</ThemedText>
                </View>
              </View>
            </View>
          ))}
        </View>
      </Animated.View>

      <ThemedText type="caption" style={styles.note}>
        PowerHouse never asks for card details in the app. Ask the front desk for a receipt for any payment.
      </ThemedText>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  planCard: {
    borderRadius: Layout.radius.xl,
    padding: Spacing.xl,
    marginBottom: Spacing.xl,
  },
  planHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  manageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    alignSelf: 'flex-start',
    marginTop: Spacing.lg,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Layout.radius.full,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    marginBottom: Spacing.xl,
    borderRadius: Layout.radius.lg,
    backgroundColor: Colors.expiringBg,
  },
  section: {
    marginBottom: Spacing.xl,
  },
  sectionTitle: {
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
    marginLeft: Spacing.xs,
  },
  group: {
    backgroundColor: Colors.surface,
    borderRadius: Layout.radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
  },
  pressed: {
    opacity: 0.8,
  },
  note: {
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: Spacing.md,
  },
}));
