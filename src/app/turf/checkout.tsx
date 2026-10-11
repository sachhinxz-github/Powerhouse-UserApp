import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { BookingFacts, Notice, type NoticeMessage } from '@/components/turf/booking/booking-kit';
import { countdown, hoursText } from '@/components/turf/booking/format';
import { isFirstBooking, useBooking, useMyBookings } from '@/components/turf/booking/use-bookings';
import { ContactButtons } from '@/components/turf/turf-sections';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Skeleton } from '@/components/ui/skeleton';
import { TextField } from '@/components/ui/text-field';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { cancelBooking, confirmBooking, HoldExpiredError, SlotTakenError, startBooking } from '@/services/turf-booking';
import { useTurfContext, useTurfStore } from '@/store/turfStore';
import { useUserStore } from '@/store/userStore';
import { checkRange, displayStatus, isDateKey, quote, type TurfBooking } from '@/turf-engine';

const TAKEN = 'Sorry, this slot was just booked by another user.';
const OFFLINE = 'Could not reach the server. Check your connection and try again.';
const NOT_BOOKABLE = 'That time cannot be booked.';

/**
 * Holds being created, keyed by member and time. A remount of this screen
 * joins the request already on its way instead of holding the time twice.
 */
const inFlight = new Map<string, Promise<TurfBooking>>();

/**
 * Checkout. With a hold window the time is taken the moment the member
 * arrives (params date, start, end, sportId) and they have until the countdown
 * ends to confirm; `id` resumes a hold made earlier. Without a hold window
 * nothing is written until they confirm.
 */
export default function CheckoutScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string; start?: string; end?: string; sportId?: string; id?: string }>();
  const profile = useTurfStore(s => s.profile);
  const settings = useTurfStore(s => s.settings);
  const sports = useTurfStore(s => s.sports);
  const loaded = useTurfStore(s => s.loaded);
  const ctx = useTurfContext();
  const user = useUserStore(s => s.user);
  const userId = user?.id ?? '';
  const userName = user?.name ?? '';
  const userPhone = user?.phone ?? '';
  const now = useNow(1000);
  const mine = useMyBookings(userId);

  const [arrivedAt] = useState(() => Date.now());
  const [name, setName] = useState(userName);
  const [phone, setPhone] = useState(userPhone);
  const [checked, setChecked] = useState(false);
  const [created, setCreated] = useState<TurfBooking | null>(null);
  const [failure, setFailure] = useState<{ kind: 'taken' | 'offline'; text: string } | null>(null);
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState<'confirm' | 'release' | null>(null);
  const [message, setMessage] = useState<NoticeMessage | null>(null);
  const asked = useRef<string | null>(null);
  const working = useRef(false);

  const range = useMemo(() => {
    const startMin = Number(params.start);
    const endMin = Number(params.end);
    return params.date && isDateKey(params.date) && Number.isInteger(startMin) && Number.isInteger(endMin)
      ? { date: params.date, startMin, endMin }
      : null;
  }, [params.date, params.start, params.end]);

  const sport = sports.find(s => s.id === params.sportId) ?? sports[0];
  const sportId = sport?.id ?? params.sportId ?? '';
  const sportName = sport?.name ?? '';
  // After a cold start the sports list can land a moment late: wait briefly rather than book without the name.
  const sportReady = !params.sportId || sports.length > 0 || now - arrivedAt > 3000;
  const holdMinutes = settings?.holdMinutes ?? 0;
  const first = isFirstBooking(mine, now);
  const check = range && settings ? checkRange(ctx, null, range, now) : null;
  const pricing = useMemo(() => (range ? quote(ctx, range, { isFirstBooking: first }) : null), [ctx, range, first]);

  // With a hold window: take the time once, on arrival.
  const bookings = mine.bookings;
  const ready = !params.id && !created && !failure && holdMinutes > 0 && !!userId && sportReady && !!check?.ok;
  useEffect(() => {
    if (!ready || !range || !pricing || !bookings) return;
    const key = `${userId}|${range.date}|${range.startMin}|${range.endMin}`;
    let job = inFlight.get(key);
    if (!job) {
      // The ref stops a re-render from asking twice; the map covers a remount.
      if (asked.current === key) return;
      // A live hold of the member's own on exactly this time is picked up, not doubled.
      const mineAlready = bookings.find(
        b => b.date === range.date && b.startMin === range.startMin && b.endMin === range.endMin && displayStatus(b, Date.now()) === 'held',
      );
      job = (
        mineAlready
          ? Promise.resolve(mineAlready)
          : startBooking({ userId, name: userName, phone: userPhone, sportId, sportName, ...range, pricing, holdMinutes })
      ).finally(() => inFlight.delete(key));
      inFlight.set(key, job);
    }
    asked.current = key;
    job.then(setCreated, (error: unknown) => {
      if (error instanceof SlotTakenError) {
        setFailure({ kind: 'taken', text: error.message || TAKEN });
        return;
      }
      console.warn('Could not hold the slot', error);
      setFailure({ kind: 'offline', text: OFFLINE });
    });
  }, [ready, range, pricing, bookings, userId, userName, userPhone, sportId, sportName, holdMinutes]);

  // Follow the hold live, so a change made anywhere (expiry, staff) shows here.
  const holdId = params.id ?? created?.id;
  const live = useBooking(holdId);
  const booking = live.booking ?? (live.loading || live.failed ? created : null);
  const status = booking ? displayStatus(booking, now) : null;

  const nameOk = name.trim().length > 0;
  const phoneOk = phone.replace(/\D/g, '').length >= 10;

  const toSlots = () => router.dismissTo('/turf/book' as Href);

  const retry = () => {
    asked.current = null;
    setFailure(null);
  };

  const confirm = async () => {
    setChecked(true);
    if (working.current || !nameOk || !phoneOk) return;
    const details = { name: name.trim(), phone: phone.trim() };
    // No hold window: confirming is the moment the time is taken, so check it once more.
    const direct = booking || !range || !pricing ? null : { userId, ...details, sportId, sportName, ...range, pricing, holdMinutes: 0 };
    const fresh = direct ? checkRange(ctx, null, direct, Date.now()) : null;
    const save = booking
      ? () => confirmBooking(booking, details).then(() => booking.id)
      : direct && fresh?.ok
        ? () => startBooking(direct).then(saved => saved.id)
        : null;
    if (!save) {
      setMessage({ tone: 'danger', text: fresh?.message ?? NOT_BOOKABLE });
      return;
    }
    working.current = true;
    setBusy('confirm');
    setMessage(null);
    try {
      const id = await save();
      // Stays locked on success: the screen is on its way out.
      router.replace(`/turf/booking/${id}` as Href);
    } catch (error) {
      working.current = false;
      setBusy(null);
      if (error instanceof HoldExpiredError) setExpired(true);
      else if (error instanceof SlotTakenError) setFailure({ kind: 'taken', text: error.message || TAKEN });
      else {
        console.warn('Could not confirm the booking', error);
        setMessage({ tone: 'danger', text: OFFLINE });
      }
    }
  };

  const release = async () => {
    if (working.current || !booking) return;
    working.current = true;
    setBusy('release');
    setMessage(null);
    try {
      await cancelBooking(booking);
      if (router.canGoBack()) router.back();
      else toSlots();
    } catch (error) {
      working.current = false;
      setBusy(null);
      console.warn('Could not release the slot', error);
      setMessage({ tone: 'danger', text: OFFLINE });
    }
  };

  if (!user) return null;

  if (holdId) {
    if (!booking) {
      return (
        <Frame>
          {live.loading ? (
            <Loading />
          ) : (
            <EmptyState
              tone={live.failed ? 'error' : 'neutral'}
              icon="calendar-question"
              title={live.failed ? 'Could not load this booking' : 'Booking not found'}
              message={live.failed ? 'Check your connection and try again.' : undefined}
              actionLabel="Back to the slots"
              onAction={toSlots}
            />
          )}
        </Frame>
      );
    }
    if (expired || status === 'expired') {
      return (
        <Frame>
          <EmptyState
            icon="timer-off-outline"
            title="Your hold has expired"
            message="The slot was released. Pick a time again."
            actionLabel="Back to the slots"
            onAction={toSlots}
          />
        </Frame>
      );
    }
    if (status === 'cancelled' && busy !== 'release') {
      return (
        <Frame>
          <EmptyState
            icon="calendar-remove-outline"
            title="This slot was released"
            message="Pick a time again to book it."
            actionLabel="Back to the slots"
            onAction={toSlots}
          />
        </Frame>
      );
    }
    if (status !== 'held' && status !== 'cancelled' && busy !== 'confirm') {
      return (
        <Frame>
          <EmptyState
            icon="check-decagram"
            title="This booking is confirmed"
            actionLabel="View booking"
            onAction={() => router.replace(`/turf/booking/${booking.id}` as Href)}
          />
        </Frame>
      );
    }
  } else {
    if (failure) {
      return (
        <Frame>
          <EmptyState
            tone="error"
            icon={failure.kind === 'taken' ? 'calendar-remove-outline' : 'wifi-off'}
            title={failure.kind === 'taken' ? 'Slot not available' : 'Could not hold the slot'}
            message={failure.text}
            actionLabel={failure.kind === 'taken' ? 'Back to the slots' : 'Try again'}
            onAction={failure.kind === 'taken' ? toSlots : retry}
          />
          {failure.kind === 'offline' ? <Button label="Back to the slots" variant="ghost" onPress={toSlots} /> : null}
        </Frame>
      );
    }
    if (!settings) {
      return (
        <Frame>
          {loaded ? (
            <>
              <EmptyState icon="calendar-clock-outline" title="Booking is not open yet" message="Call or WhatsApp us to check availability." />
              <View style={styles.centre}>
                <ContactButtons />
              </View>
            </>
          ) : (
            <Loading />
          )}
        </Frame>
      );
    }
    if (!range || !pricing || !check?.ok) {
      return (
        <Frame>
          <EmptyState
            icon="calendar-alert"
            title={NOT_BOOKABLE}
            message={check?.message ?? 'Pick a time from the slots.'}
            actionLabel="Back to the slots"
            onAction={toSlots}
          />
        </Frame>
      );
    }
  }

  // The booking exactly as it is saved, or as it will be when nothing is written yet.
  const facts = booking ?? (range && pricing ? { sportName, ...range, pricing } : null);
  if (!facts) return null;
  const holding = !booking && holdMinutes > 0;

  return (
    <Frame>
      <View style={styles.stack}>
        {booking ? (
          <View style={styles.timer}>
            <MaterialCommunityIcons name="timer-sand" size={22} color={Colors.expiringText} />
            <View style={styles.timerText}>
              <ThemedText type="defaultSemiBold" style={{ color: Colors.expiringText }}>Slot held for you</ThemedText>
              <ThemedText type="caption" style={{ color: Colors.expiringText }}>Confirm before the timer runs out.</ThemedText>
            </View>
            <ThemedText type="heading1" style={styles.clock} accessibilityLabel={`${countdown((booking.holdExpiresAt ?? 0) - now)} left`}>
              {countdown((booking.holdExpiresAt ?? 0) - now)}
            </ThemedText>
          </View>
        ) : holding ? (
          <View style={styles.timer}>
            <ActivityIndicator size="small" color={Colors.expiringText} />
            <ThemedText type="defaultSemiBold" style={{ color: Colors.expiringText }}>Holding your slot...</ThemedText>
          </View>
        ) : null}

        <BookingFacts
          turf={profile?.name}
          sport={facts.sportName}
          date={facts.date}
          startMin={facts.startMin}
          endMin={facts.endMin}
          pricing={facts.pricing}
          payment="Pay at the venue"
        />

        <Card style={styles.form}>
          <ThemedText type="subtitle">Your details</ThemedText>
          <TextField
            label="Name"
            value={name}
            onChangeText={setName}
            maxLength={60}
            autoCapitalize="words"
            error={checked && !nameOk ? 'Enter your name.' : undefined}
            containerStyle={styles.field}
          />
          <TextField
            label="Phone"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            maxLength={16}
            error={checked && !phoneOk ? 'Enter a 10-digit phone number.' : undefined}
            containerStyle={styles.field}
          />
        </Card>

        {message ? <Notice {...message} /> : null}

        <View style={styles.actions}>
          <Button label="Confirm booking" icon="check" loading={busy === 'confirm'} disabled={holding || (!booking && !bookings) || busy === 'release'} onPress={confirm} />
          {booking ? (
            <Button label="Release slot" variant="ghost" loading={busy === 'release'} disabled={busy === 'confirm'} onPress={release} />
          ) : null}
        </View>

        {settings ? (
          <ThemedText type="caption" style={styles.muted}>
            {settings.cancelCutoffHours > 0
              ? `You can cancel in the app until ${hoursText(settings.cancelCutoffHours)} before the start.`
              : 'You can cancel in the app any time before the start.'}
          </ThemedText>
        ) : null}
      </View>
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
      <Screen keyboardShouldPersistTaps="handled">
        <ScreenHeader title="Checkout" />
        {children}
      </Screen>
    </KeyboardAvoidingView>
  );
}

function Loading() {
  return (
    <View style={styles.stack}>
      <Skeleton height={64} radius={Layout.radius.md} />
      <Skeleton height={230} radius={Layout.radius.lg} />
      <Skeleton height={170} radius={Layout.radius.lg} />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: Spacing.lg },
  muted: { color: Colors.textMuted },
  centre: { alignItems: 'center' },
  timer: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md,
    borderRadius: Layout.radius.md, backgroundColor: Colors.expiringBg,
  },
  timerText: { flex: 1, gap: 2 },
  clock: { color: Colors.expiringText, fontVariant: ['tabular-nums'] },
  form: { gap: Spacing.md },
  field: { marginBottom: 0 },
  actions: { gap: Spacing.sm },
}));
