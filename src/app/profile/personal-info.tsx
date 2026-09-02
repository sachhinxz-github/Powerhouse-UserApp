import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, ScrollView, Pressable, TextInput, ActivityIndicator, Alert, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { updateEmail } from 'firebase/auth';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing, MaxContentWidth, Layout } from '@/constants/theme';
import { useUserStore } from '../../store/userStore';
import { auth } from '../../services/firebaseConfig';
import { useState } from 'react';

export default function PersonalInfoScreen() {
  const router = useRouter();
  const { user, updateUser } = useUserStore();
  
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [address, setAddress] = useState(user?.address || '');
  const [avatar, setAvatar] = useState(user?.avatar || null);
  
  const [loading, setLoading] = useState(false);

  const pickImage = async () => {
    // No permissions request is necessary for launching the image library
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

  const handleSave = async () => {
    setLoading(true);
    try {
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
          throw e; // throw other errors
        }
      }

      await updateUser({
        name,
        email,
        phone,
        address,
        avatar
      });
      
      Alert.alert('Success', 'Profile updated successfully!');
      router.back();
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to update profile');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} keyboardShouldPersistTaps="handled">
      <SafeAreaView style={styles.safeArea}>
        
        {/* Header */}
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backBtn} disabled={loading}>
            <MaterialCommunityIcons name="arrow-left" size={28} color={Colors.primary} />
          </Pressable>
          <ThemedText type="heading2" style={{ color: Colors.primary }}>Personal Info</ThemedText>
          <View style={{ width: 28 }} />
        </View>

        <View style={styles.formContainer}>
          {/* Avatar Picker */}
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
});
