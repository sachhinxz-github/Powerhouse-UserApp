import { useEffect } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  Easing,
} from 'react-native-reanimated';

import { Colors, Layout, Spacing, themed } from '@/constants/theme';

/**
 * Pulsing placeholder. Shown while content loads instead of a bare spinner, so
 * the screen keeps its shape and does not jump when data arrives.
 */
export function Skeleton({
  width = '100%',
  height = 16,
  radius = Layout.radius.sm,
  style,
}: {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
  style?: ViewStyle;
}) {
  const pulse = useSharedValue(0.4);

  useEffect(() => {
    pulse.value = withRepeat(
      withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [pulse]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { width, height, borderRadius: radius, backgroundColor: Colors.skeleton },
        animatedStyle,
        style,
      ]}
    />
  );
}

/** Placeholder shaped like the list rows used on Workouts and Book. */
export function SkeletonRow() {
  return (
    <View style={styles.row}>
      <Skeleton width={48} height={48} radius={Layout.radius.md} />
      <View style={styles.rowBody}>
        <Skeleton width="60%" height={15} />
        <Skeleton width="38%" height={12} style={{ marginTop: Spacing.sm }} />
      </View>
    </View>
  );
}

/** Renders `count` skeleton rows. */
export function SkeletonList({ count = 4 }: { count?: number }) {
  return (
    <View accessibilityLabel="Loading" accessible>
      {Array.from({ length: count }, (_, i) => <SkeletonRow key={i} />)}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Layout.radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  rowBody: {
    flex: 1,
    marginLeft: Spacing.md,
  },
}));
