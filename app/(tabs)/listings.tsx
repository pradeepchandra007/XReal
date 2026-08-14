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
import { supabase } from '@/lib/supabase';
import { resolvePlace, boundingBox, distanceKm } from '@/lib/geo';
import type { Property, PropertyType } from '@/types';

const RADIUS_OPTIONS = [5, 10, 25];
const DEFAULT_RADIUS_KM = 10;

export default function ListingsScreen() {
  const params = useLocalSearchParams<{ type?: string; q?: string }>();
  const { properties, loading, loadingMore, hasMore, total, error, filters, loadProperties, loadMore, savedIds, toggleSaved } = usePropertyStore();
  const { user } = useAuthStore();
  // Seeded from ?q= so a search started on the Home tab carries over
  const [searchText, setSearchText] = useState(params.q ?? '');
  const [showFilter, setShowFilter] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [radiusKm, setRadiusKm] = useState(DEFAULT_RADIUS_KM);
  const [nearby, setNearby] = useState<Array<Property & { _distanceKm: number }>>([]);
  // Kept so the Nearby section (and its radius chips) stay on screen even when
  // the current radius returns nothing — otherwise the control that would
  // widen the search disappears exactly when it's needed.
  const [nearbyCentre, setNearbyCentre] = useState<{ lat: number; lng: number } | null>(null);

  // Nearby results: resolve the search term to coordinates, then pull active
  // listings inside a bounding box around it. The box is a cheap indexed
  // pre-filter — the exact circular radius is applied below.
  useEffect(() => {
    let cancelled = false;
    const term = searchText.trim();
    if (term.length < 3) { setNearby([]); setNearbyCentre(null); return; }

    const run = async () => {
      // Debounced: without this every keystroke resolves a partial term
      // ("kompall", "kompally -"), which wastes geocoder calls and fills the
      // lookup log with fragments that were never real searches.
      await new Promise(r => setTimeout(r, 500));
      if (cancelled) return;

      const centre = await resolvePlace(term);
      if (cancelled) return;
      setNearbyCentre(centre);
      if (!centre) { setNearby([]); return; }

      const box = boundingBox(centre, radiusKm);
      let q = supabase.from('properties').select('*').eq('status', 'active')
        .gte('latitude', box.minLat).lte('latitude', box.maxLat)
        .gte('longitude', box.minLng).lte('longitude', box.maxLng);
      // Respect the active type filter so "nearby" isn't a way around it
      if (filters.type?.length) q = q.in('type', filters.type);

      const { data } = await q.limit(100);
      if (cancelled) return;

      const withDistance = ((data ?? []) as any[])
        .map(p => ({
          ...p,
          priceUnit: p.price_unit, listingType: p.listing_type,
          contactPhone: p.contact_phone, agentPhone: p.agent_phone,
          _distanceKm: distanceKm(centre, { lat: Number(p.latitude), lng: Number(p.longitude) }),
        }))
        .filter(p => Number.isFinite(p._distanceKm) && p._distanceKm <= radiusKm)
        .sort((a, b) => a._distanceKm - b._distanceKm);

      setNearby(withDistance as any);
    };

    run();
    return () => { cancelled = true; };
  }, [searchText, radiusKm, filters.type]);

  useEffect(() => {
    const initial: any = params.type ? { type: [params.type as PropertyType] } : {};
    if (params.q) { initial.query = params.q; setSearchText(params.q); }
    loadProperties(initial);
  }, [params.type, params.q]);

  // Radius is a refinement of one search, not a sticky preference — widening
  // to 25km for one area shouldn't silently still apply to the next search.
  useEffect(() => { setRadiusKm(DEFAULT_RADIUS_KM); }, [searchText]);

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

  // Drop anything already shown as an exact text match
  const loadedIds = new Set(properties.map(p => p.id));
  const nearbyResults = nearby.filter(p => !loadedIds.has(p.id));
  // Show the section whenever we resolved a place, results or not
  const showNearby = searchText.trim().length >= 3 && !!nearbyCentre;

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

      {/* Surfaced here rather than only inside the filter sheet — new vs resale
          is the split people sort by first, so it shouldn't need two taps. */}
      <View style={styles.conditionRow}>
        {[{ value: undefined, label: 'All' }, { value: 'new' as const, label: 'Brand New' }, { value: 'resale' as const, label: 'Resale' }].map(c => {
          const active = filters.condition === c.value;
          return (
            <TouchableOpacity
              key={c.label}
              onPress={() => loadProperties({ ...filters, condition: c.value, query: searchText })}
              style={[styles.conditionChip, active && styles.conditionChipActive]}
              activeOpacity={0.8}
            >
              <Text style={[styles.conditionChipText, active && styles.conditionChipTextActive]}>{c.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.count}>
        {loading
          ? 'Searching…'
          : total > 0
            ? `${total} propert${total !== 1 ? 'ies' : 'y'} found`
            // Saying "0 found" above a full list of nearby results reads as a bug
            : nearbyResults.length > 0
              ? `No exact matches — showing ${nearbyResults.length} nearby`
              : 'No properties found'}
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
          ListEmptyComponent={showNearby || nearbyResults.length > 0 ? null : <EmptyState />}
          onEndReached={() => loadMore()}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            <>
              {loadingMore && <ActivityIndicator style={{ paddingVertical: 20 }} color={Colors.primary} />}
              {!loadingMore && !hasMore && showNearby && (
                <View style={styles.nearbySection}>
                  <View style={styles.nearbyHeader}>
                    <View style={styles.nearbyTitleRow}>
                      <Ionicons name="location" size={16} color={Colors.primary} />
                      <Text style={styles.nearbyTitle}>Nearby properties</Text>
                    </View>
                    <View style={styles.radiusRow}>
                      {RADIUS_OPTIONS.map(r => (
                        <TouchableOpacity
                          key={r}
                          onPress={() => setRadiusKm(r)}
                          style={[styles.radiusChip, radiusKm === r && styles.radiusChipActive]}
                        >
                          <Text style={[styles.radiusChipText, radiusKm === r && styles.radiusChipTextActive]}>
                            {r} km
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                  <Text style={styles.nearbySub}>Within {radiusKm} km of {searchText.trim()}</Text>

                  {nearbyResults.length > 0 ? (
                    nearbyResults.map(p => (
                      <View key={p.id} style={styles.nearbyItem}>
                        <PropertyCard
                          property={p}
                          compact
                          isSaved={savedIds.has(p.id)}
                          onToggleSave={() => handleToggleSave(p.id)}
                        />
                        <View style={styles.distanceBadge}>
                          <Text style={styles.distanceText}>
                            {p._distanceKm < 1
                              ? `${Math.round(p._distanceKm * 1000)} m away`
                              : `${p._distanceKm.toFixed(1)} km away`}
                          </Text>
                        </View>
                      </View>
                    ))
                  ) : (
                    <View style={styles.nearbyEmpty}>
                      <Text style={styles.nearbyEmptyText}>
                        Nothing within {radiusKm} km of {searchText.trim()}.
                      </Text>
                      {radiusKm < RADIUS_OPTIONS[RADIUS_OPTIONS.length - 1] && (
                        <TouchableOpacity onPress={() => setRadiusKm(RADIUS_OPTIONS[RADIUS_OPTIONS.length - 1])}>
                          <Text style={styles.nearbyEmptyLink}>
                            Try {RADIUS_OPTIONS[RADIUS_OPTIONS.length - 1]} km instead
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>
              )}
            </>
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

      {/* Filter Modal (replaces BottomSheet — works in Expo Go).
          presentationStyle="pageSheet" is iOS-only: on Android the modal fills
          the screen from y=0, so without a top safe area the close button ends
          up under the status bar and can't be tapped. */}
      <Modal
        visible={showFilter}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowFilter(false)}   // Android hardware back
      >
        <SafeAreaView style={styles.modalSafe} edges={['top']}>
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={() => setShowFilter(false)}
              style={styles.closeBtn}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close" size={24} color={Colors.textPrimary} />
            </TouchableOpacity>
          </View>
          <FilterSheet
            initialFilters={filters}
            onApply={handleFilterApply}
            onClose={() => setShowFilter(false)}
          />
        </SafeAreaView>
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
  conditionRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  conditionChip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16,
    borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.surface,
  },
  conditionChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  conditionChipText: { fontSize: 12, fontWeight: '700', color: Colors.textSecondary },
  conditionChipTextActive: { color: '#fff' },
  spinner: { flex: 1 },
  list: { paddingHorizontal: 16, paddingBottom: 100 },
  empty: { alignItems: 'center', paddingTop: 80 },
  emptyIcon: { fontSize: 48, marginBottom: 16 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary, marginBottom: 8 },
  emptyText: { fontSize: 14, color: Colors.textSecondary },
  modalSafe: { flex: 1, backgroundColor: Colors.surface },
  modalHeader: { paddingHorizontal: 16, paddingTop: 8, alignItems: 'flex-end', backgroundColor: Colors.surface },
  closeBtn: { padding: 8 },
  error: { paddingHorizontal: 16, paddingBottom: 8, fontSize: 12, color: Colors.error },

  nearbySection: { marginTop: 24, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 20 },
  nearbyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  nearbyTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nearbyTitle: { fontSize: 17, fontWeight: '700', color: Colors.textPrimary },
  nearbySub: { fontSize: 13, color: Colors.textSecondary, marginTop: 2, marginBottom: 14 },
  radiusRow: { flexDirection: 'row', gap: 6 },
  radiusChip: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14,
    borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.surface,
  },
  radiusChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  radiusChipText: { fontSize: 11, fontWeight: '700', color: Colors.textSecondary },
  radiusChipTextActive: { color: '#fff' },
  nearbyItem: { marginBottom: 14, position: 'relative' },
  nearbyEmpty: {
    alignItems: 'center', paddingVertical: 28, gap: 6,
    backgroundColor: Colors.surface, borderRadius: 14,
    borderWidth: 1, borderColor: Colors.border,
  },
  nearbyEmptyText: { fontSize: 13, color: Colors.textSecondary, textAlign: 'center' },
  nearbyEmptyLink: { fontSize: 13, color: Colors.primary, fontWeight: '600' },
  distanceBadge: {
    position: 'absolute', top: 10, right: 10,
    backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: 12,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  distanceText: { fontSize: 11, fontWeight: '700', color: Colors.textPrimary },
});
