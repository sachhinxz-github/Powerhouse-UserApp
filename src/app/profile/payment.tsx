import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, ScrollView, Pressable, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing, MaxContentWidth, Layout } from '@/constants/theme';
import { useUserStore } from '../../store/userStore';
import { PaymentMethod } from '../../services/firestore';

export default function PaymentScreen() {
  const router = useRouter();
  const { user, updateUser } = useUserStore();

  const paymentMethods = user?.paymentMethods || [];

  const handleAddMockCard = async () => {
    const newCard: PaymentMethod = {
      id: Math.random().toString(36).substring(7),
      brand: 'Visa',
      last4: Math.floor(1000 + Math.random() * 9000).toString(),
      expiryMonth: '12',
      expiryYear: '28',
      isDefault: paymentMethods.length === 0,
    };

    const newMethods = [...paymentMethods, newCard];
    await updateUser({ paymentMethods: newMethods });
    Alert.alert('Success', 'Mock card added successfully!');
  };

  const handleRemoveCard = async (id: string) => {
    const newMethods = paymentMethods.filter(card => card.id !== id);
    // If we deleted the default card, make the first remaining one default
    if (newMethods.length > 0 && !newMethods.find(c => c.isDefault)) {
      newMethods[0].isDefault = true;
    }
    await updateUser({ paymentMethods: newMethods });
  };

  const confirmRemoveCard = (id: string, last4: string) => {
    Alert.alert(
      'Remove Card',
      `Are you sure you want to remove the card ending in ${last4}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => handleRemoveCard(id) }
      ]
    );
  };

  return (
    <ScrollView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <MaterialCommunityIcons name="arrow-left" size={28} color={Colors.primary} />
          </Pressable>
          <ThemedText type="heading2" style={{ color: Colors.primary }}>Payment Methods</ThemedText>
          <View style={{ width: 28 }} />
        </View>

        {paymentMethods.length === 0 ? (
          <View style={styles.emptyState}>
            <MaterialCommunityIcons name="credit-card-off-outline" size={48} color={Colors.textMuted} style={{ marginBottom: Spacing.md }} />
            <ThemedText type="body" style={{ color: Colors.textMuted, textAlign: 'center' }}>No payment methods saved.</ThemedText>
          </View>
        ) : (
          paymentMethods.map(card => (
            <View key={card.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <MaterialCommunityIcons name="credit-card" size={32} color={Colors.primary} />
                <View style={{ marginLeft: Spacing.md, flex: 1 }}>
                  <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
                    {card.brand} ending in {card.last4}
                  </ThemedText>
                  <ThemedText type="small" style={{ color: Colors.textMuted }}>
                    Expires {card.expiryMonth}/{card.expiryYear}
                  </ThemedText>
                </View>
                {card.isDefault && (
                  <MaterialCommunityIcons name="check-circle" size={24} color={Colors.activeGreen} style={{ marginRight: Spacing.sm }} />
                )}
                <Pressable onPress={() => confirmRemoveCard(card.id, card.last4)} style={{ padding: Spacing.xs }}>
                  <MaterialCommunityIcons name="trash-can-outline" size={24} color={Colors.expiredRed} />
                </Pressable>
              </View>
            </View>
          ))
        )}

        <Pressable style={styles.addBtn} onPress={handleAddMockCard}>
          <MaterialCommunityIcons name="plus" size={24} color={Colors.accent} />
          <ThemedText type="defaultSemiBold" style={{ color: Colors.accent, marginLeft: Spacing.sm }}>Add New Card (Mock)</ThemedText>
        </Pressable>

      </SafeAreaView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  safeArea: { flex: 1, paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, maxWidth: MaxContentWidth, alignSelf: 'center', width: '100%' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.xl },
  backBtn: { padding: Spacing.xs },
  card: { backgroundColor: Colors.surface, padding: Spacing.lg, borderRadius: Layout.radius.lg, borderWidth: 1, borderColor: Colors.border, marginBottom: Spacing.lg },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: Spacing.lg, borderWidth: 1, borderColor: Colors.accent, borderStyle: 'dashed', borderRadius: Layout.radius.lg },
  emptyState: { padding: Spacing.xl, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.lg },
});
