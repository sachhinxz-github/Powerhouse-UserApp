import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';

type EmptyStateProps = {
  icon?: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'neutral' | 'error';
  /** Optional illustration shown above the icon, so a blank screen still feels designed. */
  image?: string;
};

/** Illustrated empty/error placeholder, replacing bare muted paragraphs. */
export function EmptyState({
  icon = 'inbox-outline',
  title,
  message,
  actionLabel,
  onAction,
  tone = 'neutral',
  image,
}: EmptyStateProps) {
  const accent = tone === 'error' ? Colors.expiredRed : Colors.accent;
  const wash = tone === 'error' ? Colors.expiredBg : Colors.accentSoft;

  return (
    <View style={styles.wrap}>
      {image ? (
        <Image
          source={{ uri: image }}
          style={styles.illustration}
          contentFit="cover"
          transition={400}
          cachePolicy="memory-disk"
          // Decorative - the title and message already say everything.
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : null}
      <View style={[styles.iconWrap, { backgroundColor: wash }]}>
        <MaterialCommunityIcons name={icon} size={32} color={accent} />
      </View>
      <ThemedText type="heading3" style={styles.title}>{title}</ThemedText>
      {message ? (
        <ThemedText type="body" style={styles.message}>{message}</ThemedText>
      ) : null}
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          onPress={onAction}
          variant="secondary"
          size="sm"
          fullWidth={false}
          style={{ marginTop: Spacing.lg }}
        />
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  wrap: {
    alignItems: 'center',
    paddingVertical: Spacing.xxl,
    paddingHorizontal: Spacing.lg,
  },
  illustration: {
    width: '100%',
    height: 150,
    borderRadius: Layout.radius.lg,
    marginBottom: Spacing.lg,
    opacity: 0.9,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: Layout.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.lg,
  },
  title: {
    color: Colors.primary,
    textAlign: 'center',
  },
  message: {
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: Spacing.xs,
    maxWidth: 320,
  },
}));
