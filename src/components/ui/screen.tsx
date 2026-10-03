import { StyleSheet, View, ScrollView, type ScrollViewProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';

import { BottomTabInset, Colors, MaxContentWidth, Spacing, themed } from '@/constants/theme';

/** The brand background wash, previously repeated literal-by-literal per screen. */
export const screenGradient = () => [Colors.background, Colors.screenMid, '#E491C922'] as const;

type ScreenProps = ScrollViewProps & {
  children: React.ReactNode;
  /** Adds bottom padding clearing the tab bar. Off for pushed/detail screens. */
  withTabInset?: boolean;
  /** Set false for screens that manage their own scrolling. */
  scroll?: boolean;
};

/**
 * Standard screen frame: gradient wash, safe area, centred max-width column,
 * and consistent horizontal padding.
 */
export function Screen({
  children,
  withTabInset = false,
  scroll = true,
  contentContainerStyle,
  ...rest
}: ScreenProps) {
  const body = <View style={styles.column}>{children}</View>;

  return (
    <LinearGradient colors={screenGradient()} style={styles.fill}>
      <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
        {scroll ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.content,
              { paddingBottom: (withTabInset ? BottomTabInset : 0) + Spacing.xxl },
              contentContainerStyle,
            ]}
            {...rest}
          >
            {body}
          </ScrollView>
        ) : (
          <View style={[styles.content, styles.fill]}>{body}</View>
        )}
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = themed(() => StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingTop: Spacing.lg,
  },
  column: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.lg,
  },
}));
