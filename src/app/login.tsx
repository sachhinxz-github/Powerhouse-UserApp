import React, { useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { CinematicBackground } from '@/components/ui/cinematic-background';
import { Colors, Elevation, Layout, MaxContentWidth, Spacing, themed } from '@/constants/theme';
import { LOGIN_BACKDROPS, LOGIN_VIDEO } from '@/constants/media';
import { NO_PLAN_LABEL } from '@/constants/membership';
import { auth } from '../services/firebaseConfig';
import { saveUserProfile } from '../services/firestore';
import { useUserStore } from '../store/userStore';

/**
 * Firebase auth codes are not member-facing ("auth/invalid-credential"), so map
 * the common ones onto something actionable and fall back to the raw message.
 */
const friendlyAuthError = (error: any): string => {
  switch (error?.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'That email and password do not match. Please try again.';
    case 'auth/invalid-email':
      return 'That email address does not look right.';
    case 'auth/email-already-in-use':
      return 'An account already exists with that email. Try logging in.';
    case 'auth/weak-password':
      return 'Please choose a password with at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'We could not reach the server. Check your connection.';
    default:
      return error?.message || 'Something went wrong. Please try again.';
  }
};

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  const handleAuth = async () => {
    setErrorMessage('');

    const trimmedEmail = email.toLowerCase().trim();

    if (isLoginMode) {
      if (!trimmedEmail || !password) {
        setErrorMessage('Please enter both email and password.');
        return;
      }
    } else {
      if (!trimmedEmail || !password || !confirmPassword || !name) {
        setErrorMessage('Please fill in all fields to sign up.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('Passwords do not match.');
        return;
      }
      if (!agreeTerms) {
        setErrorMessage('You must agree to the Terms & Conditions.');
        return;
      }
    }

    setLoading(true);
    try {
      if (isLoginMode) {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      } else {
        const userCredential = await createUserWithEmailAndPassword(auth, trimmedEmail, password);

        // Update Firebase Auth profile
        if (userCredential.user) {
          await updateProfile(userCredential.user, { displayName: name });

          // Save additional data to Firestore. isOnboarded is false initially.
          await saveUserProfile(userCredential.user.uid, {
            id: userCredential.user.uid,
            name,
            email: trimmedEmail,
            isOnboarded: false,
            membershipPlan: NO_PLAN_LABEL,
            membershipExpiry: 'N/A',
          });
        }
      }
    } catch (error: any) {
      setErrorMessage(friendlyAuthError(error));
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (toLogin: boolean) => {
    if (toLogin === isLoginMode) return;
    setIsLoginMode(toLogin);
    setErrorMessage('');
  };

  return (
    <View style={styles.flex}>
      {/*
        Moving backdrop. Plays LOGIN_VIDEO when one is configured, otherwise
        slowly pans and cross-fades the stills in constants/media.ts.
      */}
      <CinematicBackground video={LOGIN_VIDEO} images={LOGIN_BACKDROPS} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <SafeAreaView style={styles.flex} edges={['top', 'left', 'right']}>
          <ScrollView
            contentContainerStyle={styles.screenContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
        {/* Brand */}
        <Animated.View entering={ZoomIn.delay(80).springify()} style={styles.brand}>
          <View style={[styles.logo, Elevation.md]}>
            <MaterialCommunityIcons name="dumbbell" size={34} color={Colors.onBrand} />
          </View>
          <ThemedText type="display" style={styles.brandName}>PowerHouse</ThemedText>
          <ThemedText type="label" style={styles.brandTag}>
            Build | Train | Transform
          </ThemedText>
          <ThemedText type="body" style={styles.brandSub}>
            {isLoginMode ? 'Welcome back, member' : 'Create your account'}
          </ThemedText>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(180).springify()} style={[styles.card, Elevation.md]}>
          {/* Mode switch */}
          <View style={styles.segmented} accessibilityRole="tablist">
            {[
              { label: 'Log in', value: true },
              { label: 'Sign up', value: false },
            ].map(option => {
              const active = isLoginMode === option.value;
              return (
                <Pressable
                  key={option.label}
                  onPress={() => switchMode(option.value)}
                  disabled={loading}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={[styles.segment, active && styles.segmentActive]}
                >
                  <ThemedText
                    type="smallBold"
                    style={{ color: active ? Colors.primary : Colors.textMuted }}
                  >
                    {option.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>

          {errorMessage ? (
            <View style={styles.errorBanner} accessibilityLiveRegion="polite">
              <MaterialCommunityIcons name="alert-circle-outline" size={17} color={Colors.expiredRed} />
              <ThemedText type="small" style={styles.errorText}>{errorMessage}</ThemedText>
            </View>
          ) : null}

          {!isLoginMode ? (
            <TextField
              label="Full name"
              icon="account-outline"
              placeholder="Enter your full name"
              value={name}
              onChangeText={setName}
              editable={!loading}
              autoComplete="name"
              textContentType="name"
              returnKeyType="next"
              onSubmitEditing={() => emailRef.current?.focus()}
            />
          ) : null}

          <TextField
            ref={emailRef}
            label="Email address"
            icon="email-outline"
            placeholder="you@example.com"
            value={email}
            onChangeText={setEmail}
            editable={!loading}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />

          <TextField
            ref={passwordRef}
            label="Password"
            icon="lock-outline"
            placeholder={isLoginMode ? 'Enter your password' : 'At least 6 characters'}
            value={password}
            onChangeText={setPassword}
            editable={!loading}
            secureToggle
            autoCapitalize="none"
            autoComplete={isLoginMode ? 'current-password' : 'new-password'}
            textContentType={isLoginMode ? 'password' : 'newPassword'}
            returnKeyType={isLoginMode ? 'go' : 'next'}
            onSubmitEditing={() => (isLoginMode ? handleAuth() : confirmRef.current?.focus())}
          />

          {!isLoginMode ? (
            <>
              <TextField
                ref={confirmRef}
                label="Confirm password"
                icon="lock-check-outline"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                editable={!loading}
                secureToggle
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="go"
                onSubmitEditing={handleAuth}
                error={
                  confirmPassword && password !== confirmPassword
                    ? 'Passwords do not match'
                    : undefined
                }
              />

              <Pressable
                onPress={() => setAgreeTerms(v => !v)}
                disabled={loading}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: agreeTerms }}
                accessibilityLabel="Agree to the Terms and Conditions"
                hitSlop={6}
                style={styles.checkboxRow}
              >
                <MaterialCommunityIcons
                  name={agreeTerms ? 'checkbox-marked' : 'checkbox-blank-outline'}
                  size={22}
                  color={agreeTerms ? Colors.accent : Colors.textMuted}
                />
                <ThemedText type="small" style={styles.checkboxLabel}>
                  I agree to the Terms &amp; Conditions
                </ThemedText>
              </Pressable>
            </>
          ) : (
            <Pressable
              style={styles.forgot}
              accessibilityRole="button"
              accessibilityLabel="Forgot password"
              hitSlop={6}
            >
              <ThemedText type="small" style={{ color: Colors.accent }}>Forgot password?</ThemedText>
            </Pressable>
          )}

          <Button
            label={isLoginMode ? 'Log in' : 'Create account'}
            onPress={handleAuth}
            loading={loading}
            accessibilityHint={
              isLoginMode ? 'Signs you into your account' : 'Creates your PowerHouse account'
            }
          />

          <Pressable
            onPress={() => switchMode(!isLoginMode)}
            disabled={loading}
            style={styles.toggle}
            accessibilityRole="button"
          >
            <ThemedText type="small" style={{ color: Colors.textMuted, textAlign: 'center' }}>
              {isLoginMode ? "Don't have an account? " : 'Already have an account? '}
              <ThemedText type="smallBold" style={{ color: Colors.accent }}>
                {isLoginMode ? 'Sign up' : 'Log in'}
              </ThemedText>
            </ThemedText>
          </Pressable>

          {/* Development builds only: __DEV__ is false in release bundles, so
              this button and the demo data behind it never ship. */}
          {__DEV__ ? (
            <Pressable
              onPress={() => useUserStore.getState().enterDemoMode()}
              disabled={loading}
              style={styles.toggle}
              accessibilityRole="button"
              accessibilityHint="Opens the app with sample data and no account"
            >
              <ThemedText type="smallBold" style={{ color: Colors.textMuted, textAlign: 'center' }}>
                Skip login (dev demo)
              </ThemedText>
            </Pressable>
          ) : null}
        </Animated.View>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  flex: {
    flex: 1,
  },
  screenContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xxl,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  brand: {
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  logo: {
    width: 68,
    height: 68,
    borderRadius: Layout.radius.xl,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  brandName: {
    color: Colors.onBrand,
  },
  brandTag: {
    color: Colors.softPink,
    marginTop: Spacing.xs,
  },
  brandSub: {
    color: Colors.textOnDark,
    marginTop: Spacing.sm,
  },
  card: {
    backgroundColor: Colors.surface,
    padding: Spacing.xl,
    borderRadius: Layout.radius.xl,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: Colors.background,
    borderRadius: Layout.radius.full,
    padding: 3,
    marginBottom: Spacing.xl,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderRadius: Layout.radius.full,
  },
  segmentActive: {
    backgroundColor: Colors.surface,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    backgroundColor: Colors.expiredBg,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.3)',
    padding: Spacing.md,
    borderRadius: Layout.radius.md,
    marginBottom: Spacing.lg,
  },
  errorText: {
    color: Colors.expiredText,
    flex: 1,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  checkboxLabel: {
    color: Colors.primary,
    flex: 1,
  },
  forgot: {
    alignSelf: 'flex-end',
    marginBottom: Spacing.lg,
  },
  toggle: {
    marginTop: Spacing.lg,
    alignItems: 'center',
  },
}));
