import { useCallback, useEffect, useRef, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, Pressable, Platform, Modal } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { IconChip } from '@/components/ui/icon-chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { EMPTY_STATE_IMAGES } from '@/constants/media';
import {
  CheckIn,
  calculateStreak,
  checkIn as recordCheckIn,
  checkOut as recordCheckOut,
  countThisWeek,
  dayKey,
  isActiveVisit,
  parseCheckInQr,
  isKnownLocation,
  subscribeToRecentCheckIns,
} from '../services/checkins';
import { useUserStore } from '../store/userStore';
import { useContentStore } from '@/store/contentStore';

const formatDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
};

const formatTime = (checkin: CheckIn) => {
  try {
    return checkin.timestamp.toDate().toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

export default function CheckInScreen() {
  const { user } = useUserStore();

  const [history, setHistory] = useState<CheckIn[]>([]);
  const [loading, setLoading] = useState(true);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'info' | 'error'; text: string } | null>(null);
  const [permission, requestPermission] = useCameraPermissions();

  // Guards against the camera firing the same barcode dozens of times a second.
  const scanLock = useRef(false);

  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeToRecentCheckIns(
      user.id,
      records => {
        setHistory(records);
        setLoading(false);
      },
      error => {
        console.error('Could not load check-ins:', error);
        setLoading(false);
      },
    );
    return unsubscribe;
  }, [user]);

  const today = dayKey();
  const todayVisit = history.find(c => c.day === today) ?? null;
  const checkedInToday = !!todayVisit;
  const active = isActiveVisit(todayVisit);
  const streak = calculateStreak(history);
  const thisWeek = countThisWeek(history);

  const handleCheckOut = async () => {
    if (!user) return;
    setSubmitting(true);
    try {
      const { closed, checkIn: record } = await recordCheckOut(user.id);
      if (Platform.OS !== 'web') {
        await Haptics.notificationAsync(
          closed
            ? Haptics.NotificationFeedbackType.Success
            : Haptics.NotificationFeedbackType.Warning,
        );
      }
      setFeedback(
        closed
          ? {
              tone: 'ok',
              text: `Checked out after ${record?.durationMinutes ?? 0} minutes. Nice work.`,
            }
          : { tone: 'info', text: 'You are not currently checked in.' },
      );
    } catch (error: any) {
      console.error('Check-out failed:', error);
      setFeedback({ tone: 'error', text: error?.message || 'Check-out failed. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  const submit = useCallback(
    async (method: 'qr' | 'manual', location?: string) => {
      if (!user) return;
      setSubmitting(true);
      try {
        const { created } = await recordCheckIn(user.id, method, location);
        if (Platform.OS !== 'web') {
          await Haptics.notificationAsync(
            created
              ? Haptics.NotificationFeedbackType.Success
              : Haptics.NotificationFeedbackType.Warning,
          );
        }
        setFeedback(
          created
            ? { tone: 'ok', text: "You're checked in. Have a great session." }
            : { tone: 'info', text: 'You already checked in today.' },
        );
      } catch (error: any) {
        console.error('Check-in failed:', error);
        setFeedback({
          tone: 'error',
          text: error?.message || 'Check-in failed. Please try again.',
        });
      } finally {
        setSubmitting(false);
      }
    },
    [user],
  );

  const handleScan = useCallback(
    ({ data }: { data: string }) => {
      if (scanLock.current) return;
      scanLock.current = true;

      const location = parseCheckInQr(data);
      setScannerOpen(false);

      if (location && !isKnownLocation(location, useContentStore.getState().config.checkInLocations)) {
        setFeedback({ tone: 'error', text: "That code isn't one of the studio's check-in points. Scan the code at the front desk." });
        setTimeout(() => { scanLock.current = false; }, 800);
        return;
      }

      if (!location) {
        setFeedback({ tone: 'error', text: "That doesn't look like a PowerHouse check-in code." });
        // Short cooldown so a bad code can be retried without reopening twice.
        setTimeout(() => { scanLock.current = false; }, 800);
        return;
      }

      void submit('qr', location).finally(() => {
        setTimeout(() => { scanLock.current = false; }, 800);
      });
    },
    [submit],
  );

  const openScanner = async () => {
    setFeedback(null);

    if (Platform.OS === 'web') {
      setFeedback({
        tone: 'info',
        text: 'Scanning needs the mobile app. Use manual check-in here.',
      });
      return;
    }

    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        setFeedback({
          tone: 'error',
          text: 'Camera access is needed to scan the gym code. You can still check in manually.',
        });
        return;
      }
    }

    scanLock.current = false;
    setScannerOpen(true);
  };

  if (!user) return null;

  return (
    <Screen>
      <ScreenHeader title="Check in" subtitle="Scan the code at the front desk" />

      {/* Today */}
      <Animated.View entering={FadeInUp.delay(60).springify()}>
        <Card
          style={[
            styles.todayCard,
            checkedInToday && { borderColor: 'rgba(34,197,94,0.45)', backgroundColor: Colors.activeBg },
          ]}
        >
          <IconChip
            name={checkedInToday ? 'check-circle' : 'qrcode-scan'}
            background={checkedInToday ? 'rgba(34,197,94,0.15)' : Colors.accentSoft}
            color={checkedInToday ? Colors.activeText : Colors.accent}
            size={52}
          />
          <View style={styles.todayText}>
            <ThemedText
              type="heading3"
              style={{ color: checkedInToday ? Colors.activeText : Colors.primary }}
            >
              {active ? 'You are in the gym' : checkedInToday ? 'Visit complete' : 'Not checked in yet'}
            </ThemedText>
            <ThemedText
              type="small"
              style={{ color: checkedInToday ? Colors.activeText : Colors.textMuted }}
            >
              {active
                ? `Since ${formatTime(todayVisit!)}`
                : todayVisit
                  ? `${todayVisit.durationMinutes ?? 0} min in the gym`
                  : 'Scan the gym code when you arrive'}
            </ThemedText>
          </View>
        </Card>
      </Animated.View>

      {feedback ? (
        <Animated.View
          entering={FadeInDown.springify()}
          style={[
            styles.feedback,
            feedback.tone === 'ok' && styles.feedbackOk,
            feedback.tone === 'error' && styles.feedbackError,
          ]}
          accessibilityLiveRegion="polite"
        >
          <MaterialCommunityIcons
            name={
              feedback.tone === 'ok'
                ? 'check-circle-outline'
                : feedback.tone === 'error'
                  ? 'alert-circle-outline'
                  : 'information-outline'
            }
            size={17}
            color={
              feedback.tone === 'ok'
                ? Colors.activeText
                : feedback.tone === 'error'
                  ? Colors.expiredRed
                  : Colors.primary
            }
          />
          <ThemedText type="small" style={styles.feedbackText}>{feedback.text}</ThemedText>
        </Animated.View>
      ) : null}

      <Animated.View entering={FadeInUp.delay(120).springify()} style={styles.actions}>
        {active ? (
          <Button
            label="Check out"
            icon="logout"
            onPress={handleCheckOut}
            loading={submitting}
            accessibilityHint="Ends your gym visit and records how long you stayed"
          />
        ) : (
          <>
            <Button
              label={checkedInToday ? 'Scan again' : 'Scan gym code'}
              icon="qrcode-scan"
              onPress={openScanner}
              loading={submitting}
              disabled={checkedInToday}
              accessibilityHint="Opens the camera to scan the check-in code"
            />
            <Button
              label="Check in manually"
              variant="secondary"
              onPress={() => submit('manual')}
              disabled={submitting || checkedInToday}
              accessibilityHint="Records a check-in without scanning"
            />
          </>
        )}
      </Animated.View>

      {/* Stats */}
      <Animated.View entering={FadeInUp.delay(180).springify()}>
        <Card style={styles.statsCard}>
          <View style={styles.stat}>
            <ThemedText type="heading1" style={{ color: Colors.primary }}>{streak}</ThemedText>
            <ThemedText type="label" style={{ color: Colors.textMuted }}>Day streak</ThemedText>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <ThemedText type="heading1" style={{ color: Colors.primary }}>{thisWeek}</ThemedText>
            <ThemedText type="label" style={{ color: Colors.textMuted }}>This week</ThemedText>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <ThemedText type="heading1" style={{ color: Colors.primary }}>{history.length}</ThemedText>
            <ThemedText type="label" style={{ color: Colors.textMuted }}>Recent</ThemedText>
          </View>
        </Card>
      </Animated.View>

      {/* History */}
      <ThemedText type="subtitle" style={styles.sectionTitle}>Recent visits</ThemedText>

      {loading ? (
        <>
          <Skeleton height={56} radius={Layout.radius.md} />
          <Skeleton height={56} radius={Layout.radius.md} style={{ marginTop: Spacing.sm }} />
        </>
      ) : history.length === 0 ? (
        <EmptyState
          image={EMPTY_STATE_IMAGES.checkIns}
          icon="calendar-check-outline"
          title="No visits recorded yet"
          message="Check in when you arrive and your attendance will show up here."
        />
      ) : (
        history.map(entry => (
          <View key={entry.id} style={styles.historyRow}>
            <IconChip
              name={entry.method === 'qr' ? 'qrcode' : 'gesture-tap'}
              background={Colors.primarySoft}
              color={Colors.textMuted}
              size={36}
            />
            <View style={styles.historyText}>
              <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
                {formatDay(entry.day)}
              </ThemedText>
              <ThemedText type="caption" style={{ color: Colors.textMuted }}>
                {entry.checkOutAt
                  ? `${formatTime(entry)} – ${formatTime({ timestamp: entry.checkOutAt } as CheckIn)} · ${entry.durationMinutes ?? 0} min`
                  : `${formatTime(entry)} · still in`}
                {entry.location ? ` · ${entry.location}` : ''}
              </ThemedText>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              {entry.day === today ? <Badge label="Today" tone="success" /> : null}
              {entry.verified ? <Badge label="Verified" tone="accent" /> : null}
            </View>
          </View>
        ))
      )}

      {/* Scanner */}
      <Modal visible={scannerOpen} animationType="slide" onRequestClose={() => setScannerOpen(false)}>
        <View style={styles.scannerRoot}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleScan}
          />

          {/* Reticle */}
          <View style={styles.scannerOverlay} pointerEvents="none">
            <View style={styles.reticle} />
            <ThemedText type="body" style={styles.scannerHint}>
              Point at the PowerHouse code at the front desk
            </ThemedText>
          </View>

          <Pressable
            onPress={() => setScannerOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close scanner"
            style={styles.scannerClose}
          >
            <MaterialCommunityIcons name="close" size={26} color={Colors.onBrand} />
          </Pressable>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  todayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.lg,
  },
  todayText: {
    flex: 1,
    gap: 2,
  },
  feedback: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Layout.radius.md,
    backgroundColor: Colors.primarySoft,
    marginBottom: Spacing.lg,
  },
  feedbackOk: {
    backgroundColor: Colors.activeBg,
  },
  feedbackError: {
    backgroundColor: Colors.expiredBg,
  },
  feedbackText: {
    flex: 1,
    color: Colors.primary,
  },
  actions: {
    gap: Spacing.sm,
    marginBottom: Spacing.xl,
  },
  statsCard: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statDivider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: Colors.border,
    marginHorizontal: Spacing.sm,
  },
  sectionTitle: {
    color: Colors.primary,
    marginTop: Spacing.xl,
    marginBottom: Spacing.md,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderRadius: Layout.radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.sm,
  },
  historyText: {
    flex: 1,
    gap: 1,
  },
  scannerRoot: {
    flex: 1,
    backgroundColor: '#000',
  },
  scannerOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xl,
  },
  reticle: {
    width: 240,
    height: 240,
    borderRadius: Layout.radius.xl,
    borderWidth: 3,
    borderColor: Colors.onBrand,
    backgroundColor: 'transparent',
  },
  scannerHint: {
    color: Colors.onBrand,
    textAlign: 'center',
    paddingHorizontal: Spacing.xl,
  },
  scannerClose: {
    position: 'absolute',
    top: 48,
    right: Spacing.lg,
    width: 44,
    height: 44,
    borderRadius: Layout.radius.full,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Elevation.md,
  },
}));
