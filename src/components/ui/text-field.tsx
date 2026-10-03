import { forwardRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { ThemedText } from '@/components/themed-text';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';

type TextFieldProps = TextInputProps & {
  label?: string;
  icon?: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  /** Renders a show/hide toggle and manages `secureTextEntry` internally. */
  secureToggle?: boolean;
  error?: string;
  containerStyle?: ViewStyle;
};

/**
 * The app's single text input. Gives every field a visible focus ring, a
 * consistent label, optional leading icon, and an accessible password toggle -
 * the hand-rolled inputs it replaces had no focus state at all.
 */
export const TextField = forwardRef<TextInput, TextFieldProps>(function TextField(
  { label, icon, secureToggle, error, containerStyle, style, editable = true, ...rest },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  return (
    <View style={[styles.group, containerStyle]}>
      {label ? (
        <ThemedText type="label" style={styles.label}>{label}</ThemedText>
      ) : null}

      <View
        style={[
          styles.wrapper,
          focused && styles.wrapperFocused,
          !!error && styles.wrapperError,
          !editable && styles.wrapperDisabled,
        ]}
      >
        {icon ? (
          <MaterialCommunityIcons
            name={icon}
            size={19}
            color={focused ? Colors.accent : Colors.textMuted}
            style={styles.icon}
          />
        ) : null}

        <TextInput
          ref={ref}
          style={[styles.input, style]}
          placeholderTextColor={Colors.textMuted}
          editable={editable}
          secureTextEntry={secureToggle ? !revealed : rest.secureTextEntry}
          onFocus={e => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={e => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          accessibilityLabel={rest.accessibilityLabel ?? label}
          {...rest}
        />

        {secureToggle ? (
          <Pressable
            onPress={() => setRevealed(v => !v)}
            disabled={!editable}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            style={styles.reveal}
          >
            <MaterialCommunityIcons
              name={revealed ? 'eye-off-outline' : 'eye-outline'}
              size={19}
              color={Colors.textMuted}
            />
          </Pressable>
        ) : null}
      </View>

      {error ? (
        <ThemedText type="caption" style={styles.error}>{error}</ThemedText>
      ) : null}
    </View>
  );
});

const styles = themed(() => StyleSheet.create({
  group: {
    marginBottom: Spacing.lg,
  },
  label: {
    color: Colors.textMuted,
    marginBottom: Spacing.xs,
  },
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: Layout.radius.md,
    backgroundColor: Colors.background,
    minHeight: 50,
  },
  wrapperFocused: {
    borderColor: Colors.accent,
    backgroundColor: Colors.surface,
  },
  wrapperError: {
    borderColor: Colors.expiredRed,
  },
  wrapperDisabled: {
    opacity: 0.6,
  },
  icon: {
    paddingLeft: Spacing.md,
  },
  input: {
    flex: 1,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    color: Colors.primary,
    fontSize: 15,
  },
  reveal: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  error: {
    color: Colors.expiredRed,
    marginTop: Spacing.xs,
  },
}));
