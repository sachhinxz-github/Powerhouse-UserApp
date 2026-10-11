import React from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';

import { ProgramCard } from '@/components/turf/turf-sections';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Spacing } from '@/constants/theme';
import { featureOn } from '@/services/turf';
import { useTurfStore } from '@/store/turfStore';

export default function CoachingListScreen() {
  const router = useRouter();
  const programs = useTurfStore(s => s.programs);
  const ui = useTurfStore(s => s.ui);
  const visible = featureOn(ui, 'coaching') ? programs : [];

  return (
    <Screen>
      <ScreenHeader title="Coaching" />
      {visible.length === 0 ? (
        <EmptyState icon="whistle-outline" title="No coaching programs right now" message="New programs will appear here." />
      ) : (
        <View style={{ gap: Spacing.md }}>
          {visible.map(p => (
            <ProgramCard key={p.id} program={p} onPress={() => router.push(`/turf/coaching/${p.id}` as Href)} />
          ))}
        </View>
      )}
    </Screen>
  );
}
