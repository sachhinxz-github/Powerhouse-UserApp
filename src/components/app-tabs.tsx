import { MaterialCommunityIcons } from '@expo/vector-icons';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { Colors } from '@/constants/theme';
import { isTurfVisible } from '@/services/turf';
import { useTurfStore } from '@/store/turfStore';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

/** Outline icon when idle, filled when selected; tinted by the tab bar. */
const icon = (idle: IconName, selected: IconName) => ({
  default: <NativeTabs.Trigger.VectorIcon family={MaterialCommunityIcons} name={idle} />,
  selected: <NativeTabs.Trigger.VectorIcon family={MaterialCommunityIcons} name={selected} />,
});

export default function AppTabs() {
  // The Sports tab appears once staff publish the Sports Zone in the admin app.
  const showTurf = useTurfStore(isTurfVisible);
  const turfTitle = useTurfStore(s => s.ui.tabTitle?.trim() || 'Sports');
  return (
    <NativeTabs
      backgroundColor={Colors.surface}
      indicatorColor={Colors.accentSoft}
      iconColor={{ default: Colors.textMuted, selected: Colors.accent }}
      labelStyle={{ default: { color: Colors.textMuted }, selected: { color: Colors.accent } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={icon('home-variant-outline', 'home-variant')} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="workouts">
        <NativeTabs.Trigger.Label>Workouts</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={icon('dumbbell', 'dumbbell')} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="turf" hidden={!showTurf}>
        <NativeTabs.Trigger.Label>{turfTitle}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={icon('soccer-field', 'soccer')} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={icon('account-outline', 'account')} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
