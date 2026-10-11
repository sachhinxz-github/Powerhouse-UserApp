import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Line, Notice, PriceLines, type NoticeMessage } from '@/components/turf/booking/booking-kit';
import { dateParts, prettyDate } from '@/components/turf/booking/format';
import { liveSelection, LOST_TEXT } from '@/components/turf/booking/selection';
import { isFirstBooking, useMyBookings } from '@/components/turf/booking/use-bookings';
import { ContactButtons } from '@/components/turf/turf-sections';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Skeleton } from '@/components/ui/skeleton';
import { formatInr } from '@/constants/membership';
import { Colors, Layout, MaxContentWidth, Spacing, themed } from '@/constants/theme';
import { imageSource } from '@/constants/venue';
import { timeNow, useNow } from '@/hooks/use-now';
import { featureOn } from '@/services/turf';
import { subscribeToDay } from '@/services/turf-booking';
import { useTurfContext, useTurfStore } from '@/store/turfStore';
import { useUserStore } from '@/store/userStore';
import {
  bookableDates,
  buildSlots,
  checkRange,
  clock,
  customStarts,
  displayStatus,
  durationLabel,
  durationOptions,
  hoursFor,
  overlaps,
  quote,
  rangeLabel,
  toggleSlot,
  type DayLedger,
  type Slot,
  type SlotState,
} from '@/turf-engine';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
type Mode = 'slots' | 'custom';

const MODES: { id: Mode; label: string }[] = [
  { id: 'slots', label: 'Slots' },
  { id: 'custom', label: 'Custom time' },
];

/** How each slot state looks and reads. Only available slots can be tapped. */
const LOOK: Record<SlotState | 'selected' | 'onHold', { bg: string; fg: string; border: string; note: string }> = themed(() => ({
  available: { bg: Colors.activeBg, fg: Colors.activeText, border: 'transparent', note: 'Available' },
  selected: { bg: Colors.accent, fg: Colors.onBrand, border: Colors.accent, note: 'Selected' },
  booked: { bg: Colors.expiredBg, fg: Colors.expiredText, border: 'transparent', note: 'Already booked' },
  held: { bg: Colors.expiringBg, fg: Colors.expiringText, border: 'transparent', note: 'Being booked' },
  blocked: { bg: Colors.pausedBg, fg: Colors.pausedText, border: 'transparent', note: 'Unavailable' },
  past: { bg: Colors.primarySoft, fg: Colors.textMuted, border: 'transparent', note: 'Time passed' },
  mine: { bg: Colors.activeBg, fg: Colors.activeText, border: Colors.activeGreen, note: 'Your booking' },
  // The member's own live hold: theirs, but not booked until they confirm.
  onHold: { bg: Colors.expiringBg, fg: Colors.expiringText, border: Colors.expiringAmber, note: 'On hold for you' },
}));

const UNAVAILABLE = 'Turf currently unavailable.';
const DATE_UNAVAILABLE = 'Turf unavailable on this date.';

/**
 * Book a slot. The engine builds the day (fixed slots, or every half-hour
 * start for a custom length), the day ledger keeps it live, and a ticking
 * clock retires past slots and expired holds. Nothing is written here: the
 * chosen range goes to checkout, which takes it.
 */
export default function BookScreen() {
  const router = useRouter();
  const profile = useTurfStore(s => s.profile);
  const ui = useTurfStore(s => s.ui);
  const sports = useTurfStore(s => s.sports);
  const settings = useTurfStore(s => s.settings);
  const loaded = useTurfStore(s => s.loaded);
  const ctx = useTurfContext();
  const user = useUserStore(s => s.user);
  const userId = user?.id ?? '';
  const now = useNow();
  const mine = useMyBookings(userId);

  const [sportId, setSportId] = useState<string | null>(null);
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('slots');
  const [length, setLength] = useState<number | null>(null);
  const [picked, setPicked] = useState<Slot[]>([]);
  const [message, setMessage] = useState<NoticeMessage | null>(null);
  const [day, setDay] = useState<{ date: string; ledger: DayLedger | null; failed: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const pushedAt = useRef(0);

  const open = !!settings && featureOn(ui, 'booking') && settings.status !== 'closed';
  const dates = bookableDates(ctx.settings.advanceDays, now);
  const date = pickedDate && dates.includes(pickedDate) ? pickedDate : dates[0];

  // The day's taken cells, live. This is what turns a slot red the moment someone else books it.
  useEffect(() => {
    if (!open) return;
    return subscribeToDay(
      date,
      ledger => setDay({ date, ledger, failed: false }),
      error => {
        console.warn('Could not load availability', error);
        setDay({ date, ledger: null, failed: true });
      },
    );
  }, [open, date, attempt]);

  const sport = sports.find(s => s.id === sportId) ?? sports[0];
  const opening = hoursFor(ctx, date);
  // An answer for another date is stale while the new one loads.
  const today = day?.date === date ? day : null;
  const custom = ctx.settings.customTimes && mode === 'custom';
  const lengths = durationOptions(ctx.settings);
  const lengthMin = length !== null && lengths.includes(length) ? length : lengths[0];
  const options = custom
    ? customStarts(ctx, today?.ledger, date, lengthMin, userId, now)
    : buildSlots(ctx, today?.ledger, date, userId, now);

  // The selection is re-checked against the live grid on every render, so a
  // slot someone else takes (or one whose time passes) drops out by itself.
  const { kept, lost } = today && !today.failed ? liveSelection(picked, options) : { kept: [], lost: null };
  const range = kept.length ? { date, startMin: kept[0].startMin, endMin: kept[kept.length - 1].endMin } : null;
  const price = range ? quote(ctx, range, { isFirstBooking: isFirstBooking(mine, now) }) : null;
  const notice: NoticeMessage | null = lost ? { tone: 'danger', text: LOST_TEXT[lost] } : message;
  const holds = (mine.bookings ?? []).filter(b => displayStatus(b, now) === 'held');

  const clear = () => {
    setPicked([]);
    setMessage(null);
  };
  const pickDate = (key: string) => {
    setPickedDate(key);
    clear();
  };
  const pickMode = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    clear();
  };
  const pickLength = (minutes: number) => {
    setLength(minutes);
    clear();
  };

  const tap = (slot: Slot) => {
    if (custom) {
      // One start at a time; tapping it again lets go of it.
      setPicked(kept[0]?.startMin === slot.startMin ? [] : [slot]);
      setMessage(null);
      return;
    }
    const result = toggleSlot(kept, slot);
    setPicked(result.selected);
    setMessage(result.error ? { tone: 'danger', text: result.error } : null);
  };

  const retry = () => {
    setDay(null);
    setAttempt(n => n + 1);
  };

  const proceed = () => {
    if (!range) return;
    const at = timeNow();
    const check = checkRange(ctx, today?.ledger, range, at);
    if (!check.ok) {
      setMessage({ tone: 'danger', text: check.message ?? 'That time cannot be booked.' });
      return;
    }
    // A second tap while checkout slides in must not open it twice.
    if (at - pushedAt.current < 1000) return;
    pushedAt.current = at;
    setMessage(null);
    router.push(
      `/turf/checkout?date=${range.date}&start=${range.startMin}&end=${range.endMin}&sportId=${encodeURIComponent(sport?.id ?? '')}` as Href,
    );
  };

  if (!user) return null;

  const myBookings = (
    <Pressable
      onPress={() => router.push('/turf/bookings' as Href)}
      accessibilityRole="button"
      accessibilityLabel="My bookings"
      hitSlop={10}
      style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}
    >
      <MaterialCommunityIcons name="calendar-check-outline" size={22} color={Colors.primary} />
    </Pressable>
  );

  if (!loaded) {
    return (
      <Screen>
        <ScreenHeader title="Book a slot" />
        <View style={styles.stack}>
          <Skeleton height={130} radius={Layout.radius.xl} />
          <Skeleton height={84} radius={Layout.radius.lg} />
          <Skeleton height={160} radius={Layout.radius.lg} />
        </View>
      </Screen>
    );
  }
  if (!settings) {
    return <Closed icon="calendar-clock-outline" title="Booking is not open yet" message="Call or WhatsApp us to check availability." right={myBookings} />;
  }
  if (!featureOn(ui, 'booking')) {
    return <Closed icon="calendar-remove-outline" title="Booking is closed right now" message="Call or WhatsApp us to check availability." right={myBookings} />;
  }
  if (settings.status === 'closed') {
    return <Closed icon="calendar-remove-outline" title={UNAVAILABLE} message={opening.reason !== UNAVAILABLE ? opening.reason : undefined} right={myBookings} />;
  }

  return (
    <View style={styles.root}>
      <Screen>
        <ScreenHeader title="Book a slot" subtitle={profile?.name} right={myBookings} />
        <View style={styles.stack}>
          {profile?.coverUrl ? (
            <View style={styles.cover}>
              <Image source={imageSource(profile.coverUrl)} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
              <LinearGradient colors={['rgba(21,23,61,0)', 'rgba(21,23,61,0.85)']} style={[StyleSheet.absoluteFill, styles.coverInner]}>
                <ThemedText type="smallBold" style={{ color: Colors.onBrand }}>{ui.bookingNote || 'Pick any free hour.'}</ThemedText>
              </LinearGradient>
            </View>
          ) : ui.bookingNote ? (
            <ThemedText type="body" style={styles.muted}>{ui.bookingNote}</ThemedText>
          ) : null}

          {holds.length ? (
            <Pressable
              onPress={() => router.push(`/turf/checkout?id=${holds[0].id}` as Href)}
              accessibilityRole="button"
              accessibilityHint="Opens checkout to finish the booking"
              style={({ pressed }) => [styles.hold, pressed && styles.pressed]}
            >
              <MaterialCommunityIcons name="timer-sand" size={20} color={Colors.expiringText} />
              <View style={styles.holdText}>
                <ThemedText type="defaultSemiBold" style={{ color: Colors.expiringText }}>You have a slot on hold</ThemedText>
                <ThemedText type="caption" style={{ color: Colors.expiringText }}>
                  {prettyDate(holds[0].date)} · {rangeLabel(holds[0].startMin, holds[0].endMin)} · Finish booking before it is released
                </ThemedText>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={20} color={Colors.expiringText} />
            </Pressable>
          ) : null}

          {sports.length > 1 ? (
            <View style={styles.block}>
              <ThemedText type="label" style={styles.muted}>Sport</ThemedText>
              <View style={styles.chips}>
                {sports.map(s => (
                  <Chip key={s.id} label={s.name} selected={s.id === sport?.id} onPress={() => setSportId(s.id)} />
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.block}>
            <ThemedText type="label" style={styles.muted}>Day</ThemedText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
              {dates.map((key, i) => {
                const d = dateParts(key);
                const active = key === date;
                const closed = !hoursFor(ctx, key).open;
                return (
                  <Pressable
                    key={key}
                    onPress={() => pickDate(key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${prettyDate(key)}${closed ? ', closed' : ''}`}
                    style={[styles.day, active && styles.dayActive]}
                  >
                    <ThemedText type="label" style={{ color: active ? Colors.onBrand : Colors.textMuted }}>{i === 0 ? 'Today' : d.weekday}</ThemedText>
                    <ThemedText type="heading2" style={{ color: active ? Colors.onBrand : closed ? Colors.textMuted : Colors.textPrimary }}>{d.day}</ThemedText>
                    <ThemedText type="caption" style={{ color: active ? Colors.onBrandSoft : closed ? Colors.expiredRed : Colors.textMuted }}>
                      {closed ? 'Closed' : d.month}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </ScrollView>
            {opening.open ? (
              <View style={styles.hours}>
                <MaterialCommunityIcons name="clock-outline" size={16} color={Colors.textMuted} />
                <ThemedText type="small" style={styles.muted}>Open {rangeLabel(opening.fromMin, opening.toMin)}</ThemedText>
                {opening.reason ? <ThemedText type="smallBold" style={{ color: Colors.accent }}>{opening.reason}</ThemedText> : null}
              </View>
            ) : null}
          </View>

          {!opening.open ? (
            <Card style={styles.closed}>
              <MaterialCommunityIcons name="calendar-remove-outline" size={22} color={Colors.expiredRed} />
              <View style={styles.closedText}>
                <ThemedText type="heading3">{DATE_UNAVAILABLE}</ThemedText>
                {opening.reason && opening.reason !== DATE_UNAVAILABLE ? (
                  <ThemedText type="small" style={styles.muted}>{opening.reason}</ThemedText>
                ) : null}
              </View>
            </Card>
          ) : (
            <View style={styles.block}>
              {ctx.settings.customTimes ? (
                <View style={styles.segmented} accessibilityRole="tablist">
                  {MODES.map(option => {
                    const selected = mode === option.id;
                    return (
                      <Pressable
                        key={option.id}
                        onPress={() => pickMode(option.id)}
                        accessibilityRole="tab"
                        accessibilityState={{ selected }}
                        style={[styles.segment, selected && styles.segmentActive]}
                      >
                        <ThemedText type="smallBold" style={{ color: selected ? Colors.primary : Colors.textMuted }}>{option.label}</ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}

              {custom ? (
                <View style={styles.block}>
                  <ThemedText type="label" style={styles.muted}>How long</ThemedText>
                  <View style={styles.chips}>
                    {lengths.map(minutes => (
                      <Chip key={minutes} label={durationLabel(minutes)} selected={minutes === lengthMin} onPress={() => pickLength(minutes)} />
                    ))}
                  </View>
                  <ThemedText type="label" style={styles.muted}>Start time</ThemedText>
                </View>
              ) : null}

              {!today ? (
                <View style={styles.grid} accessibilityLabel="Checking availability" accessible>
                  {[0, 1, 2, 3, 4, 5].map(i => (
                    <Skeleton key={i} width="48%" height={62} radius={Layout.radius.md} />
                  ))}
                </View>
              ) : today.failed ? (
                <Card style={styles.block}>
                  <ThemedText type="heading3">Could not load availability</ThemedText>
                  <ThemedText type="small" style={styles.muted}>Check your connection and try again.</ThemedText>
                  <Button label="Try again" variant="secondary" size="sm" fullWidth={false} onPress={retry} />
                </Card>
              ) : options.length === 0 ? (
                <Card>
                  <ThemedText type="small" style={styles.muted}>
                    {custom ? 'No start time fits this length on this date.' : 'No slots on this date.'}
                  </ThemedText>
                </Card>
              ) : (
                <View style={styles.grid}>
                  {options.map(slot => (
                    <SlotTile
                      key={slot.startMin}
                      slot={slot}
                      title={custom ? clock(slot.startMin) : slot.label}
                      compact={custom}
                      selected={kept.some(s => s.startMin === slot.startMin)}
                      onHold={slot.state === 'mine' && holds.some(b => b.date === date && overlaps(slot.startMin, slot.endMin, b.startMin, b.endMin))}
                      onPress={() => tap(slot)}
                    />
                  ))}
                </View>
              )}
            </View>
          )}

          <ContactButtons message={`Hi, I have a question about booking a slot at ${profile?.name ?? 'the turf'}.`} />
        </View>
      </Screen>

      {/* The summary stays docked under the grid, so Continue is always in reach. */}
      {notice || (range && price) ? (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.dock}>
          <View style={styles.dockInner}>
            {notice ? <Notice {...notice} /> : null}
            {range && price ? (
              <>
                <View style={styles.dockHead}>
                  <ThemedText type="heading3" style={styles.dockTitle}>{rangeLabel(range.startMin, range.endMin)}</ThemedText>
                  <ThemedText type="small" style={styles.muted}>{durationLabel(range.endMin - range.startMin)}</ThemedText>
                </View>
                {price.base === null ? <Line label="Price" value="Pay at the venue" /> : <PriceLines pricing={price} />}
                <Button label="Continue" icon="arrow-right" onPress={proceed} />
              </>
            ) : null}
          </View>
        </SafeAreaView>
      ) : null}
    </View>
  );
}

/** Booking cannot be used right now: say why and offer the phone instead. */
function Closed({ icon, title, message, right }: { icon: IconName; title: string; message?: string; right: React.ReactNode }) {
  return (
    <Screen>
      <ScreenHeader title="Book a slot" right={right} />
      <EmptyState icon={icon} title={title} message={message} />
      <View style={styles.centre}>
        <ContactButtons />
      </View>
    </Screen>
  );
}

function SlotTile({
  slot,
  title,
  compact,
  selected,
  onHold,
  onPress,
}: {
  slot: Slot;
  title: string;
  /** Three to a row, for the half-hour starts of a custom time. */
  compact: boolean;
  selected: boolean;
  onHold: boolean;
  onPress: () => void;
}) {
  const free = slot.state === 'available';
  const look = selected ? LOOK.selected : onHold ? LOOK.onHold : LOOK[slot.state];
  const price = slot.price !== null ? formatInr(slot.price) : null;
  return (
    <Pressable
      onPress={onPress}
      disabled={!free}
      accessibilityRole="button"
      accessibilityState={{ disabled: !free, selected }}
      accessibilityLabel={`${slot.label}, ${look.note}${price ? `, ${price}` : ''}`}
      style={({ pressed }) => [
        styles.slot,
        compact && styles.slotCompact,
        { backgroundColor: look.bg, borderColor: look.border },
        slot.state === 'past' && styles.slotPast,
        pressed && styles.pressed,
      ]}
    >
      <ThemedText type="smallBold" style={{ color: look.fg }}>{title}</ThemedText>
      <View style={compact ? styles.slotFootCompact : styles.slotFoot}>
        <ThemedText type="caption" style={{ color: look.fg }}>{look.note}</ThemedText>
        {price ? <ThemedText type="caption" style={[styles.price, { color: look.fg }]}>{price}</ThemedText> : null}
      </View>
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1 },
  stack: { gap: Spacing.lg },
  block: { gap: Spacing.sm },
  muted: { color: Colors.textMuted },
  centre: { alignItems: 'center' },
  pressed: { opacity: 0.8 },
  headerAction: {
    width: 40, height: 40, borderRadius: Layout.radius.full, alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
  },
  cover: { height: 130, borderRadius: Layout.radius.xl, overflow: 'hidden', backgroundColor: '#15173D' },
  coverInner: { justifyContent: 'flex-end', padding: Spacing.lg },
  hold: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md,
    borderRadius: Layout.radius.md, backgroundColor: Colors.expiringBg,
  },
  holdText: { flex: 1, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  days: { gap: Spacing.sm },
  day: {
    width: 64, paddingVertical: Spacing.sm, alignItems: 'center', gap: 2, borderRadius: Layout.radius.lg,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
  },
  dayActive: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  hours: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  closed: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  closedText: { flex: 1, gap: 2 },
  segmented: {
    flexDirection: 'row', padding: 3, borderRadius: Layout.radius.full,
    backgroundColor: Colors.background, borderWidth: 1, borderColor: Colors.border,
  },
  segment: { flex: 1, alignItems: 'center', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.xs, borderRadius: Layout.radius.full },
  segmentActive: { backgroundColor: Colors.surface },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  // Two to a row; maxWidth keeps a lone last tile from stretching across.
  slot: {
    flexBasis: '47%', flexGrow: 1, maxWidth: '49%', gap: 2, borderWidth: 1.5,
    paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, borderRadius: Layout.radius.md,
  },
  slotCompact: { flexBasis: '30%', maxWidth: '32.5%', paddingHorizontal: Spacing.sm },
  slotPast: { opacity: 0.7 },
  slotFoot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: Spacing.sm },
  slotFootCompact: { gap: 1 },
  price: { fontWeight: '700' },
  dock: { backgroundColor: Colors.surface, borderTopWidth: 1, borderTopColor: Colors.border },
  dockInner: {
    width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.sm,
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
  },
  dockHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.md },
  dockTitle: { flex: 1 },
}));
