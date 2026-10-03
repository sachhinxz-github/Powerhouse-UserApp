import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, Switch, Alert, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Button } from '@/components/ui/button';
import { IconChip } from '@/components/ui/icon-chip';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { useUserStore } from '../../store/userStore';
import { registerForPush, sendTestNotification } from '../../services/push';
import { ReminderSettings } from '@/components/reminder-settings';

type ToggleRowProps = {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  tint: string;
  iconColor: string;
  label: string;
  description: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
};

function ToggleRow({
  icon,
  tint,
  iconColor,
  label,
  description,
  value,
  onValueChange,
}: ToggleRowProps) {
  return (
    <View style={styles.row}>
      <IconChip name={icon} background={tint} color={iconColor} />
      <View style={styles.rowText}>
        <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>{label}</ThemedText>
        <ThemedText type="caption" style={{ color: Colors.textMuted }}>{description}</ThemedText>
      </View>
      <Switch
        trackColor={{ false: Colors.border, true: Colors.accent }}
        thumbColor={Colors.surface}
        ios_backgroundColor={Colors.border}
        onValueChange={onValueChange}
        value={value}
        accessibilityLabel={label}
        accessibilityHint={description}
      />
    </View>
  );
}

export default function NotificationsScreen() {
  const router = useRouter();
  const { user, updateUser } = useUserStore();

  // Persisted preferences
  const [promotions, setPromotions] = useState(user?.notificationPreferences?.promotions ?? false);
  const [workoutSummaries, setWorkoutSummaries] = useState(user?.notificationPreferences?.workoutSummaries ?? true);

  // Delivery channels, now persisted alongside the content preferences.
  const [pushEnabled, setPushEnabled] = useState(user?.notificationChannels?.push ?? true);
  const [emailEnabled, setEmailEnabled] = useState(user?.notificationChannels?.email ?? true);
  const [smsEnabled, setSmsEnabled] = useState(user?.notificationChannels?.sms ?? false);

  const [saving, setSaving] = useState(false);
  const [pushToken, setPushToken] = useState<string | null>(user?.pushToken ?? null);
  const [pushBusy, setPushBusy] = useState(false);

  /**
   * Turning push on asks the OS for permission and captures a token. Without a
   * token the toggle would be cosmetic, so a refusal switches it back off.
   */
  const handlePushToggle = async (next: boolean) => {
    if (!next) {
      setPushEnabled(false);
      return;
    }

    setPushBusy(true);
    try {
      const result = await registerForPush();

      if (result.status === 'granted') {
        setPushToken(result.token);
        setPushEnabled(true);
        return;
      }

      setPushEnabled(false);
      Alert.alert(
        result.status === 'denied' ? 'Permission needed' : 'Not available here',
        result.status === 'denied'
          ? 'Enable notifications for PowerHouse in your device settings to get class reminders.'
          : result.reason,
      );
    } catch (error: any) {
      setPushEnabled(false);
      Alert.alert('Could not enable push', error?.message || 'Please try again.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateUser({
        notificationPreferences: {
          promotions,
          workoutSummaries,
        },
        notificationChannels: {
          push: pushEnabled,
          email: emailEnabled,
          sms: smsEnabled,
        },
        // Clearing the token when push is off stops the server sending to a
        // device the member has opted out on.
        pushToken: pushEnabled ? pushToken : null,
      });
      router.back();
    } catch (error: any) {
      // Stay on the screen so the member can retry rather than navigating
      // back believing the preferences were saved.
      Alert.alert(
        'Could not save preferences',
        error?.message || 'Please check your connection and try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <ScreenHeader title="Notifications" />

      <Animated.View entering={FadeInDown.delay(60).springify()} style={styles.section}>
        <ThemedText type="label" style={styles.sectionTitle}>Delivery methods</ThemedText>

        <View style={[styles.group, Elevation.sm]}>
          <ToggleRow
            icon="bell-ring-outline"
            tint={Colors.infoSoft}
            iconColor={Colors.info}
            label="Push notifications"
            description={pushBusy ? 'Requesting permission...' : 'Get alerts on your device'}
            value={pushEnabled}
            onValueChange={handlePushToggle}
          />
          <View style={styles.divider} />
          <ToggleRow
            icon="email-outline"
            tint={Colors.infoSoft}
            iconColor={Colors.info}
            label="Email notifications"
            description="Updates sent to your inbox"
            value={emailEnabled}
            onValueChange={setEmailEnabled}
          />
          <View style={styles.divider} />
          <ToggleRow
            icon="message-text-outline"
            tint={Colors.infoSoft}
            iconColor={Colors.info}
            label="SMS alerts"
            description="Important updates via text"
            value={smsEnabled}
            onValueChange={setSmsEnabled}
          />
        </View>

        {pushEnabled && pushToken ? (
          <Pressable
            onPress={() => void sendTestNotification()}
            accessibilityRole="button"
            accessibilityLabel="Send a test notification"
            style={styles.testRow}
          >
            <MaterialCommunityIcons name="send-outline" size={15} color={Colors.accent} />
            <ThemedText type="caption" style={{ color: Colors.accent }}>
              Send a test notification
            </ThemedText>
          </Pressable>
        ) : null}

        <ThemedText type="caption" style={styles.note}>
Delivery channels are saved to your account. Push needs a development build.
        </ThemedText>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(120).springify()} style={styles.section}>
        <ThemedText type="label" style={styles.sectionTitle}>What we notify you about</ThemedText>

        <View style={[styles.group, Elevation.sm]}>
          <ToggleRow
            icon="chart-box-outline"
            tint={Colors.accentSoft}
            iconColor={Colors.accent}
            label="Workout summaries"
            description="Weekly progress reports"
            value={workoutSummaries}
            onValueChange={setWorkoutSummaries}
          />
          <View style={styles.divider} />
          <ToggleRow
            icon="tag-outline"
            tint={Colors.accentSoft}
            iconColor={Colors.accent}
            label="Promotions and offers"
            description="Discounts and gym updates"
            value={promotions}
            onValueChange={setPromotions}
          />
        </View>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(150).springify()} style={styles.section}>
        <ThemedText type="label" style={styles.sectionTitle}>Training</ThemedText>
        <ReminderSettings />
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(180).springify()}>
        <Button
          label="Save preferences"
          onPress={handleSave}
          loading={saving}
          accessibilityHint="Saves your notification choices"
        />
      </Animated.View>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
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
    marginLeft: 40 + Spacing.lg + Spacing.md,
  },
  note: {
    color: Colors.textMuted,
    marginTop: Spacing.sm,
    marginLeft: Spacing.xs,
  },
  testRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.md,
    marginLeft: Spacing.xs,
  },
}));
