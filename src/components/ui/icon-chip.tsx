import { View, StyleSheet, type ViewStyle } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { Colors, Layout, themed } from '@/constants/theme';

type IconChipProps = {
  name: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  /** Circle fill. */
  background?: string;
  /** Glyph colour. */
  color?: string;
  size?: number;
  style?: ViewStyle;
};

/** The rounded icon tile used in menu rows, cards, and list items. */
export function IconChip({
  name,
  background = Colors.accentSoft,
  color = Colors.primary,
  size = 40,
  style,
}: IconChipProps) {
  return (
    <View
      style={[
        styles.chip,
        { width: size, height: size, borderRadius: Layout.radius.md, backgroundColor: background },
        style,
      ]}
    >
      <MaterialCommunityIcons name={name} size={Math.round(size * 0.55)} color={color} />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  chip: {
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
