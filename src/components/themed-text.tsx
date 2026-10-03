import { Platform, StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, ThemeColor, Typography, themed } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextType = keyof typeof Typography | 'link' | 'linkPrimary' | 'code';

export type ThemedTextProps = TextProps & {
  type?: ThemedTextType;
  themeColor?: ThemeColor;
};

/**
 * All sizing comes from the single `Typography` ramp in constants/theme, so a
 * new variant is added in one place rather than duplicated as a local style.
 */
export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const variant = type in Typography ? Typography[type as keyof typeof Typography] : undefined;

  return (
    <Text
      style={[
        { color: theme[themeColor ?? 'textPrimary'] },
        variant,
        type === 'label' && styles.label,
        type === 'link' && styles.link,
        type === 'linkPrimary' && styles.linkPrimary,
        type === 'code' && styles.code,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = themed(() => StyleSheet.create({
  // Form labels read as small caps, which separates them from the value below.
  label: {
    textTransform: 'uppercase',
  },
  link: {
    fontSize: 15,
    lineHeight: 22,
  },
  linkPrimary: {
    fontSize: 15,
    lineHeight: 22,
    color: '#3c87f7',
  },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: '700' as const }) ?? '500',
    fontSize: 12,
  },
}));
