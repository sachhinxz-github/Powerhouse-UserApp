import { Pressable, StyleSheet, Text } from 'react-native';

import { Colors, Layout, Spacing, themed } from '@/constants/theme';

type ChipProps = {
  label: string;
  selected?: boolean;
  onPress: () => void;
  /** Optional leading emoji, e.g. a category glyph. */
  emoji?: string;
};

/** Toggleable filter pill. */
export function Chip({ label, selected = false, onPress, emoji }: ChipProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.chipSelected,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.label, selected && styles.labelSelected]}>
        {emoji ? `${emoji}  ` : ''}
        {label}
      </Text>
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Layout.radius.full,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  chipSelected: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.primary,
  },
  labelSelected: {
    color: Colors.textOnDark,
  },
  pressed: {
    opacity: 0.8,
  },
}));
