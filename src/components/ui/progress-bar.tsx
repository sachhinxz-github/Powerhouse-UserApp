import { View, StyleSheet } from 'react-native';

import { Colors, Layout, themed } from '@/constants/theme';

type ProgressBarProps = {
  /** 0..1. Values outside the range are clamped. */
  value: number;
  color?: string;
  height?: number;
  /** Describes what the bar measures, for screen readers. */
  accessibilityLabel?: string;
};

/** Thin capacity/progress track, e.g. seats taken in a class. */
export function ProgressBar({
  value,
  color = Colors.accent,
  height = 6,
  accessibilityLabel,
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={[styles.track, { height, borderRadius: height / 2 }]}
    >
      <View
        style={{
          width: `${clamped * 100}%`,
          height: '100%',
          backgroundColor: color,
          borderRadius: height / 2,
        }}
      />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  track: {
    width: '100%',
    backgroundColor: Colors.primarySoft,
    overflow: 'hidden',
    borderRadius: Layout.radius.full,
  },
}));
