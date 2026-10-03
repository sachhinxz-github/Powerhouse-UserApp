import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';

/**
 * Back button + centred title, as used by every pushed screen. Previously each
 * screen re-declared this with a bare `<View style={{ width: 28 }} />` spacer
 * and no accessibility role on the back control.
 */
export function ScreenHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  /** Optional action in the top-right, e.g. a favourite toggle. Same size as the back button. */
  right?: React.ReactNode;
}) {
  const router = useRouter();

  return (
    <View style={styles.header}>
      <Pressable
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        hitSlop={12}
        style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
      >
        <MaterialCommunityIcons name="arrow-left" size={24} color={Colors.primary} />
      </Pressable>

      <View style={styles.titleBlock}>
        <ThemedText type="heading2" style={styles.title} numberOfLines={1}>
          {title}
        </ThemedText>
        {subtitle ? (
          <ThemedText type="caption" style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </ThemedText>
        ) : null}
      </View>

      {/* Balances the back button so the title stays optically centred. */}
      <View style={styles.spacer}>{right}</View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: Layout.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pressed: {
    opacity: 0.6,
  },
  titleBlock: {
    flex: 1,
    alignItems: 'center',
  },
  title: {
    color: Colors.primary,
  },
  subtitle: {
    color: Colors.textMuted,
    marginTop: 2,
  },
  spacer: {
    width: 40,
  },
}));
