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
  const params = useLocalSearchParams<{ type?: string; q?: string; listing?: string }>();
  const { properties, loading, loadingMore, hasMore, total, error, filters, loadProperties, loadMore, savedIds, toggleSaved } = usePropertyStore();
  const { user } = useAuthStore();
  // What's currently being typed — committed terms live in `queries` instead,
  // rendered as tokens inside the field.
  const [searchText, setSearchText] = useState('');
  // Seeded from ?q= so a search started on the Home tab carries over
  const [queries, setQueries] = useState<string[]>(params.q ? [params.q] : []);
  const [showFilter, setShowFilter] = useState(false);
  const [radiusKm, setRadiusKm] = useState(DEFAULT_RADIUS_KM);
  const [nearby, setNearby] = useState<Array<Property & { _distanceKm: number }>>([]);
  // Kept so the Nearby section (and its radius chips) stay on screen even when
  // the current radius returns nothing — otherwise the control that would
  // widen the search disappears exactly when it's needed.
  const [nearbyCentres, setNearbyCentres] = useState<Array<{ term: string; coords: { lat: number; lng: number } }>>([]);

  const addQuery = (q: string) => {
    const trimmed = q.trim();
    if (trimmed && !queries.includes(trimmed)) setQueries(prev => [...prev, trimmed]);
    setSearchText('');
  };
  const removeQuery = (q: string) => setQueries(prev => prev.filter(x => x !== q));

  // Set when a load has already been issued for the incoming `queries`, so the
  // effect that watches them doesn't immediately re-load with stale filters.
  const skipNextQueryLoad = useRef(false);

  // Nearby results: resolve the search term to coordinates, then pull active
  // listings inside a bounding box around it. The box is a cheap indexed
  // pre-filter — the exact circular radius is applied below.
  useEffect(() => {
    let cancelled = false;
    const terms = queries.filter(t => t.trim().length >= 3);
    if (!terms.length) { setNearby([]); setNearbyCentres([]); return; }

    const run = async () => {
      // Debounced: without this every added term resolves immediately, which
      // wastes geocoder calls while someone is still building their search.
      await new Promise(r => setTimeout(r, 400));
      if (cancelled) return;

      const resolved = await Promise.all(
        terms.map(async term => ({ term, coords: await resolvePlace(term) }))
      );
      if (cancelled) return;

      const centres = resolved.filter(
        (r): r is { term: string; coords: { lat: number; lng: number } } => !!r.coords
      );
      setNearbyCentres(centres);
      if (!centres.length) { setNearby([]); return; }

      // One bounding-box query per centre, then union — "near kompally OR
      // gandipet", with each property kept at its closest centre.
      const batches = await Promise.all(centres.map(async ({ coords }) => {
        const box = boundingBox(coords, radiusKm);
        let q = supabase.from('properties').select('*').eq('status', 'active')
          .gte('latitude', box.minLat).lte('latitude', box.maxLat)
          .gte('longitude', box.minLng).lte('longitude', box.maxLng);
        // Respect the active filters so "nearby" isn't a way around them.
        // Missing listingType here was why Buy still showed lease results:
        // the main list filtered correctly, the nearby list underneath didn't.
        if (filters.type?.length) q = q.in('type', filters.type);
        if (filters.condition) q = q.eq('property_condition', filters.condition);
        if (filters.listingType) q = q.eq('listing_type', filters.listingType);
        if (filters.minPrice != null) q = q.gte('price', filters.minPrice);
        if (filters.maxPrice != null) q = q.lte('price', filters.maxPrice);
        const { data } = await q.limit(100);
        return (data ?? []) as any[];
      }));
      if (cancelled) return;

      const byId = new Map<string, any>();
      for (const p of batches.flat()) {
        const point = { lat: Number(p.latitude), lng: Number(p.longitude) };
        const d = Math.min(...centres.map(c => distanceKm(c.coords, point)));
        if (!Number.isFinite(d) || d > radiusKm) continue;
        const existing = byId.get(p.id);
        if (existing && existing._distanceKm <= d) continue;
        byId.set(p.id, {
          ...p,
          priceUnit: p.price_unit, listingType: p.listing_type,
          contactPhone: p.contact_phone, agentPhone: p.agent_phone,
          priority: p.priority ?? 0,
          _distanceKm: d,
        });
      }

      // Distance first, but compared at the precision the card actually shows
      // (one decimal). Raw values differ by metres, so an exact comparison
      // never ties and the boost would never apply — yet both cards read
      // "3.7 km away", making the order look arbitrary.
      const band = (d: number) => Math.round(d * 10);
      setNearby([...byId.values()].sort((a, b) =>
        (band(a._distanceKm) - band(b._distanceKm)) || ((b.priority ?? 0) - (a.priority ?? 0))
      ));
    };

    run();
    return () => { cancelled = true; };
  }, [queries, radiusKm, filters.type, filters.condition, filters.listingType, filters.minPrice, filters.maxPrice]);

  useEffect(() => {
    const initial: any = params.type ? { type: [params.type as PropertyType] } : {};
    if (params.q) {
      initial.queries = [params.q];
      setQueries([params.q]);
      // This load already carries the incoming params. Without the guard the
      // queries effect below fires on the same change and re-loads with the
      // store's *previous* filters, silently dropping the listing type.
      skipNextQueryLoad.current = true;
    }
    // Set by the home tab's Buy/Lease toggle
    if (params.listing) initial.listingType = params.listing;
    loadProperties(initial);
  }, [params.type, params.q, params.listing]);

  // Committed terms drive the search; typing alone doesn't.
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    if (skipNextQueryLoad.current) { skipNextQueryLoad.current = false; return; }
    loadProperties({ ...filters, queries });
  }, [queries]);

  const clearAll = () => {
    skipNextQueryLoad.current = true;
    setSearchText('');
    setQueries([]);
    loadProperties({});
  };

  // Radius is a refinement of one search, not a sticky preference — widening
  // to 25km for one area shouldn't silently still apply to the next search.
  useEffect(() => { setRadiusKm(DEFAULT_RADIUS_KM); }, [queries]);

  // Submitting commits whatever is typed as another term
  const handleSearch = (text?: string) => addQuery(text ?? searchText);

  const handleFilterApply = (newFilters: typeof filters) => {
    setShowFilter(false);
    loadProperties({ ...newFilters, queries });
  };

  const handleToggleSave = (propertyId: string) => {
    if (!user) { router.push('/(tabs)/profile'); return; }
    toggleSaved(user.id, propertyId);
  };

  // Drop anything already shown as an exact text match
  const loadedIds = new Set(properties.map(p => p.id));
  const nearbyResults = nearby.filter(p => !loadedIds.has(p.id));
  // Show the section whenever we resolved a place, results or not
  const showNearby = queries.length > 0 && nearbyCentres.length > 0;
  const nearbyLabel = nearbyCentres.length > 1
    ? nearbyCentres.slice(0, -1).map(c => c.term).join(', ') + ' or ' + nearbyCentres[nearbyCentres.length - 1].term
    : nearbyCentres[0]?.term ?? '';

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.searchWrap}>
        <SearchBar
          value={searchText}
          onChangeText={setSearchText}
          onSubmit={handleSearch}
          onFilterPress={() => setShowFilter(true)}
          chips={queries}
          onRemoveChip={removeQuery}
          onClearAll={clearAll}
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
              onPress={() => loadProperties({ ...filters, condition: c.value, queries })}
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
                  <Text style={styles.nearbySub}>Within {radiusKm} km of {nearbyLabel}</Text>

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
                        Nothing within {radiusKm} km of {nearbyLabel}.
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
