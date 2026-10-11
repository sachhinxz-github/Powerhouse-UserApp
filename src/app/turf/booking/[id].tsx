import React, { useRef, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { BookingFacts, Line, Notice, STATUS, TONE, type NoticeMessage } from '@/components/turf/booking/booking-kit';
import { hoursText, prettyDate } from '@/components/turf/booking/format';
import { useBooking } from '@/components/turf/booking/use-bookings';
import { ContactButtons } from '@/components/turf/turf-sections';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Skeleton } from '@/components/ui/skeleton';
import { formatInr } from '@/constants/membership';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { cancelBooking } from '@/services/turf-booking';
import { useTurfContext, useTurfStore } from '@/store/turfStore';
import { useUserStore } from '@/store/userStore';
import { displayStatus, rangeLabel, refundFor, type DisplayStatus, type TurfBooking } from '@/turf-engine';

const REASONS = ['Change of plans', 'Not enough players', 'Weather', 'Booked by mistake'];

/** The line under the status header. */
const noteFor = (booking: TurfBooking, status: DisplayStatus) => {
  switch (status) {
    case 'held':
      return 'Confirm it before the hold runs out.';
    case 'confirmed':
      return booking.paymentStatus === 'paid' ? 'Your slot is booked and paid.' : 'Your slot is booked. Pay at the venue when you arrive.';
    case 'completed':
      return 'Thanks for playing.';
    case 'cancelled':
      return booking.cancelledBy === 'staff' ? 'Cancelled by the turf.' : 'You cancelled this booking.';
    default:
      return 'The hold ran out before it was confirmed.';
  }
};

const paymentFor = (booking: TurfBooking, status: DisplayStatus) => {
  if (booking.paymentStatus === 'paid') return 'Paid';
  if (booking.paymentStatus === 'refunded') return 'Refunded';
  return status === 'cancelled' || status === 'expired' ? 'Nothing paid' : 'Pay at the venue';
};

const percentText = (refund: { percent: number; amount: number }) =>
  `${refund.percent}%${refund.amount > 0 ? ` (${formatInr(refund.amount)})` : ''}`;

/** What cancelling right now means under the staff-set policy, in plain words. */
const refundText = (refund: { percent: number; amount: number }) =>
  refund.percent > 0
    ? `Cancelling now gives a ${percentText(refund)} refund under the turf policy. Payment is at the venue, so it is recorded for the front desk.`
    : 'Cancelling now gives no refund under the turf policy.';

/** One booking, live: its status, what was booked, and cancelling under the staff-set policy. */
export default function BookingDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const profile = useTurfStore(s => s.profile);
  const ctx = useTurfContext();
  const user = useUserStore(s => s.user);
  const now = useNow();
  const { booking, loading, failed } = useBooking(id);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<NoticeMessage | null>(null);
  const working = useRef(false);

  if (!user) return null;

  if (!booking) {
    return (
      <Screen>
        <ScreenHeader title="Booking" />
        {loading ? (
          <View style={styles.stack}>
            <Skeleton height={84} radius={Layout.radius.lg} />
            <Skeleton height={280} radius={Layout.radius.lg} />
          </View>
        ) : (
          <EmptyState
            tone={failed ? 'error' : 'neutral'}
            icon="calendar-question"
            title={failed ? 'Could not load this booking' : 'Booking not found'}
            message={failed ? 'Check your connection, or open it again from My bookings.' : undefined}
            actionLabel="My bookings"
            onAction={() => router.replace('/turf/bookings' as Href)}
          />
        )}
      </Screen>
    );
  }

  const shown = displayStatus(booking, now);
  // Archiving only tidies the staff lists: the member still sees what became of the booking.
  const status = shown === 'archived' ? displayStatus({ ...booking, archived: false }, now) : shown;
  const meta = STATUS[status];
  const tone = TONE[meta.tone];
  const refund = refundFor(ctx.settings, booking, now);
  const cutoff = ctx.settings.cancelCutoffHours;
  const closedText =
    cutoff > 0
      ? `Cancellations close ${hoursText(cutoff)} before the start. Contact the turf if you cannot make it.`
      : 'This booking has already started. Contact the turf if you need help.';

  const cancel = async (percent: number, amount: number) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await cancelBooking(booking, { percent, amount }, reason);
    } catch (error) {
      console.warn('Could not cancel the booking', error);
      setMessage({ tone: 'danger', text: 'Could not cancel the booking. Check your connection and try again.' });
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  const askCancel = () => {
    // The policy as it stands at this moment, not when the screen last refreshed.
    const current = refundFor(ctx.settings, booking, Date.now());
    if (!current.allowed) {
      setMessage({ tone: 'warning', text: closedText });
      return;
    }
    const title = 'Cancel this booking?';
    const text = `${prettyDate(booking.date)}, ${rangeLabel(booking.startMin, booking.endMin)} will be released for others to book. ${refundText(current)}`;
    // React Native Web's Alert does nothing, so the browser's own dialog asks there.
    if (Platform.OS === 'web') {
      if (window.confirm(`${title}\n\n${text}`)) void cancel(current.percent, current.amount);
      return;
    }
    Alert.alert(title, text, [
      { text: 'Keep booking', style: 'cancel' },
      { text: 'Cancel booking', style: 'destructive', onPress: () => void cancel(current.percent, current.amount) },
    ]);
  };

  return (
    <Screen>
      <ScreenHeader title="Booking" subtitle={booking.id} />
      <View style={styles.stack}>
        <View style={[styles.status, { backgroundColor: tone.bg }]}>
          <MaterialCommunityIcons name={meta.icon} size={30} color={tone.fg} />
          <View style={styles.statusText}>
            <ThemedText type="heading2" style={{ color: tone.fg }}>{meta.title}</ThemedText>
            <ThemedText type="small" style={{ color: tone.fg }}>{noteFor(booking, status)}</ThemedText>
          </View>
        </View>

        {status === 'held' ? (
          <Button label="Finish booking" icon="arrow-right" onPress={() => router.push(`/turf/checkout?id=${booking.id}` as Href)} />
        ) : null}

        <BookingFacts
          turf={profile?.name}
          sport={booking.sportName}
          date={booking.date}
          startMin={booking.startMin}
          endMin={booking.endMin}
          pricing={booking.pricing}
          payment={paymentFor(booking, status)}
        >
          <Line label="Booking ID" value={booking.id} />
          {status === 'cancelled' && booking.cancelReason ? <Line label="Reason" value={booking.cancelReason} /> : null}
          {status === 'cancelled' && booking.refund ? (
            <Line label="Refund recorded" value={booking.refund.percent > 0 ? percentText(booking.refund) : 'None'} />
          ) : null}
        </BookingFacts>

        {status !== 'confirmed' || shown === 'archived' ? null : refund.allowed ? (
          <Card style={styles.block}>
            <ThemedText type="heading3">Need to cancel?</ThemedText>
            <ThemedText type="small" style={styles.muted}>{refundText(refund)}</ThemedText>
            <ThemedText type="label" style={styles.muted}>Reason (optional)</ThemedText>
            <View style={styles.chips}>
              {REASONS.map(r => (
                <Chip key={r} label={r} selected={reason === r} onPress={() => setReason(reason === r ? '' : r)} />
              ))}
            </View>
            <Button label="Cancel booking" variant="danger" loading={busy} onPress={askCancel} />
          </Card>
        ) : (
          <Card style={styles.block}>
            <ThemedText type="heading3">Cancellation is closed</ThemedText>
            <ThemedText type="small" style={styles.muted}>{closedText}</ThemedText>
          </Card>
        )}

        {message ? <Notice {...message} /> : null}

        <ContactButtons message={`Hi, this is about my booking ${booking.id} on ${prettyDate(booking.date)}, ${rangeLabel(booking.startMin, booking.endMin)}.`} />
        <Button label="Book another slot" icon="calendar-plus" variant="secondary" onPress={() => router.dismissTo('/turf/book' as Href)} />
      </View>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  stack: { gap: Spacing.lg },
  block: { gap: Spacing.sm },
  muted: { color: Colors.textMuted },
  status: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.lg, borderRadius: Layout.radius.lg },
  statusText: { flex: 1, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
}));
