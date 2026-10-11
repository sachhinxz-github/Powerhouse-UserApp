import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { amountLabel, STATUS } from '@/components/turf/booking/booking-kit';
import { prettyDate } from '@/components/turf/booking/format';
import { useMyBookings } from '@/components/turf/booking/use-bookings';
import { iconOf } from '@/components/turf/turf-sections';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { IconChip } from '@/components/ui/icon-chip';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SkeletonList } from '@/components/ui/skeleton';
import { Colors, Spacing, themed } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { useTurfStore } from '@/store/turfStore';
import { useUserStore } from '@/store/userStore';
import { displayStatus, rangeLabel, type DisplayStatus } from '@/turf-engine';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
type Group = 'upcoming' | 'past' | 'cancelled';

const GROUPS: { id: Group; label: string; icon: IconName; empty: string; hint?: string }[] = [
  { id: 'upcoming', label: 'Upcoming', icon: 'calendar-blank-outline', empty: 'No upcoming bookings', hint: 'Book a slot and it will show up here.' },
  { id: 'past', label: 'Past', icon: 'history', empty: 'No past bookings', hint: 'Games you have played will show up here.' },
  { id: 'cancelled', label: 'Cancelled', icon: 'calendar-remove-outline', empty: 'No cancelled bookings' },
];

/** Where a booking is listed. Archived bookings are hidden, as they are for staff. */
const groupOf = (status: DisplayStatus): Group | null => {
  if (status === 'held' || status === 'confirmed') return 'upcoming';
  if (status === 'completed') return 'past';
  return status === 'archived' ? null : 'cancelled';
};

/** The member's bookings, live: what is coming up, what was played and what fell through. */
export default function MyBookingsScreen() {
  const router = useRouter();
  const sports = useTurfStore(s => s.sports);
  const user = useUserStore(s => s.user);
  const now = useNow();
  const mine = useMyBookings(user?.id);
  const [group, setGroup] = useState<Group>('upcoming');

  if (!user) return null;

  const all = (mine.bookings ?? []).map(booking => {
    const status = displayStatus(booking, now);
    return { booking, status, group: groupOf(status) };
  });
  const count = (id: Group) => all.filter(row => row.group === id).length;
  const shown = all.filter(row => row.group === group);
  // Upcoming reads soonest first, as delivered; the others latest first.
  const rows = group === 'upcoming' ? shown : [...shown].reverse();
  const current = GROUPS.find(g => g.id === group) ?? GROUPS[0];

  return (
    <Screen>
      <ScreenHeader title="My bookings" />
      <View style={styles.chips}>
        {GROUPS.map(g => (
          <Chip key={g.id} label={count(g.id) ? `${g.label} (${count(g.id)})` : g.label} selected={g.id === group} onPress={() => setGroup(g.id)} />
        ))}
      </View>

      {mine.bookings === null ? (
        <SkeletonList count={3} />
      ) : mine.failed ? (
        <EmptyState tone="error" icon="wifi-off" title="Could not load your bookings" message="Check your connection and try again." />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={current.icon}
          title={current.empty}
          message={current.hint}
          actionLabel={group === 'upcoming' ? 'Book a slot' : undefined}
          onAction={group === 'upcoming' ? () => router.dismissTo('/turf/book' as Href) : undefined}
        />
      ) : (
        <View style={styles.list}>
          {rows.map(({ booking, status }) => {
            const live = status === 'held';
            const when = `${prettyDate(booking.date)}, ${rangeLabel(booking.startMin, booking.endMin)}`;
            return (
              <Pressable
                key={booking.id}
                // A hold still has to be confirmed, so it goes back to checkout.
                onPress={() => router.push((live ? `/turf/checkout?id=${booking.id}` : `/turf/booking/${booking.id}`) as Href)}
                accessibilityRole="button"
                accessibilityLabel={`${when}, ${STATUS[status].label}`}
                accessibilityHint={live ? 'Opens checkout to finish the booking' : 'Opens the booking'}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <Card style={styles.row}>
                  <IconChip
                    name={iconOf(sports.find(s => s.id === booking.sportId)?.icon, 'soccer-field')}
                    background={Colors.accentSoft}
                    color={Colors.accent}
                    size={44}
                  />
                  <View style={styles.rowBody}>
                    <ThemedText type="heading3">{prettyDate(booking.date)}</ThemedText>
                    <ThemedText type="small" style={styles.muted}>
                      {rangeLabel(booking.startMin, booking.endMin)}
                      {booking.sportName ? ` · ${booking.sportName}` : ''}
                    </ThemedText>
                    <ThemedText type="caption" style={styles.muted}>
                      {amountLabel(booking.pricing)}
                      {live ? ' · Tap to finish booking' : ''}
                    </ThemedText>
                  </View>
                  <Badge label={STATUS[status].label} tone={STATUS[status].tone} />
                </Card>
              </Pressable>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  muted: { color: Colors.textMuted },
  pressed: { opacity: 0.85 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg },
  list: { gap: Spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  rowBody: { flex: 1, gap: 2 },
}));
