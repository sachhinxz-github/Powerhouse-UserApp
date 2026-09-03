import React, { useState } from 'react';
import { View, StyleSheet, TextInput, Pressable, Alert, ActivityIndicator, Platform, Text, ScrollView } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing, MaxContentWidth, Layout } from '@/constants/theme';
import { auth } from '../services/firebaseConfig';
import { saveUserProfile } from '../services/firestore';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleAuth = async () => {
    setErrorMessage('');
    
    const trimmedEmail = email.toLowerCase().trim();

    if (isLoginMode) {
      if (!trimmedEmail || !password) {
        setErrorMessage('Please enter both email and password.');
        return;
      }
    } else {
      if (!trimmedEmail || !password || !name || !phone || !address) {
        setErrorMessage('Please fill in all fields to sign up.');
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
          
          // Save additional data to Firestore
          await saveUserProfile(userCredential.user.uid, {
            id: userCredential.user.uid,
            name,
            email: trimmedEmail,
            phone,
            address,
            membershipPlan: 'Basic Membership',
            membershipExpiry: 'N/A'
          });
        }
      }
    } catch (error: any) {
      setErrorMessage(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <LinearGradient colors={[Colors.background, '#ffffff', '#E491C933']} style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        
        <Animated.View entering={ZoomIn.delay(100).springify()} style={styles.logoContainer}>
          <MaterialCommunityIcons name="dumbbell" size={64} color={Colors.accent} />
          <ThemedText type="heading1" style={styles.title}>PowerHouse</ThemedText>
          <ThemedText type="body" style={styles.subtitle}>
            {isLoginMode ? 'Welcome back, Member!' : 'Join the PowerHouse today!'}
          </ThemedText>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(300).springify()} style={styles.formContainer}>
          {errorMessage ? (
            <View style={styles.errorContainer}>
              <ThemedText type="body" style={styles.errorText}>{errorMessage}</ThemedText>
            </View>
          ) : null}

          {!isLoginMode && (
            <>
              <View style={styles.inputGroup}>
                <ThemedText type="label" style={styles.label}>Full Name</ThemedText>
                <View style={styles.inputWrapper}>
                  <MaterialCommunityIcons name="account-outline" size={20} color={Colors.textMuted} style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    placeholder="Enter your full name"
                    placeholderTextColor={Colors.textMuted}
                    value={name}
                    onChangeText={setName}
                    editable={!loading}
                  />
                </View>
              </View>

              <View style={styles.inputGroup}>
                <ThemedText type="label" style={styles.label}>Phone Number</ThemedText>
                <View style={styles.inputWrapper}>
                  <MaterialCommunityIcons name="phone-outline" size={20} color={Colors.textMuted} style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    placeholder="Enter your phone number"
                    placeholderTextColor={Colors.textMuted}
                    value={phone}
                    onChangeText={setPhone}
                    keyboardType="phone-pad"
                    editable={!loading}
                  />
                </View>
              </View>

              <View style={styles.inputGroup}>
                <ThemedText type="label" style={styles.label}>Address</ThemedText>
                <View style={styles.inputWrapper}>
                  <MaterialCommunityIcons name="map-marker-outline" size={20} color={Colors.textMuted} style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    placeholder="Enter your address"
                    placeholderTextColor={Colors.textMuted}
                    value={address}
                    onChangeText={setAddress}
                    editable={!loading}
                  />
                </View>
              </View>
            </>
          )}

          <View style={styles.inputGroup}>
            <ThemedText type="label" style={styles.label}>Email Address</ThemedText>
            <View style={styles.inputWrapper}>
              <MaterialCommunityIcons name="email-outline" size={20} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Enter your email"
                placeholderTextColor={Colors.textMuted}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                editable={!loading}
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <ThemedText type="label" style={styles.label}>Password</ThemedText>
            <View style={styles.inputWrapper}>
              <MaterialCommunityIcons name="lock-outline" size={20} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Enter your password"
                placeholderTextColor={Colors.textMuted}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                editable={!loading}
              />
              <Pressable 
                onPress={() => setShowPassword(!showPassword)} 
                style={styles.eyeIcon}
                disabled={loading}
              >
                <MaterialCommunityIcons 
                  name={showPassword ? "eye-off-outline" : "eye-outline"} 
                  size={20} 
                  color={Colors.textMuted} 
                />
              </Pressable>
            </View>
          </View>

          {isLoginMode && (
            <Pressable style={styles.forgotPassword}>
              <ThemedText type="caption" style={{ color: Colors.accent }}>Forgot Password?</ThemedText>
            </Pressable>
          )}

          <Pressable 
            style={[styles.loginButton, loading && styles.loginButtonDisabled]} 
            onPress={handleAuth}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color={Colors.surface} />
            ) : (
              <ThemedText type="heading3" style={{ color: Colors.surface }}>
                {isLoginMode ? 'Log In' : 'Sign Up'}
              </ThemedText>
            )}
          </Pressable>

          <Pressable 
            style={styles.toggleMode}
            onPress={() => setIsLoginMode(!isLoginMode)}
            disabled={loading}
          >
            <ThemedText type="body" style={{ color: Colors.textMuted, textAlign: 'center' }}>
              {isLoginMode ? "Don't have an account? " : "Already have an account? "}
              <ThemedText type="body" style={{ color: Colors.accent }}>
                {isLoginMode ? 'Sign Up' : 'Log In'}
              </ThemedText>
            </ThemedText>
          </Pressable>
        </Animated.View>
        <View style={{ height: 40 }} />

      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl * 2,
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    width: '100%',
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: Spacing.xl * 2,
  },
  title: {
    color: Colors.primary,
    marginTop: Spacing.md,
  },
  subtitle: {
    color: Colors.textMuted,
    marginTop: Spacing.xs,
  },
  formContainer: {
    backgroundColor: Colors.surface,
    padding: Spacing.xl,
    borderRadius: Layout.radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Platform.select({
      web: {
        boxShadow: '0px 4px 12px rgba(0, 0, 0, 0.05)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
        elevation: 2,
      }
    }),
  },
  errorContainer: {
    backgroundColor: 'rgba(255, 0, 0, 0.1)',
    padding: Spacing.md,
    borderRadius: Layout.radius.md,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 0, 0, 0.3)',
  },
  errorText: {
    color: 'red',
    textAlign: 'center',
    fontSize: 12,
  },
  inputGroup: {
    marginBottom: Spacing.lg,
  },
  label: {
    color: Colors.primary,
    marginBottom: Spacing.xs,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Layout.radius.md,
    backgroundColor: Colors.background,
  },
  inputIcon: {
    paddingLeft: Spacing.md,
  },
  eyeIcon: {
    paddingRight: Spacing.md,
    paddingLeft: Spacing.sm,
    paddingVertical: Spacing.sm,
  },
  input: {
    flex: 1,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    color: Colors.primary,
    fontSize: 14,
  },
  forgotPassword: {
    alignSelf: 'flex-end',
    marginBottom: Spacing.xl,
  },
  loginButton: {
    backgroundColor: Colors.primary,
    paddingVertical: Spacing.md,
    borderRadius: Layout.radius.md,
    alignItems: 'center',
    marginTop: Spacing.md,
  },
  loginButtonDisabled: {
    opacity: 0.7,
  },
  toggleMode: {
    marginTop: Spacing.xl,
    alignItems: 'center',
  }
});
