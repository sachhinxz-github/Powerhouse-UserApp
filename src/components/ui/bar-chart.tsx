import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing, themed } from '@/constants/theme';

export interface BarDatum {
  key: string;
  /** Short axis label, e.g. "28 Sep". */
  label: string;
  value: number;
  /** Full description for screen readers and the tap readout. */
  description?: string;
}

type BarChartProps = {
  data: BarDatum[];
  formatValue: (value: number) => string;
  height?: number;
  /** Show every nth axis label so dense charts stay legible. */
  labelEvery?: number;
};

/**
 * Single-series vertical bar chart. One hue (the brand accent), so no legend is
 * needed: the section title names the series. Values are read by tapping a
 * bar, the touch equivalent of a hover tooltip; the latest bar is selected by
 * default so the current value is always visible.
 */
export function BarChart({ data, formatValue, height = 140, labelEvery = 1 }: BarChartProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const active = selected ?? data.length - 1;
  const max = Math.max(...data.map(d => d.value), 0);
  const current = data[active];

  return (
    <View>
      <View style={styles.readout} accessibilityLiveRegion="polite">
        <ThemedText type="heading2" style={{ color: Colors.primary }}>
          {current ? formatValue(current.value) : '-'}
        </ThemedText>
        <ThemedText type="caption" style={{ color: Colors.textMuted }}>
          {current?.description ?? current?.label ?? ''}
        </ThemedText>
      </View>

      <View style={[styles.plot, { height }]}>
        {/* Recessive guide at the max value. */}
        <View style={[styles.gridLine, { top: 0 }]} />
        {data.map((d, i) => {
          const ratio = max > 0 ? d.value / max : 0;
          const isActive = i === active;
          return (
            <Pressable
              key={d.key}
              onPress={() => setSelected(i)}
              accessibilityRole="button"
              accessibilityLabel={`${d.description ?? d.label}: ${formatValue(d.value)}`}
              accessibilityState={{ selected: isActive }}
              // The hit target is the whole column, not just the (maybe tiny) bar.
              style={styles.column}
            >
              <View
                style={[
                  styles.bar,
                  {
                    // A visible stub for zero so the column reads as "nothing", not missing.
                    height: Math.max(ratio * height, d.value > 0 ? 4 : 2),
                    backgroundColor: d.value > 0 ? Colors.accent : Colors.border,
                    opacity: isActive || selected === null ? 1 : 0.55,
                  },
                ]}
              />
            </Pressable>
          );
        })}
      </View>
      <View style={styles.baseline} />

      <View style={styles.labels}>
        {data.map((d, i) => (
          <ThemedText
            key={d.key}
            type="caption"
            numberOfLines={1}
            style={[styles.label, { color: i === active ? Colors.primary : Colors.textMuted }]}
          >
            {i % labelEvery === 0 || i === data.length - 1 ? d.label : ''}
          </ThemedText>
        ))}
      </View>
    </View>
  );
}

/** Horizontal bars with the label and value in text ink beside each bar. */
export function HorizontalBars({
  data,
  formatValue,
}: {
  data: BarDatum[];
  formatValue: (value: number) => string;
}) {
  const max = Math.max(...data.map(d => d.value), 0);
  return (
    <View style={{ gap: Spacing.sm }}>
      {data.map(d => (
        <View
          key={d.key}
          style={styles.hRow}
          accessible
          accessibilityLabel={`${d.description ?? d.label}: ${formatValue(d.value)}`}
        >
          <ThemedText type="small" style={styles.hLabel} numberOfLines={1}>{d.label}</ThemedText>
          <View style={styles.hTrack}>
            <View style={[styles.hBar, { width: `${max > 0 ? Math.max((d.value / max) * 100, 2) : 0}%` }]} />
          </View>
          <ThemedText type="smallBold" style={styles.hValue}>{formatValue(d.value)}</ThemedText>
        </View>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  readout: {
    marginBottom: Spacing.md,
  },
  plot: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    // 2px surface gap between adjacent bars.
    gap: 2,
  },
  gridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.border,
  },
  column: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  bar: {
    width: '70%',
    maxWidth: 28,
    // Rounded data end, square at the baseline.
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  baseline: {
    height: 1,
    backgroundColor: Colors.border,
  },
  labels: {
    flexDirection: 'row',
    gap: 2,
    marginTop: Spacing.xs,
  },
  label: {
    flex: 1,
    textAlign: 'center',
    fontSize: 10,
  },
  hRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  hLabel: {
    width: 86,
    color: Colors.primary,
  },
  hTrack: {
    flex: 1,
    height: 10,
    justifyContent: 'center',
  },
  hBar: {
    height: 10,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
    backgroundColor: Colors.accent,
  },
  hValue: {
    width: 36,
    textAlign: 'right',
    color: Colors.primary,
  },
}));
