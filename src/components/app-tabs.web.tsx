import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  TabTriggerSlotProps,
  TabListProps,
} from 'expo-router/ui';
import { Pressable, View, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { Colors, Elevation, Layout, MaxContentWidth, Spacing, themed } from '@/constants/theme';
import { isTurfVisible } from '@/services/turf';
import { useTurfStore } from '@/store/turfStore';

const TABS = [
  { name: 'index', href: '/', label: 'Home', icon: 'home-variant-outline' },
  { name: 'workouts', href: '/workouts', label: 'Workouts', icon: 'dumbbell' },
  { name: 'turf', href: '/turf', label: 'Sports', icon: 'soccer' },
  { name: 'profile', href: '/profile', label: 'Profile', icon: 'account-outline' },
] as const;

export default function AppTabs() {
  const showTurf = useTurfStore(isTurfVisible);
  const turfTitle = useTurfStore(s => s.ui.tabTitle?.trim() || 'Sports');
  const tabs = TABS.filter(tab => tab.name !== 'turf' || showTurf);
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <CustomTabList>
          {tabs.map(tab => (
            <TabTrigger key={tab.name} name={tab.name} href={tab.href as any} asChild>
              <TabButton icon={tab.icon}>{tab.name === 'turf' ? turfTitle : tab.label}</TabButton>
            </TabTrigger>
          ))}
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = TabTriggerSlotProps & {
  icon?: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
};

export function TabButton({ children, isFocused, icon, ...props }: TabButtonProps) {
  const color = isFocused ? Colors.primary : Colors.textMuted;

  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: !!isFocused }}
      style={({ pressed }) => [styles.pressable, pressed && styles.pressed]}
    >
      <View style={[styles.tabButton, isFocused && styles.tabButtonActive]}>
        {icon ? <MaterialCommunityIcons name={icon} size={17} color={color} /> : null}
        <Text style={[styles.tabLabel, { color, fontWeight: isFocused ? '700' : '500' }]}>
          {children}
        </Text>
      </View>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  // Four tabs do not fit beside the brand name on a phone-width browser.
  const { width } = useWindowDimensions();
  const compact = width < 560;
  return (
    <View {...props} style={styles.tabListContainer}>
      <View style={[styles.innerContainer, Elevation.lg]}>
        <View style={styles.brand}>
          <MaterialCommunityIcons name="dumbbell" size={18} color={Colors.accent} />
          {compact ? null : <Text style={styles.brandText}>PowerHouse</Text>}
        </View>
        <View style={styles.tabs}>{props.children}</View>
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  tabListContainer: {
    position: 'absolute',
    width: '100%',
    padding: Spacing.md,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  innerContainer: {
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Layout.radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    flexGrow: 1,
    gap: Spacing.sm,
    maxWidth: MaxContentWidth,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginRight: 'auto',
    paddingLeft: Spacing.sm,
  },
  brandText: {
    color: Colors.accent,
    fontWeight: '700',
    fontSize: 15,
    letterSpacing: -0.2,
  },
  tabs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  pressable: {
    borderRadius: Layout.radius.full,
  },
  pressed: {
    opacity: 0.7,
  },
  tabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Layout.radius.full,
  },
  tabButtonActive: {
    backgroundColor: Colors.background,
  },
  tabLabel: {
    fontSize: 14,
  },
}));
