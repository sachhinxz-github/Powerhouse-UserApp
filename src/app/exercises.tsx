import { useMemo, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Link } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { TextField } from '@/components/ui/text-field';
import { EmptyState } from '@/components/ui/empty-state';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';
import { CATEGORY_META, WORKOUT_CATEGORIES } from '@/constants/workout-types';
import { useContentStore } from '@/store/contentStore';

/** Searchable reference of every built-in exercise, grouped by category. */
export default function ExerciseLibraryScreen() {
  const library = useContentStore(s => s.exercises);
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = library.filter(
      e =>
        !q ||
        [e.name, ...(e.aliases ?? []), ...e.muscles, ...e.equipment].some(t => t.toLowerCase().includes(q)),
    );
    return WORKOUT_CATEGORIES.map(category => ({
      category,
      items: matches.filter(e => e.category === category).sort((a, b) => a.name.localeCompare(b.name)),
    })).filter(g => g.items.length > 0);
  }, [query, library]);

  return (
    <Screen keyboardShouldPersistTaps="handled">
      <ScreenHeader title="Exercise library" subtitle={`${library.length} moves with how-to guides`} />

      <TextField
        icon="magnify"
        placeholder="Search by name, muscle or equipment"
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        accessibilityLabel="Search exercises"
      />

      {groups.length === 0 ? (
        <EmptyState icon="magnify-close" title="No matches" message="Try a different name or muscle group." />
      ) : (
        groups.map(group => (
          <View key={group.category} style={styles.group}>
            <ThemedText type="label" style={styles.groupTitle}>
              {CATEGORY_META[group.category].emoji}  {CATEGORY_META[group.category].label.toUpperCase()}
            </ThemedText>
            {group.items.map(item => (
              <Link key={item.id} href={`/exercise/${item.id}` as any} asChild>
                <Pressable
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
                >
                  <View style={{ flex: 1 }}>
                    <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>{item.name}</ThemedText>
                    <ThemedText type="caption" style={{ color: Colors.textMuted }} numberOfLines={1}>
                      {item.muscles.join(' · ')}
                    </ThemedText>
                  </View>
                  <MaterialCommunityIcons name="chevron-right" size={20} color={Colors.textMuted} />
                </Pressable>
              </Link>
            ))}
          </View>
        ))
      )}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  group: {
    marginBottom: Spacing.lg,
  },
  groupTitle: {
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
    marginLeft: Spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderRadius: Layout.radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.sm,
  },
}));
