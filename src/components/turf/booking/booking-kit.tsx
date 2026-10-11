import React from 'react';
import { StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { formatInr } from '@/constants/membership';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';
import { durationLabel, rangeLabel, type BookingPricing, type DisplayStatus } from '@/turf-engine';
import { fullDate } from './format';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

/** The state colours of the booking flow. The names match the Badge tones. */
export type Tone = 'success' | 'warning' | 'danger' | 'neutral';

export const TONE: Record<Tone, { bg: string; fg: string }> = themed(() => ({
  success: { bg: Colors.activeBg, fg: Colors.activeText },
  warning: { bg: Colors.expiringBg, fg: Colors.expiringText },
  danger: { bg: Colors.expiredBg, fg: Colors.expiredText },
  neutral: { bg: Colors.pausedBg, fg: Colors.pausedText },
}));

/** How each displayStatus() reads to a member: the details header and the list badge. */
export const STATUS: Record<DisplayStatus, { title: string; label: string; tone: Tone; icon: IconName }> = {
  held: { title: 'ON HOLD', label: 'On hold', tone: 'warning', icon: 'timer-sand' },
  confirmed: { title: 'BOOKING CONFIRMED', label: 'Confirmed', tone: 'success', icon: 'check-decagram' },
  completed: { title: 'COMPLETED', label: 'Completed', tone: 'neutral', icon: 'flag-checkered' },
  cancelled: { title: 'CANCELLED', label: 'Cancelled', tone: 'danger', icon: 'close-circle-outline' },
  expired: { title: 'EXPIRED', label: 'Expired', tone: 'neutral', icon: 'timer-off-outline' },
  archived: { title: 'ARCHIVED', label: 'Archived', tone: 'neutral', icon: 'archive-outline' },
};

const NOTICE_ICON: Record<Tone, IconName> = {
  success: 'check-circle-outline',
  warning: 'clock-alert-outline',
  danger: 'alert-circle-outline',
  neutral: 'information-outline',
};

export interface NoticeMessage {
  tone: Tone;
  text: string;
}

/** An inline message about what just happened: an error, a warning or a confirmation. */
export function Notice({ tone, text }: NoticeMessage) {
  const { bg, fg } = TONE[tone];
  return (
    <View style={[styles.notice, { backgroundColor: bg }]} accessibilityLiveRegion="polite">
      <MaterialCommunityIcons name={NOTICE_ICON[tone]} size={18} color={fg} />
      <ThemedText type="smallBold" style={[styles.noticeText, { color: fg }]}>{text}</ThemedText>
    </View>
  );
}

/** One "label ... value" row of a summary. */
export function Line({ label, value, strong, good }: { label: string; value: string; strong?: boolean; good?: boolean }) {
  return (
    <View style={styles.line}>
      <ThemedText type={strong ? 'heading3' : 'small'} style={[styles.label, !strong && styles.muted]}>{label}</ThemedText>
      <ThemedText type={strong ? 'heading3' : 'body'} style={[styles.value, good && { color: Colors.activeText }]}>{value}</ThemedText>
    </View>
  );
}

/**
 * Base price, the offer applied and the total, exactly as quote() or the
 * saved booking has them. Renders nothing when staff have set no price.
 */
export function PriceLines({ pricing }: { pricing: BookingPricing }) {
  if (typeof pricing?.base !== 'number' || typeof pricing.total !== 'number') return null;
  return (
    <>
      <Line label="Base price" value={formatInr(pricing.base)} />
      {pricing.discount > 0 ? (
        <Line label={pricing.offerTitle || 'Discount'} value={`- ${formatInr(pricing.discount)}`} good />
      ) : null}
      <Line label="Total" value={formatInr(pricing.total)} strong />
    </>
  );
}

/** The amount for a list row: the total, or how it is paid when no price is set. */
export const amountLabel = (pricing: BookingPricing) =>
  typeof pricing?.total === 'number' ? formatInr(pricing.total) : 'Pay at the venue';

/**
 * A booking in full, exactly as it is (or will be) saved: where, what, when
 * and how much. Extra rows (booking ID, refund...) go in as children.
 */
export function BookingFacts({
  turf,
  sport,
  date,
  startMin,
  endMin,
  pricing,
  payment,
  children,
}: {
  turf?: string;
  sport?: string;
  date: string;
  startMin: number;
  endMin: number;
  pricing: BookingPricing;
  payment: string;
  children?: React.ReactNode;
}) {
  return (
    <Card style={styles.facts}>
      {turf ? <Line label="Turf" value={turf} /> : null}
      {sport ? <Line label="Sport" value={sport} /> : null}
      <Line label="Date" value={fullDate(date)} />
      <Line label="Time" value={rangeLabel(startMin, endMin)} />
      <Line label="Duration" value={durationLabel(endMin - startMin)} />
      <View style={styles.rule} />
      <PriceLines pricing={pricing} />
      <Line label="Payment" value={payment} />
      {children}
    </Card>
  );
}

const styles = themed(() => StyleSheet.create({
  muted: { color: Colors.textMuted },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, padding: Spacing.md, borderRadius: Layout.radius.md },
  noticeText: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.lg },
  label: { flexShrink: 1 },
  value: { flexGrow: 1, flexShrink: 1, textAlign: 'right' },
  facts: { gap: Spacing.sm },
  rule: { height: 1, backgroundColor: Colors.border, marginVertical: Spacing.xs },
}));
