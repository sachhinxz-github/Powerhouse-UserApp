import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { ThemedText } from '@/components/themed-text';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md';

type ButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  fullWidth?: boolean;
  style?: ViewStyle;
  accessibilityHint?: string;
};

const VARIANTS: Record<ButtonVariant, { bg: string; fg: string; border: string }> = themed(() => ({
  primary: { bg: Colors.primary, fg: Colors.surface, border: 'transparent' },
  secondary: { bg: Colors.surface, fg: Colors.primary, border: Colors.border },
  ghost: { bg: 'transparent', fg: Colors.accent, border: 'transparent' },
  danger: { bg: 'rgba(239,68,68,0.06)', fg: Colors.expiredRed, border: 'rgba(239,68,68,0.25)' },
}));

/**
 * Shared button. Every instance gets a pressed state, a disabled state, a
 * spinner that preserves the button's width, and a real accessibility role -
 * the hand-rolled Pressables it replaces had none of those consistently.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  fullWidth = true,
  style,
  accessibilityHint,
}: ButtonProps) {
  const tone = VARIANTS[variant];
  const isInactive = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isInactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isInactive, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        size === 'sm' ? styles.sizeSm : styles.sizeMd,
        {
          backgroundColor: tone.bg,
          borderColor: tone.border,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
        },
        variant === 'primary' && !isInactive && Elevation.sm,
        pressed && styles.pressed,
        isInactive && styles.inactive,
        style,
      ]}
    >
      {/* Keep the label mounted while loading so the button does not resize. */}
      <View style={[styles.content, loading && styles.hidden]}>
        {icon ? <MaterialCommunityIcons name={icon} size={18} color={tone.fg} /> : null}
        <ThemedText type={size === 'sm' ? 'smallBold' : 'heading3'} style={{ color: tone.fg }}>
          {label}
        </ThemedText>
      </View>
      {loading ? (
        <View style={styles.spinner}>
          <ActivityIndicator size="small" color={tone.fg} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  base: {
    borderRadius: Layout.radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeMd: {
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    minHeight: 48,
  },
  sizeSm: {
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    minHeight: 36,
    borderRadius: Layout.radius.full,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  hidden: {
    opacity: 0,
  },
  spinner: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.985 }],
  },
  inactive: {
    opacity: 0.5,
  },
}));
