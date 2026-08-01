import React, { useEffect, useState, useRef } from 'react';
import {
  View, Text, FlatList, StyleSheet, ActivityIndicator,
  Modal, TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/constants/Colors';
import { SearchBar } from '@/components/common/SearchBar';
import { PropertyCard } from '@/components/property/PropertyCard';
import { FilterSheet } from '@/components/property/FilterSheet';
import { usePropertyStore } from '@/store/propertyStore';
import { useAuthStore } from '@/store/authStore';
import type { PropertyType } from '@/types';

export default function ListingsScreen() {
  const params = useLocalSearchParams<{ type?: string }>();
  const { properties, loading, loadingMore, hasMore, total, error, filters, loadProperties, loadMore, savedIds, toggleSaved } = usePropertyStore();
  const { user } = useAuthStore();
  const [searchText, setSearchText] = useState('');
  const [showFilter, setShowFilter] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const initial = params.type ? { type: [params.type as PropertyType] } : {};
    loadProperties(initial);
  }, [params.type]);

  const handleSearch = (text?: string) => loadProperties({ ...filters, query: text ?? searchText });

  const handleSearchChange = (text: string) => {
    setSearchText(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      loadProperties({ ...filters, query: text });
    }, 400);
  };

  const handleFilterApply = (newFilters: typeof filters) => {
    setShowFilter(false);
    loadProperties({ ...newFilters, query: searchText });
  };

  const handleToggleSave = (propertyId: string) => {
    if (!user) { router.push('/(tabs)/profile'); return; }
    toggleSaved(user.id, propertyId);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.searchWrap}>
        <SearchBar
          value={searchText}
          onChangeText={handleSearchChange}
          onSubmit={handleSearch}
          onFilterPress={() => setShowFilter(true)}
        />
      </View>

      <Text style={styles.count}>
        {loading ? 'Searching…' : `${total} propert${total !== 1 ? 'ies' : 'y'} found`}
      </Text>
      {error && (
        <Text style={styles.error}>⚠️ {error}</Text>
      )}

      {loading ? (
        <ActivityIndicator style={styles.spinner} color={Colors.primary} size="large" />
      ) : (
        <FlatList
          data={properties}
          keyExtractor={(p) => p.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
          ListEmptyComponent={<EmptyState />}
          onEndReached={() => loadMore()}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator style={{ paddingVertical: 20 }} color={Colors.primary} />
            ) : null
          }
          renderItem={({ item }) => (
            <PropertyCard
              property={item}
              compact
              isSaved={savedIds.has(item.id)}
              onToggleSave={() => handleToggleSave(item.id)}
            />
          )}
        />
      )}

      {/* Filter Modal (replaces BottomSheet — works in Expo Go) */}
      <Modal visible={showFilter} animationType="slide" presentationStyle="pageSheet">
        <View style={styles.modalHeader}>
          <TouchableOpacity onPress={() => setShowFilter(false)} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
        </View>
        <FilterSheet
          initialFilters={filters}
          onApply={handleFilterApply}
          onClose={() => setShowFilter(false)}
        />
      </Modal>
    </SafeAreaView>
  );
}

function EmptyState() {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyIcon}>🏢</Text>
      <Text style={styles.emptyTitle}>No properties found</Text>
      <Text style={styles.emptyText}>Try adjusting your search or filters.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  searchWrap: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  count: { paddingHorizontal: 16, paddingBottom: 8, fontSize: 13, color: Colors.textSecondary, fontWeight: '500' },
  spinner: { flex: 1 },
  list: { paddingHorizontal: 16, paddingBottom: 100 },
  empty: { alignItems: 'center', paddingTop: 80 },
  emptyIcon: { fontSize: 48, marginBottom: 16 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary, marginBottom: 8 },
  emptyText: { fontSize: 14, color: Colors.textSecondary },
  modalHeader: { paddingHorizontal: 16, paddingTop: 16, alignItems: 'flex-end', backgroundColor: Colors.surface },
  closeBtn: { padding: 4 },
  error: { paddingHorizontal: 16, paddingBottom: 8, fontSize: 12, color: Colors.error },
});
