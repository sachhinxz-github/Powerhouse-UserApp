import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, Pressable, Linking, Alert } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { IconChip } from '@/components/ui/icon-chip';
import { Chip } from '@/components/ui/chip';
import { useThemeStore } from '../../store/themeStore';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';

/** Studio contact details, from the PowerHouse price posters. */
const SUPPORT_PHONE = '+916380440860';
const SUPPORT_PHONE_DISPLAY = '63804 40860';
const STUDIO_NAME = 'PowerHouse Fitness Studio';
const STUDIO_ADDRESS = [
  'Star Majestic, Okkilipalayam Road',
  'Opposite Hydac, Chettipalayam',
  'Coimbatore 641201',
].join(', ');

export default function SettingsScreen() {
  const themePreference = useThemeStore(st => st.preference);
  const setThemePreference = useThemeStore(st => st.setPreference);
  const handleSupport = async () => {
    const url = `tel:${SUPPORT_PHONE}`;
    try {
      // Web and tablets without a dialer cannot open tel: links.
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        Alert.alert('Call the studio', `Reach us on ${SUPPORT_PHONE_DISPLAY}.`);
        return;
      }
      await Linking.openURL(url);
    } catch {
      Alert.alert('Call the studio', `Reach us on ${SUPPORT_PHONE_DISPLAY}.`);
    }
  };

  const handleDirections = async () => {
    // geo: is understood by every Android maps app; fall back to a web search.
    const query = encodeURIComponent(`${STUDIO_NAME}, ${STUDIO_ADDRESS}`);
    const geoUrl = `geo:0,0?q=${query}`;
    try {
      if (await Linking.canOpenURL(geoUrl)) {
        await Linking.openURL(geoUrl);
        return;
      }
      await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${query}`);
    } catch {
      Alert.alert(STUDIO_NAME, STUDIO_ADDRESS);
    }
  };

  return (
    <Screen>
      <ScreenHeader title="Settings" />

      <Animated.View entering={FadeInDown.delay(60).springify()} style={styles.section}>
        <ThemedText type="label" style={styles.sectionTitle}>App preferences</ThemedText>

        <View style={[styles.group, Elevation.sm]}>
          <Row
            icon="web"
            label="Language"
            value="English (US)"
            hint="Language selection is coming in a later update"
          />
          <View style={styles.divider} />
          <View style={styles.row}>
            <IconChip name="theme-light-dark" />
            <View style={styles.rowText}>
              <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>Appearance</ThemedText>
              <ThemedText type="caption" style={{ color: Colors.textMuted }}>
                {themePreference === 'system' ? 'Follows your phone' : themePreference === 'dark' ? 'Dark' : 'Light'}
              </ThemedText>
              <View style={styles.themeChips}>
                {(['system', 'light', 'dark'] as const).map(option => (
                  <Chip
                    key={option}
                    label={option === 'system' ? 'System' : option === 'light' ? 'Light' : 'Dark'}
                    selected={themePreference === option}
                    onPress={() => setThemePreference(option)}
                  />
                ))}
              </View>
            </View>
          </View>
        </View>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(120).springify()} style={styles.section}>
        <ThemedText type="label" style={styles.sectionTitle}>Studio</ThemedText>

        <View style={[styles.group, Elevation.sm]}>
          <Pressable
            onPress={handleSupport}
            accessibilityRole="button"
            accessibilityLabel={`Call the studio on ${SUPPORT_PHONE_DISPLAY}`}
            accessibilityHint="Opens your dialler to call the front desk"
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          >
            <IconChip
              name="phone-outline"
              background="rgba(34,197,94,0.12)"
              color={Colors.activeGreen}
            />
            <View style={styles.rowText}>
              <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
                Call or WhatsApp
              </ThemedText>
              <ThemedText type="caption" style={{ color: Colors.textMuted }}>
                {SUPPORT_PHONE_DISPLAY}
              </ThemedText>
            </View>
            <MaterialCommunityIcons name="phone" size={20} color={Colors.activeGreen} />
          </Pressable>

          <View style={styles.divider} />

          <Pressable
            onPress={handleDirections}
            accessibilityRole="button"
            accessibilityLabel={`Directions to ${STUDIO_NAME}`}
            accessibilityHint="Opens the studio address in your maps app"
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          >
            <IconChip
              name="map-marker-outline"
              background={Colors.accentSoft}
              color={Colors.accent}
            />
            <View style={styles.rowText}>
              <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
                {STUDIO_NAME}
              </ThemedText>
              <ThemedText type="caption" style={{ color: Colors.textMuted }}>
                {STUDIO_ADDRESS}
              </ThemedText>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={20} color={Colors.textMuted} />
          </Pressable>
        </View>
      </Animated.View>

      <ThemedText type="caption" style={styles.version}>
        {STUDIO_NAME}
      </ThemedText>
      <ThemedText type="caption" style={styles.version}>
        Build | Train | Transform · version 1.0.0
      </ThemedText>
    </Screen>
  );
}

/** Static settings row for options that are not yet configurable. */
function Row({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      accessibilityHint={hint}
      style={styles.row}
    >
      <IconChip name={icon} />
      <View style={styles.rowText}>
        <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>{label}</ThemedText>
        <ThemedText type="caption" style={{ color: Colors.textMuted }}>{value}</ThemedText>
      </View>
    </View>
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
  rowPressed: {
    backgroundColor: Colors.background,
  },
  themeChips: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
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
  version: {
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: Spacing.md,
  },
}));
