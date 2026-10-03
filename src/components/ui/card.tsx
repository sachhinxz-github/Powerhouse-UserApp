import { View, type ViewProps, StyleSheet } from 'react-native';

import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';

type CardProps = ViewProps & {
  /** Visual weight. `flat` keeps the border but drops the shadow. */
  elevation?: 'flat' | 'sm' | 'md' | 'lg';
  padded?: boolean;
};

/** The standard surface panel: white, hairline border, consistent radius. */
export function Card({ elevation = 'sm', padded = true, style, ...rest }: CardProps) {
  return (
    <View
      style={[
        styles.card,
        padded && styles.padded,
        elevation !== 'flat' && Elevation[elevation],
        style,
      ]}
      {...rest}
    />
  );
}

const styles = themed(() => StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Layout.radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  padded: {
    padding: Spacing.lg,
  },
}));
