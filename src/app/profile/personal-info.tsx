import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, ScrollView, Pressable, TextInput, ActivityIndicator, Alert, Image, Modal, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { updateEmail } from 'firebase/auth';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing, MaxContentWidth, Layout } from '@/constants/theme';
import { useUserStore } from '../../store/userStore';
import { auth, storage } from '../../services/firebaseConfig';
import { useState } from 'react';
import Constants from 'expo-constants';

const getApiUrl = () => {
  if (Platform.OS === 'web') return 'http://localhost:3001';
  const debuggerHost = Constants.expoConfig?.hostUri;
  const localhost = debuggerHost?.split(':')[0];
  if (!localhost) return Platform.OS === 'android' ? 'http://10.0.2.2:3001' : 'http://localhost:3001';
  return `http://${localhost}:3001`;
};
const API_URL = getApiUrl();

export default function PersonalInfoScreen() {
  const router = useRouter();
  const { user, updateUser } = useUserStore();
  
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [address, setAddress] = useState(user?.address || '');
  const [avatar, setAvatar] = useState(user?.avatar || null);
  
  const [loading, setLoading] = useState(false);
  const [showOTPModal, setShowOTPModal] = useState(false);
  const [otp, setOtp] = useState('');
  const [verifyingOTP, setVerifyingOTP] = useState(false);

  const pickImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
    });

    if (!result.canceled) {
      setAvatar(result.assets[0].uri);
    }
  };

  const uploadImageAsync = async (uri: string) => {
    // Why are we using XMLHttpRequest? See:
    // https://github.com/expo/expo/issues/2402#issuecomment-443708993
    const blob: any = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.onload = function () {
        resolve(xhr.response);
      };
      xhr.onerror = function (e) {
        console.log(e);
        reject(new TypeError("Network request failed"));
      };
      xhr.responseType = "blob";
      xhr.open("GET", uri, true);
      xhr.send(null);
    });

    const fileRef = ref(storage, `avatars/${auth.currentUser?.uid}`);
    await uploadBytes(fileRef, blob);
    blob.close();
    return await getDownloadURL(fileRef);
  };

  const saveChanges = async () => {
    setLoading(true);
    try {
      let finalAvatarUrl = avatar;
      
      // If the avatar is a local file URI, upload it to Firebase Storage
      if (avatar && avatar.startsWith('file://')) {
        finalAvatarUrl = await uploadImageAsync(avatar);
      }

      // If email changed, try to update it in Firebase Auth
      if (email !== user?.email && auth.currentUser) {
        try {
          await updateEmail(auth.currentUser, email);
        } catch (e: any) {
          if (e.code === 'auth/requires-recent-login') {
            Alert.alert("Re-authentication Required", "Changing your email requires you to log out and log back in recently for security purposes.");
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
        address,
        avatar: finalAvatarUrl
      });
      
      Alert.alert('Success', 'Profile updated successfully!');
      router.back();
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to update profile');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (name === user?.name && email === user?.email && phone === user?.phone && address === user?.address && avatar === user?.avatar) {
      Alert.alert('Info', 'No changes detected.');
      return;
    }

    setLoading(true);
    try {
      if (email !== user?.email || name !== user?.name || phone !== user?.phone) {
        // Verify with OTP if critical info changed
        const response = await fetch(`${API_URL}/send-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: user?.email || email })
        });
        
        const data = await response.json();
        if (data.success) {
          setShowOTPModal(true);
        } else {
          Alert.alert('Error', data.error || 'Failed to send OTP');
        }
      } else {
        await saveChanges();
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to process request. Make sure backend is running.');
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
      const response = await fetch(`${API_URL}/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user?.email || email, otp })
      });
      
      const data = await response.json();
      if (data.success) {
        setShowOTPModal(false);
        setOtp('');
        await saveChanges();
      } else {
        Alert.alert('Error', data.error || 'Invalid OTP');
      }
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to verify OTP');
    } finally {
      setVerifyingOTP(false);
    }
  };

  return (
    <ScrollView style={styles.container} keyboardShouldPersistTaps="handled">
      <SafeAreaView style={styles.safeArea}>
        
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backBtn} disabled={loading}>
            <MaterialCommunityIcons name="arrow-left" size={28} color={Colors.primary} />
          </Pressable>
          <ThemedText type="heading2" style={{ color: Colors.primary }}>Personal Info</ThemedText>
          <View style={{ width: 28 }} />
        </View>

        <View style={styles.formContainer}>
          <View style={styles.avatarSection}>
            <Pressable onPress={pickImage} style={styles.avatarContainer} disabled={loading}>
              {avatar ? (
                <Image source={{ uri: avatar }} style={styles.avatarImage} />
              ) : (
                <MaterialCommunityIcons name="camera-plus" size={32} color={Colors.textMuted} />
              )}
            </Pressable>
            <ThemedText type="caption" style={{ color: Colors.textMuted, marginTop: Spacing.sm }}>
              Tap to change picture
            </ThemedText>
          </View>

          <View style={styles.inputGroup}>
            <ThemedText type="label" style={styles.label}>Full Name</ThemedText>
            <View style={styles.inputWrapper}>
              <MaterialCommunityIcons name="account-outline" size={20} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholderTextColor={Colors.textMuted}
                editable={!loading}
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <ThemedText type="label" style={styles.label}>Email Address</ThemedText>
            <View style={styles.inputWrapper}>
              <MaterialCommunityIcons name="email-outline" size={20} color={Colors.textMuted} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholderTextColor={Colors.textMuted}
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
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                placeholder="Add phone number"
                placeholderTextColor={Colors.textMuted}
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
                value={address}
                onChangeText={setAddress}
                placeholder="Add your address"
                placeholderTextColor={Colors.textMuted}
                editable={!loading}
              />
            </View>
          </View>

          <Pressable 
            style={[styles.saveBtn, loading && styles.saveBtnDisabled]} 
            onPress={handleSave}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color={Colors.surface} />
            ) : (
              <ThemedText type="heading3" style={{ color: Colors.surface }}>Save Changes</ThemedText>
            )}
          </Pressable>
        </View>

        {/* OTP Verification Modal */}
        <Modal
          visible={showOTPModal}
          transparent={true}
          animationType="fade"
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <ThemedText type="heading2" style={styles.modalTitle}>Verify Changes</ThemedText>
              <ThemedText type="body" style={styles.modalText}>
                We've sent a 6-digit verification code to your email ({user?.email || email}). Please enter it below to confirm your profile changes.
              </ThemedText>

              <TextInput
                style={styles.otpInput}
                placeholder="Enter 6-digit OTP"
                keyboardType="number-pad"
                maxLength={6}
                value={otp}
                onChangeText={setOtp}
                editable={!verifyingOTP}
              />

              <View style={styles.modalActions}>
                <Pressable 
                  style={[styles.modalBtn, styles.modalBtnCancel]} 
                  onPress={() => setShowOTPModal(false)}
                  disabled={verifyingOTP}
                >
                  <ThemedText type="body" style={{ color: Colors.primary }}>Cancel</ThemedText>
                </Pressable>
                
                <Pressable 
                  style={[styles.modalBtn, styles.modalBtnVerify, verifyingOTP && styles.saveBtnDisabled]} 
                  onPress={handleVerifyOTP}
                  disabled={verifyingOTP}
                >
                  {verifyingOTP ? (
                    <ActivityIndicator color={Colors.surface} size="small" />
                  ) : (
                    <ThemedText type="body" style={{ color: Colors.surface, fontWeight: 'bold' }}>Verify</ThemedText>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

      </SafeAreaView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  safeArea: { flex: 1, paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, maxWidth: MaxContentWidth, alignSelf: 'center', width: '100%' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.xl },
  backBtn: { padding: Spacing.xs },
  formContainer: { backgroundColor: Colors.surface, padding: Spacing.xl, borderRadius: Layout.radius.lg, borderWidth: 1, borderColor: Colors.border, marginBottom: Spacing.xl },
  avatarSection: { alignItems: 'center', marginBottom: Spacing.xl },
  avatarContainer: { width: 96, height: 96, borderRadius: 48, backgroundColor: Colors.background, borderWidth: 1, borderColor: Colors.border, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  inputGroup: { marginBottom: Spacing.lg },
  label: { color: Colors.primary, marginBottom: Spacing.xs },
  inputWrapper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: Colors.border, borderRadius: Layout.radius.md, backgroundColor: Colors.background },
  inputIcon: { paddingLeft: Spacing.md },
  input: { flex: 1, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, color: Colors.primary, fontSize: 14 },
  saveBtn: { backgroundColor: Colors.primary, paddingVertical: Spacing.md, borderRadius: Layout.radius.md, alignItems: 'center', marginTop: Spacing.md },
  saveBtnDisabled: { opacity: 0.7 },
  
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  modalContent: {
    backgroundColor: Colors.surface,
    borderRadius: Layout.radius.lg,
    padding: Spacing.xl,
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
  },
  modalTitle: {
    color: Colors.primary,
    marginBottom: Spacing.md,
  },
  modalText: {
    color: Colors.textMuted,
    textAlign: 'center',
    marginBottom: Spacing.lg,
  },
  otpInput: {
    width: '100%',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Layout.radius.md,
    padding: Spacing.lg,
    fontSize: 24,
    textAlign: 'center',
    letterSpacing: 8,
    marginBottom: Spacing.xl,
    color: Colors.primary,
    backgroundColor: Colors.background,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
  },
  modalBtn: {
    flex: 1,
    paddingVertical: Spacing.md,
    borderRadius: Layout.radius.md,
    alignItems: 'center',
  },
  modalBtnCancel: {
    backgroundColor: Colors.background,
    marginRight: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  modalBtnVerify: {
    backgroundColor: Colors.primary,
    marginLeft: Spacing.sm,
  }
});
