import { useEffect, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, Pressable, Alert } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { MEMBERSHIP_BACKDROP } from '@/constants/media';
import { imageSource } from '@/constants/venue';
import {
  MembershipPlan,
  PLAN_CATEGORIES,
  PlanCategory,
  findPlanByName,
  firstPaymentInr,
  formatInr,
  perMonthInr,
  planLabel,
  plansForCategory,
} from '@/constants/membership';
import {
  MembershipRequest,
  cancelMembershipRequest,
  requestMembershipPlan,
  subscribeToMembershipRequest,
  recentDecision,
} from '../services/membership';
import { useUserStore } from '../store/userStore';
import { expiryBadge, expiryLine, expiryStatus } from '@/utils/membership-status';
import { useContentStore } from '@/store/contentStore';

export default function MembershipScreen() {
  const { user } = useUserStore();
  const allPlans = useContentStore(s => s.plans);
  const [request, setRequest] = useState<MembershipRequest | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const currentPlan = findPlanByName(user?.membershipPlan, allPlans);
  const [category, setCategory] = useState<PlanCategory>(
    currentPlan?.category ?? 'membership',
  );

  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeToMembershipRequest(
      user.id,
      setRequest,
      error => console.error('Could not load membership request:', error),
    );
    return unsubscribe;
  }, [user]);

  if (!user) return null;

  const planBadge = currentPlan ? expiryBadge(expiryStatus(user.membershipExpiry)) : null;
  const pending = request?.status === 'pending' ? request : null;
  const decision = recentDecision(request);
  const activeCategory = PLAN_CATEGORIES.find(c => c.id === category)!;
  const plans = plansForCategory(category, allPlans);

  const choose = async (plan: MembershipPlan) => {
    setSubmittingId(plan.id);
    try {
      await requestMembershipPlan(
        { id: user.id, name: user.name, email: user.email },
        plan,
      );
      Alert.alert(
        'Request sent',
        `The team will confirm your ${planLabel(plan)} plan and take payment at the studio.`,
      );
    } catch (error: any) {
      Alert.alert('Could not send request', error?.message || 'Please try again.');
    } finally {
      setSubmittingId(null);
    }
  };

  const withdraw = () => {
    Alert.alert('Withdraw request?', 'Your current plan stays as it is.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Withdraw',
        style: 'destructive',
        onPress: async () => {
          try {
            await cancelMembershipRequest(user.id);
          } catch (error: any) {
            Alert.alert('Could not withdraw', error?.message || 'Please try again.');
          }
        },
      },
    ]);
  };

  return (
    <Screen>
      <ScreenHeader title="Membership" subtitle="Choose your plan" />

      {/* Current plan */}
      <Animated.View entering={FadeInUp.delay(60).springify()}>
        <View style={[styles.current, Elevation.lg]}>
          {/* Photo sits under a gradient so the plan name stays readable. */}
          <Image
            source={imageSource(MEMBERSHIP_BACKDROP)}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={500}
            cachePolicy="memory-disk"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          <LinearGradient
            colors={['rgba(21,23,61,0.82)', 'rgba(42,45,107,0.92)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.currentTop}>
            <ThemedText type="label" style={{ color: Colors.onBrandSoft }}>
              Current plan
            </ThemedText>
            {planBadge ? <Badge label={planBadge.label} tone={planBadge.tone} /> : null}
          </View>
          <ThemedText type="heading1" style={{ color: Colors.onBrand, marginTop: Spacing.sm }}>
            {user.membershipPlan}
          </ThemedText>
          <ThemedText type="small" style={{ color: Colors.onBrandSoft, marginTop: 2 }}>
            {expiryLine(user.membershipExpiry) ?? 'No end date set yet'}
          </ThemedText>
        </View>
      </Animated.View>

      {/* Pending request */}
      {pending ? (
        <Animated.View entering={FadeInUp.springify()} style={styles.pending}>
          <MaterialCommunityIcons name="clock-outline" size={18} color={Colors.expiringText} />
          <View style={{ flex: 1 }}>
            <ThemedText type="defaultSemiBold" style={{ color: Colors.expiringText }}>
              {pending.planName} requested
            </ThemedText>
            <ThemedText type="caption" style={{ color: Colors.expiringText }}>
              Waiting for the team to confirm and take payment.
            </ThemedText>
          </View>
          <Pressable onPress={withdraw} hitSlop={8} accessibilityRole="button">
            <ThemedText type="smallBold" style={{ color: Colors.expiringText }}>Undo</ThemedText>
          </Pressable>
        </Animated.View>
      ) : null}

      {/* Staff decision from the admin app */}
      {decision ? (
        <Animated.View
          entering={FadeInUp.springify()}
          style={[styles.pending, { backgroundColor: decision.kind === 'approved' ? Colors.activeBg : Colors.expiredBg }]}
        >
          <MaterialCommunityIcons
            name={decision.kind === 'approved' ? 'check-decagram' : 'close-circle-outline'}
            size={18}
            color={decision.kind === 'approved' ? Colors.activeText : Colors.expiredText}
          />
          <View style={{ flex: 1 }}>
            <ThemedText type="defaultSemiBold" style={{ color: decision.kind === 'approved' ? Colors.activeText : Colors.expiredText }}>
              {decision.kind === 'approved' ? `${decision.planName} approved` : `${decision.planName} not approved`}
            </ThemedText>
            <ThemedText type="caption" style={{ color: decision.kind === 'approved' ? Colors.activeText : Colors.expiredText }}>
              {decision.kind === 'approved'
                ? `Your plan is active until ${user.membershipExpiry}. Thanks for training with us!`
                : 'Please visit the front desk, or choose another plan below.'}
            </ThemedText>
          </View>
        </Animated.View>
      ) : null}

      {/* Category switch */}
      <View style={styles.segmented} accessibilityRole="tablist">
        {PLAN_CATEGORIES.map(option => {
          const selected = category === option.id;
          return (
            <Pressable
              key={option.id}
              onPress={() => setCategory(option.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={[styles.segment, selected && styles.segmentActive]}
            >
              <ThemedText
                type="smallBold"
                style={{ color: selected ? Colors.primary : Colors.textMuted }}
              >
                {option.name}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      <ThemedText type="body" style={styles.blurb}>{activeCategory.blurb}</ThemedText>

      {/* Plans */}
      {plans.map((plan, index) => {
        const isCurrent = currentPlan?.id === plan.id;
        const isPending = pending?.planId === plan.id;
        const monthly = perMonthInr(plan);

        return (
          <Animated.View
            key={plan.id}
            entering={FadeInUp.delay(80 + index * 50).springify()}
            style={[
              styles.plan,
              Elevation.sm,
              plan.highlighted && styles.planHighlighted,
              isCurrent && styles.planCurrent,
            ]}
          >
            <View style={styles.planHeader}>
              <View style={{ flex: 1 }}>
                <ThemedText type="heading2" style={{ color: Colors.primary }}>
                  {plan.name}
                </ThemedText>
                {plan.tagline ? (
                  <ThemedText type="caption" style={{ color: Colors.textMuted }}>
                    {plan.tagline}
                  </ThemedText>
                ) : null}
              </View>

              {isCurrent ? (
                <Badge label="Current" tone="success" />
              ) : plan.savingsInr ? (
                <Badge label={`Save ${formatInr(plan.savingsInr)}`} tone="accent" />
              ) : plan.highlighted ? (
                <Badge label="Popular" tone="accent" />
              ) : null}
            </View>

            <View style={styles.priceRow}>
              <ThemedText type="display" style={{ color: Colors.primary }}>
                {formatInr(plan.priceInr)}
              </ThemedText>
              <ThemedText type="small" style={{ color: Colors.textMuted }}>
                {plan.months === 1 ? '/ month' : `for ${plan.months} months`}
              </ThemedText>
            </View>

            {plan.months > 1 ? (
              <ThemedText type="caption" style={{ color: Colors.textMuted }}>
                Works out to {formatInr(monthly)} per month
              </ThemedText>
            ) : null}

            {/* The monthly gym plan carries a one-off advance on top. */}
            {plan.advanceInr ? (
              <View style={styles.advance}>
                <MaterialCommunityIcons
                  name="information-outline"
                  size={15}
                  color={Colors.expiringText}
                />
                <ThemedText type="caption" style={{ color: Colors.expiringText, flex: 1 }}>
                  Plus a one-time advance of {formatInr(plan.advanceInr)} —{' '}
                  {formatInr(firstPaymentInr(plan))} on your first payment.
                </ThemedText>
              </View>
            ) : null}

            <Button
              label={isCurrent ? 'Your current plan' : isPending ? 'Requested' : `Choose ${plan.name}`}
              icon={isPending ? 'clock-outline' : undefined}
              onPress={() => choose(plan)}
              loading={submittingId === plan.id}
              disabled={isCurrent || isPending}
              variant={plan.highlighted && !isCurrent ? 'primary' : 'secondary'}
              style={{ marginTop: Spacing.lg }}
              accessibilityHint={`Requests the ${planLabel(plan)} plan`}
            />
          </Animated.View>
        );
      })}

      {/* What every plan in this category includes */}
      <View style={[styles.perksCard, Elevation.sm]}>
        <ThemedText type="label" style={{ color: Colors.textMuted, marginBottom: Spacing.sm }}>
          Included with every {activeCategory.name.toLowerCase()} plan
        </ThemedText>
        {activeCategory.perks.map(perk => (
          <View key={perk} style={styles.perkRow}>
            <MaterialCommunityIcons name="check-circle" size={16} color={Colors.activeGreen} />
            <ThemedText type="small" style={{ color: Colors.primary, flex: 1 }}>{perk}</ThemedText>
          </View>
        ))}
      </View>

      <View style={styles.footnote}>
        <MaterialCommunityIcons name="information-outline" size={15} color={Colors.textMuted} />
        <ThemedText type="caption" style={{ color: Colors.textMuted, flex: 1 }}>
          Plan changes are confirmed by studio staff, who also take payment. In-app payment is not
          available yet.
        </ThemedText>
      </View>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  current: {
    borderRadius: Layout.radius.xl,
    padding: Spacing.xl,
    marginBottom: Spacing.lg,
    overflow: 'hidden',
    backgroundColor: Colors.primary,
  },
  currentTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.expiringBg,
    borderRadius: Layout.radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: Colors.background,
    borderRadius: Layout.radius.full,
    padding: 3,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.xs,
    borderRadius: Layout.radius.full,
  },
  segmentActive: {
    backgroundColor: Colors.surface,
  },
  blurb: {
    color: Colors.textMuted,
    marginTop: Spacing.md,
    marginBottom: Spacing.lg,
  },
  plan: {
    backgroundColor: Colors.surface,
    borderRadius: Layout.radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  planHighlighted: {
    borderColor: Colors.accent,
    borderWidth: 2,
  },
  planCurrent: {
    borderColor: 'rgba(34,197,94,0.5)',
    borderWidth: 2,
  },
  planHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.xs,
    marginTop: Spacing.md,
  },
  advance: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    backgroundColor: Colors.expiringBg,
    borderRadius: Layout.radius.sm,
    padding: Spacing.sm,
    marginTop: Spacing.md,
  },
  perksCard: {
    backgroundColor: Colors.surface,
    borderRadius: Layout.radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    marginTop: Spacing.sm,
    gap: Spacing.xs,
  },
  perkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  footnote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    marginTop: Spacing.lg,
  },
}));
