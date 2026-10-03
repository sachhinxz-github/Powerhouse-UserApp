import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, Pressable, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { IconChip } from '@/components/ui/icon-chip';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { findPlanByName, formatInr } from '@/constants/membership';
import { useUserStore } from '../../store/userStore';
import { useContentStore } from '@/store/contentStore';

/**
 * Placeholder billing data. There is no payments backend yet, so this screen
 * is presentational - every action explains that rather than pretending.
 */
const SAMPLE_CARDS = [
  { id: 'visa', brand: 'Visa', last4: '4242', expiry: '12/28', color: '#1a1f36', isDefault: true },
  { id: 'mc', brand: 'Mastercard', last4: '5555', expiry: '08/27', color: '#f9a825', isDefault: false },
];

const SAMPLE_TRANSACTIONS = [
  { id: '1', date: 'Sep 1, 2026', desc: 'Monthly Pro Membership', amount: '$29.99', status: 'Paid' },
  { id: '2', date: 'Aug 1, 2026', desc: 'Monthly Pro Membership', amount: '$29.99', status: 'Paid' },
  { id: '3', date: 'Jul 1, 2026', desc: 'Monthly Pro Membership', amount: '$29.99', status: 'Paid' },
];

const comingSoon = (what: string) =>
  Alert.alert('Coming soon', `${what} will be available in a future update.`);

export default function PaymentScreen() {
  const { user } = useUserStore();
  const router = useRouter();
  const plans = useContentStore(s => s.plans);
  const plan = findPlanByName(user?.membershipPlan, plans);

  return (
    <Screen>
      <ScreenHeader title="Payment methods" />

      {/* Active plan */}
      <Animated.View entering={FadeInDown.delay(60).springify()}>
        <LinearGradient
          colors={['#15173D', '#2A2D6B']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.planCard, Elevation.lg]}
        >
          <View style={styles.planHeader}>
            <ThemedText type="label" style={{ color: Colors.textSubtleOnDark }}>Active plan</ThemedText>
            <Badge label="Active" tone="success" />
          </View>

          <ThemedText type="heading1" style={{ color: Colors.onBrand, marginTop: Spacing.sm }}>
            {user?.membershipPlan || 'Basic Membership'}
          </ThemedText>
          <ThemedText type="small" style={{ color: Colors.textSubtleOnDark, marginTop: Spacing.xs }}>
            {plan
              ? `${formatInr(plan.priceInr)} every ${plan.months} month${plan.months === 1 ? '' : 's'}`
              : 'No plan selected yet'}
          </ThemedText>

          <Pressable
            onPress={() => router.push('/membership')}
            accessibilityRole="button"
            accessibilityLabel="Change your membership plan"
            style={({ pressed }) => [styles.manageBtn, pressed && styles.pressed]}
          >
            <ThemedText type="smallBold" style={{ color: Colors.onBrand }}>
              Change plan
            </ThemedText>
            <MaterialCommunityIcons name="chevron-right" size={16} color={Colors.onBrand} />
          </Pressable>
        </LinearGradient>
      </Animated.View>

      {/* Saved cards */}
      <Animated.View entering={FadeInDown.delay(120).springify()} style={styles.section}>
        <ThemedText type="label" style={styles.sectionTitle}>Saved cards</ThemedText>

        <View style={[styles.group, Elevation.sm]}>
          {SAMPLE_CARDS.map((card, index) => (
            <View key={card.id}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <Pressable
                onPress={() => comingSoon('Editing saved cards')}
                accessibilityRole="button"
                accessibilityLabel={`${card.brand} ending ${card.last4}${card.isDefault ? ', default card' : ''}`}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              >
                <IconChip
                  name="credit-card-outline"
                  background={card.color}
                  color="#ffffff"
                />
                <View style={styles.rowText}>
                  <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
                    {card.brand} ···· {card.last4}
                  </ThemedText>
                  <ThemedText type="caption" style={{ color: Colors.textMuted }}>
                    Expires {card.expiry}
                  </ThemedText>
                </View>
                {card.isDefault ? <Badge label="Default" tone="accent" /> : null}
              </Pressable>
            </View>
          ))}

          <View style={styles.divider} />

          <Pressable
            onPress={() => comingSoon('Adding payment methods')}
            accessibilityRole="button"
            accessibilityLabel="Add a new payment method"
            style={({ pressed }) => [styles.addRow, pressed && styles.rowPressed]}
          >
            <MaterialCommunityIcons name="plus-circle-outline" size={22} color={Colors.accent} />
            <ThemedText type="defaultSemiBold" style={{ color: Colors.accent }}>
              Add payment method
            </ThemedText>
          </Pressable>
        </View>
      </Animated.View>

      {/* Billing history */}
      <Animated.View entering={FadeInDown.delay(180).springify()} style={styles.section}>
        <ThemedText type="label" style={styles.sectionTitle}>Billing history</ThemedText>

        <View style={[styles.group, Elevation.sm]}>
          {SAMPLE_TRANSACTIONS.map((tx, index) => (
            <View key={tx.id}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <View
                accessible
                accessibilityLabel={`${tx.desc}, ${tx.date}, ${tx.amount}, ${tx.status}`}
                style={styles.row}
              >
                <IconChip
                  name="receipt-text-outline"
                  background={Colors.primarySoft}
                  color={Colors.textMuted}
                />
                <View style={styles.rowText}>
                  <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }} numberOfLines={1}>
                    {tx.desc}
                  </ThemedText>
                  <ThemedText type="caption" style={{ color: Colors.textMuted }}>{tx.date}</ThemedText>
                </View>
                <View style={styles.amount}>
                  <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
                    {tx.amount}
                  </ThemedText>
                  <ThemedText type="caption" style={{ color: Colors.activeText }}>{tx.status}</ThemedText>
                </View>
              </View>
            </View>
          ))}
        </View>
      </Animated.View>

      <Button
        label="Download invoices"
        icon="download-outline"
        variant="secondary"
        onPress={() => comingSoon('Invoice downloads')}
      />

      <ThemedText type="caption" style={styles.note}>
        Card and billing details shown here are sample data. Payments are not yet connected.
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
  rowPressed: {
    backgroundColor: Colors.background,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  amount: {
    alignItems: 'flex-end',
    gap: 1,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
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
