import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  StyleSheet,
  View,
  Pressable,
  TextInput,
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { getAuth, updateEmail } from 'firebase/auth';
import { useState } from 'react';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { validateAvatarSize } from '@/utils/avatar';
import { api } from '../../services/api';
import { useUserStore } from '../../store/userStore';

const WORKOUT_PREFERENCES = [
  'Yoga', 'HIIT', 'Strength', 'Cardio', 'CrossFit', 'Pilates', 'Running',
];

const GENDERS = ['Female', 'Male', 'Other', 'Prefer not to say'];
const FITNESS_LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
const FITNESS_GOALS = ['Lose weight', 'Build muscle', 'Stay active', 'Improve endurance'];

const auth = getAuth();

function Chip({
  label,
  selected,
  onPress,
  disabled,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.chipSelected,
        pressed && styles.chipPressed,
      ]}
    >
      <ThemedText type="small" style={{ color: selected ? Colors.surface : Colors.textPrimary }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <ThemedText type="label" style={styles.sectionTitle}>{title}</ThemedText>
      <View style={[styles.sectionCard, Elevation.sm]}>{children}</View>
    </View>
  );
}

export default function PersonalInfoScreen() {
  const router = useRouter();
  const { user, updateUser } = useUserStore();

  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [avatar, setAvatar] = useState(user?.avatar || null);

  // Onboarding Fields
  const [age, setAge] = useState(user?.age || '');
  const [gender, setGender] = useState(user?.gender || '');
  const [height, setHeight] = useState(user?.height || '');
  const [weight, setWeight] = useState(user?.weight || '');
  const [fitnessGoal, setFitnessGoal] = useState(user?.fitnessGoal || '');
  const [fitnessLevel, setFitnessLevel] = useState(user?.fitnessLevel || '');
  const [selectedPreferences, setSelectedPreferences] = useState<string[]>(user?.workoutPreferences || []);

  const [loading, setLoading] = useState(false);
  const [loadingAvatar, setLoadingAvatar] = useState(false);
  const [showOTPModal, setShowOTPModal] = useState(false);
  const [otp, setOtp] = useState('');
  const [verifyingOTP, setVerifyingOTP] = useState(false);

  const togglePreference = (pref: string) => {
    setSelectedPreferences(prev =>
      prev.includes(pref) ? prev.filter(p => p !== pref) : [...prev, pref],
    );
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.2, // Low quality to ensure base64 string is small enough for Firestore
      base64: true,
    });

    if (!result.canceled && result.assets[0].base64) {
      const sizeError = validateAvatarSize(result.assets[0].base64);
      if (sizeError) {
        Alert.alert('Image too large', sizeError);
        return;
      }

      setLoadingAvatar(true);
      try {
        const base64Uri = `data:image/jpeg;base64,${result.assets[0].base64}`;
        setAvatar(base64Uri);
      } catch (error: any) {
        Alert.alert('Error', error.message || 'Failed to update avatar');
      } finally {
        setLoadingAvatar(false);
      }
    }
  };

  const saveChanges = async (verificationToken?: string) => {
    setLoading(true);
    try {
      const finalAvatarUrl = avatar;
      void verificationToken; // reserved for server-side profile writes

      // If email changed, try to update it in Firebase Auth
      if (email !== user?.email && auth.currentUser) {
        try {
          await updateEmail(auth.currentUser, email);
        } catch (e: any) {
          if (e.code === 'auth/requires-recent-login') {
            Alert.alert(
              'Re-authentication required',
              'Changing your email requires a recent login. Please log out and log back in, then try again.',
            );
            setLoading(false);
            return;
          }
          throw e;
        }
      }

      await updateUser({
        name,
        email,
        phone,
        avatar: finalAvatarUrl,
        age,
        gender,
        height,
        weight,
        fitnessGoal,
        fitnessLevel,
        workoutPreferences: selectedPreferences,
      });

      Alert.alert('Saved', 'Your profile has been updated.');
      router.back();
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to update profile');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setLoading(true);
    try {
      if (email !== user?.email || name !== user?.name || phone !== user?.phone) {
        // Verify with OTP if critical info changed
        await api.post('/send-otp', { email: user?.email || email });
        setShowOTPModal(true);
      } else {
        await saveChanges();
      }
    } catch (error: any) {
      const message =
        error?.response?.data?.error ||
        error.message ||
        'Failed to process request. Make sure backend is running.';
      Alert.alert('Error', message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = async () => {
    if (!otp || otp.length < 6) {
      Alert.alert('Error', 'Please enter a valid 6-digit OTP');
      return;
    }

    setVerifyingOTP(true);
    try {
      const { data } = await api.post<{ success: boolean; verificationToken: string }>(
        '/verify-otp',
        { email: user?.email || email, otp },
      );
      setShowOTPModal(false);
      setOtp('');
      // The backend returns a short-lived signed token proving this email was
      // verified. Anything that later needs proof of verification should send
      // it rather than trusting a bare `success: true`.
      await saveChanges(data.verificationToken);
    } catch (error: any) {
      const message = error?.response?.data?.error || error.message || 'Failed to verify OTP';
      Alert.alert('Error', message);
    } finally {
      setVerifyingOTP(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.flex}
    >
      <Screen keyboardShouldPersistTaps="handled">
        <ScreenHeader title="Personal info" />

        {/* Avatar */}
        <Animated.View entering={FadeInDown.delay(60).springify()} style={styles.avatarSection}>
          <Pressable
            onPress={pickImage}
            disabled={loading || loadingAvatar}
            accessibilityRole="button"
            accessibilityLabel="Change your profile photo"
            accessibilityState={{ busy: loadingAvatar }}
            style={({ pressed }) => [styles.avatar, Elevation.md, pressed && styles.pressed]}
          >
            {loadingAvatar ? (
              <ActivityIndicator size="large" color={Colors.accent} />
            ) : avatar ? (
              <Image source={{ uri: avatar }} style={styles.avatarImage} />
            ) : (
              <MaterialCommunityIcons name="camera-plus-outline" size={30} color={Colors.textMuted} />
            )}

            {!loadingAvatar ? (
              <View style={styles.editBadge}>
                <MaterialCommunityIcons name="pencil" size={12} color={Colors.onBrand} />
              </View>
            ) : null}
          </Pressable>

          <ThemedText type="caption" style={{ color: Colors.textMuted, marginTop: Spacing.sm }}>
            Tap to change your picture
          </ThemedText>
        </Animated.View>

        {/* Basic details */}
        <Animated.View entering={FadeInDown.delay(120).springify()}>
          <Section title="Basic details">
            <TextField
              label="Full name"
              icon="account-outline"
              value={name}
              onChangeText={setName}
              editable={!loading}
              autoComplete="name"
            />
            <TextField
              label="Email address"
              icon="email-outline"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              editable={!loading}
            />
            <TextField
              label="Phone number"
              icon="phone-outline"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="Add phone number"
              autoComplete="tel"
              editable={!loading}
              containerStyle={styles.lastField}
            />

            <View style={styles.hint}>
              <MaterialCommunityIcons name="shield-check-outline" size={15} color={Colors.textMuted} />
              <ThemedText type="caption" style={{ color: Colors.textMuted, flex: 1 }}>
                Changing your name, email, or phone needs an emailed verification code.
              </ThemedText>
            </View>
          </Section>
        </Animated.View>

        {/* Health profile */}
        <Animated.View entering={FadeInDown.delay(180).springify()}>
          <Section title="Health profile">
            <View style={styles.row}>
              <TextField
                label="Age"
                value={age}
                onChangeText={setAge}
                keyboardType="numeric"
                maxLength={3}
                placeholder="25"
                editable={!loading}
                containerStyle={styles.rowItem}
              />
              <TextField
                label="Height (cm)"
                value={height}
                onChangeText={setHeight}
                keyboardType="numeric"
                maxLength={3}
                placeholder="170"
                editable={!loading}
                containerStyle={styles.rowItemLast}
              />
            </View>

            <TextField
              label="Weight (kg)"
              value={weight}
              onChangeText={setWeight}
              keyboardType="numeric"
              maxLength={3}
              placeholder="65"
              editable={!loading}
            />

            <ChipField label="Gender">
              {GENDERS.map(option => (
                <Chip
                  key={option}
                  label={option}
                  selected={gender === option}
                  disabled={loading}
                  onPress={() => setGender(gender === option ? '' : option)}
                />
              ))}
            </ChipField>

            <ChipField label="Fitness goal">
              {FITNESS_GOALS.map(option => (
                <Chip
                  key={option}
                  label={option}
                  selected={fitnessGoal === option}
                  disabled={loading}
                  onPress={() => setFitnessGoal(fitnessGoal === option ? '' : option)}
                />
              ))}
            </ChipField>

            <ChipField label="Fitness level">
              {FITNESS_LEVELS.map(option => (
                <Chip
                  key={option}
                  label={option}
                  selected={fitnessLevel === option}
                  disabled={loading}
                  onPress={() => setFitnessLevel(fitnessLevel === option ? '' : option)}
                />
              ))}
            </ChipField>

            <ChipField label="Workout preferences" last>
              {WORKOUT_PREFERENCES.map(pref => (
                <Chip
                  key={pref}
                  label={pref}
                  selected={selectedPreferences.includes(pref)}
                  disabled={loading}
                  onPress={() => togglePreference(pref)}
                />
              ))}
            </ChipField>
          </Section>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(240).springify()}>
          <Button
            label="Save changes"
            onPress={handleSave}
            loading={loading}
            accessibilityHint="Saves your profile details"
          />
        </Animated.View>
      </Screen>

      {/* OTP Verification Modal */}
      <Modal visible={showOTPModal} transparent animationType="fade" onRequestClose={() => setShowOTPModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, Elevation.lg]}>
            <View style={styles.modalIcon}>
              <MaterialCommunityIcons name="email-check-outline" size={26} color={Colors.accent} />
            </View>

            <ThemedText type="heading2" style={styles.modalTitle}>Verify changes</ThemedText>
            <ThemedText type="body" style={styles.modalText}>
              We&apos;ve sent a 6-digit code to{' '}
              <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
                {user?.email || email}
              </ThemedText>
              . Enter it below to confirm your changes.
            </ThemedText>

            <TextInput
              style={styles.otpInput}
              placeholder="000000"
              placeholderTextColor={Colors.border}
              keyboardType="number-pad"
              maxLength={6}
              value={otp}
              onChangeText={setOtp}
              editable={!verifyingOTP}
              autoFocus
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              accessibilityLabel="Six digit verification code"
            />

            <View style={styles.modalActions}>
              <Button
                label="Cancel"
                variant="secondary"
                onPress={() => setShowOTPModal(false)}
                disabled={verifyingOTP}
                style={styles.modalBtn}
              />
              <Button
                label="Verify"
                onPress={handleVerifyOTP}
                loading={verifyingOTP}
                disabled={otp.length < 6}
                style={styles.modalBtn}
              />
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function ChipField({
  label,
  children,
  last,
}: {
  label: string;
  children: React.ReactNode;
  last?: boolean;
}) {
  return (
    <View style={last ? styles.lastField : styles.chipField}>
      <ThemedText type="label" style={styles.chipFieldLabel}>{label}</ThemedText>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  flex: {
    flex: 1,
  },
  avatarSection: {
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  avatar: {
    width: 92,
    height: 92,
    borderRadius: Layout.radius.full,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: Colors.border,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  editBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    backgroundColor: Colors.accent,
    width: 24,
    height: 24,
    borderRadius: Layout.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.surface,
  },
  section: {
    marginBottom: Spacing.xl,
  },
  sectionTitle: {
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
    marginLeft: Spacing.xs,
  },
  sectionCard: {
    backgroundColor: Colors.surface,
    borderRadius: Layout.radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
  },
  lastField: {
    marginBottom: 0,
  },
  row: {
    flexDirection: 'row',
  },
  rowItem: {
    flex: 1,
    marginRight: Spacing.md,
  },
  rowItemLast: {
    flex: 1,
  },
  hint: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    marginTop: Spacing.lg,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  chipField: {
    marginBottom: Spacing.lg,
  },
  chipFieldLabel: {
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Layout.radius.full,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipSelected: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  chipPressed: {
    opacity: 0.75,
  },
  pressed: {
    opacity: 0.85,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  modalContent: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: Colors.surface,
    borderRadius: Layout.radius.xl,
    padding: Spacing.xl,
    alignItems: 'center',
  },
  modalIcon: {
    width: 52,
    height: 52,
    borderRadius: Layout.radius.full,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  modalTitle: {
    color: Colors.primary,
    textAlign: 'center',
  },
  modalText: {
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: Spacing.sm,
  },
  otpInput: {
    width: '100%',
    marginTop: Spacing.xl,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: Layout.radius.md,
    backgroundColor: Colors.background,
    paddingVertical: Spacing.md,
    textAlign: 'center',
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: 8,
    color: Colors.primary,
  },
  modalActions: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.xl,
    width: '100%',
  },
  modalBtn: {
    flex: 1,
  },
}));
