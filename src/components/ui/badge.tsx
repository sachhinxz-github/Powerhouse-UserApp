import { View, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const TONES: Record<BadgeTone, { bg: string; fg: string }> = themed(() => ({
  neutral: { bg: Colors.primarySoft, fg: Colors.primary },
  accent: { bg: Colors.accentSoft, fg: Colors.accent },
  success: { bg: Colors.activeBg, fg: Colors.activeText },
  warning: { bg: Colors.expiringBg, fg: Colors.expiringText },
  danger: { bg: Colors.expiredBg, fg: Colors.expiredText },
}));

/** Compact status pill, e.g. workout intensity or class availability. */
export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const { bg, fg } = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <ThemedText type="label" style={{ color: fg }}>{label}</ThemedText>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  badge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Layout.radius.full,
    alignSelf: 'flex-start',
  },
}));
