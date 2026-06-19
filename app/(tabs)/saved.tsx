import React, { useEffect } from 'react';
import {
  View, Text, FlatList, StyleSheet, TouchableOpacity,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/constants/Colors';
import { PropertyCard } from '@/components/property/PropertyCard';
import { usePropertyStore } from '@/store/propertyStore';
import { useAuthStore } from '@/store/authStore';

export default function SavedScreen() {
  const { user } = useAuthStore();
  const { saved, savedIds, loadSaved, toggleSaved } = usePropertyStore();

  useEffect(() => {
    if (user) loadSaved(user.id);
  }, [user]);

  // Reload whenever this tab comes into focus
  useFocusEffect(
    React.useCallback(() => {
      if (user) loadSaved(user.id);
    }, [user])
  );

  if (!user) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.guestContainer}>
          <Ionicons name="bookmark-outline" size={64} color={Colors.textMuted} />
          <Text style={styles.guestTitle}>Save Properties</Text>
          <Text style={styles.guestText}>
            Sign in to save and track your favourite commercial properties.
          </Text>
          <TouchableOpacity
            style={styles.signInBtn}
            onPress={() => router.push('/(auth)/sign-in')}
          >
            <Text style={styles.signInBtnText}>Sign In</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <Text style={styles.heading}>Saved Properties</Text>
      <FlatList
        data={saved}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="bookmark-outline" size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>No saved properties yet.</Text>
            <TouchableOpacity onPress={() => router.push('/(tabs)/listings')}>
              <Text style={styles.browseLink}>Browse listings →</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }) => (
          <PropertyCard
            property={item}
            compact
            isSaved={savedIds.has(item.id)}
            onToggleSave={() => toggleSaved(user.id, item.id)}
          />
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  heading: { fontSize: 24, fontWeight: '700', color: Colors.textPrimary, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12 },
  list: { paddingHorizontal: 16, paddingBottom: 100 },
  empty: { alignItems: 'center', paddingTop: 80, gap: 12 },
  emptyText: { fontSize: 16, color: Colors.textSecondary },
  browseLink: { fontSize: 15, color: Colors.primary, fontWeight: '600' },
  guestContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 16 },
  guestTitle: { fontSize: 22, fontWeight: '700', color: Colors.textPrimary },
  guestText: { fontSize: 15, color: Colors.textSecondary, textAlign: 'center', lineHeight: 22 },
  signInBtn: { marginTop: 8, backgroundColor: Colors.primary, borderRadius: 12, paddingHorizontal: 40, paddingVertical: 14 },
  signInBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
