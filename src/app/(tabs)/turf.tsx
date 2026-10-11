import React from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { TurfSectionView } from '@/components/turf/turf-sections';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Spacing } from '@/constants/theme';
import { isTurfVisible, visibleSections } from '@/services/turf';
import { useTurfStore } from '@/store/turfStore';

/**
 * Sports Zone home. Nothing here is fixed: staff pick the sections, their order,
 * titles and buttons in the admin app (Sports Zone -> Home screen), and every
 * section reads its content live from Firestore.
 */
export default function TurfScreen() {
  const content = useTurfStore();

  if (!content.loaded) {
    return (
      <Screen withTabInset>
        <View style={{ gap: Spacing.lg }}>
          <Skeleton height={230} radius={22} />
          <Skeleton height={90} radius={16} />
          <Skeleton height={160} radius={16} />
        </View>
      </Screen>
    );
  }

  if (!isTurfVisible(content)) {
    return (
      <Screen withTabInset>
        <EmptyState icon="soccer-field" title="Nothing here yet" message="The sports zone has not been set up in the app yet. Check back soon." />
      </Screen>
    );
  }

  return (
    <Screen withTabInset>
      <View style={{ gap: Spacing.xl }}>
        {visibleSections(content).map((section, i) => (
          <Animated.View key={section.id} entering={FadeInDown.delay(Math.min(i, 6) * 60).springify()}>
            <TurfSectionView section={section} />
          </Animated.View>
        ))}
      </View>
    </Screen>
  );
}
