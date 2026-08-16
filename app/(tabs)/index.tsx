import React, { useEffect, useState } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  FlatList, Dimensions, TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { Colors, Shadows } from '@/constants/Colors';
import { PropertyCard } from '@/components/property/PropertyCard';
import { usePropertyStore } from '@/store/propertyStore';
import { useAuthStore } from '@/store/authStore';
import { SearchBar } from '@/components/common/SearchBar';

const TYPES = [
  { label: 'Apartments',      icon: 'business-outline',       value: 'apartment', color: Colors.apartment },
  { label: 'Individual House', icon: 'home-outline',           value: 'house',     color: Colors.house },
  { label: 'Villas',          icon: 'umbrella-outline',        value: 'villa',     color: Colors.villa },
  { label: 'Plots around ORR', icon: 'map-outline',            value: 'orr_plot',  color: Colors.orr_plot },
  { label: 'Land',            icon: 'leaf-outline',            value: 'land',      color: Colors.land },
  { label: 'Commercial',      icon: 'briefcase-outline',       value: 'commercial', color: Colors.commercial },
];

/** Ask AI in the hero — temporarily off; the AI Search tab is still live. */
const SHOW_ASK_AI = false;

export default function HomeScreen() {
  const { featured, featuredPersonalized, savedIds, loadFeatured, toggleSaved } = usePropertyStore();
  const { user } = useAuthStore();
  const [locationLabel, setLocationLabel] = useState('Locating…');
  const [searchText, setSearchText] = useState('');
  const [aiQuery, setAiQuery] = useState('');
  const [listingType, setListingType] = useState<'sale' | 'lease'>('sale');

  /** Hand the question to the AI tab, which sends it on arrival. */
  const askAi = () => {
    const q = aiQuery.trim();
    router.push(q ? `/(tabs)/assistant?q=${encodeURIComponent(q)}` : '/(tabs)/assistant');
    setAiQuery('');
  };

  // Hand the typed text to the Listings tab rather than dumping the user into
  // an empty search there. `text` is passed when a suggestion is tapped —
  // state hasn't updated yet at that point, so prefer the argument.
  const submitSearch = (text?: string) => {
    const q = (text ?? searchText).trim();
    router.push(
      q
        ? `/(tabs)/listings?q=${encodeURIComponent(q)}&listing=${listingType}`
        : `/(tabs)/listings?listing=${listingType}`
    );
  };

  useEffect(() => { loadFeatured(user?.id); }, [user?.id]);

  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') { setLocationLabel('Location off'); return; }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
      const [place] = await Location.reverseGeocodeAsync(loc.coords);
      if (place) {
        const city = place.city ?? place.subregion ?? place.region ?? '';
        const country = place.country ?? '';
        setLocationLabel(city && country ? `${city}, ${country}` : city || country || 'Unknown');
      }
    })();
  }, []);

  const handleToggleSave = (propertyId: string) => {
    if (!user) { router.push('/(tabs)/profile'); return; }
    toggleSaved(user.id, propertyId);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* keyboardShouldPersistTaps: without this the first tap on a search
          suggestion is swallowed dismissing the keyboard and never fires */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >

        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.locationRow}>
              <Ionicons name="location" size={13} color={Colors.primary} />
              <Text style={styles.locationText}>{locationLabel}</Text>
            </View>
            <Text style={styles.greeting}>Good {greeting()}, {user?.name?.split(' ')[0] ?? 'Explorer'}</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/(tabs)/profile')} activeOpacity={0.8}>
            {user?.avatar ? (
              <Image source={{ uri: user.avatar }} style={styles.avatar} contentFit="cover" />
            ) : (
              <View style={[styles.avatar, { backgroundColor: Colors.primary }]}>
                <Text style={styles.avatarInitial}>
                  {user ? user.name.charAt(0).toUpperCase() : '?'}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Hero banner — sits above the search bar */}
        <View style={styles.heroBanner}>
          <View style={styles.heroContent}>
            <Text style={styles.heroTag}>✦  PREMIUM LISTINGS</Text>
            <Text style={styles.heroTitle}>Find Your{'\n'}Place</Text>
            <View style={styles.heroBtns}>
              <TouchableOpacity
                style={styles.heroBtn}
                onPress={() => router.push('/(tabs)/listings')}
                activeOpacity={0.85}
              >
                <Text style={styles.heroBtnText}>Explore Now</Text>
                <Ionicons name="arrow-forward" size={14} color={Colors.primary} />
              </TouchableOpacity>
              {/* TODO: restore post listing — temporarily disabled
              <TouchableOpacity
                style={styles.heroPostBtn}
                onPress={() => router.push('/post-listing')}
                activeOpacity={0.85}
              >
                <Ionicons name="add" size={14} color="#fff" />
                <Text style={styles.heroPostBtnText}>Post Listing</Text>
              </TouchableOpacity>
              */}
            </View>
          </View>
          {/* Decorative circles */}
          <View style={styles.heroCircle1} />
          <View style={styles.heroCircle2} />
        </View>

        {/* Search card — natural-language ask on top, classic search below, so
            neither audience has to learn the other's way of searching. */}
        <View style={styles.searchWrap}>
          <View style={styles.searchCard}>
            {/* Ask AI — flip SHOW_ASK_AI to bring it back */}
            {SHOW_ASK_AI && (
              <>
              {/* Ask AI */}
              <View style={styles.askRow}>
                <TextInput
                  value={aiQuery}
                  onChangeText={setAiQuery}
                  onSubmitEditing={askAi}
                  placeholder="Try asking for '3 BHK in Kokapet under ₹2Cr'"
                  placeholderTextColor={Colors.textMuted}
                  style={styles.askInput}
                  returnKeyType="search"
                  autoCorrect={false}
                />
                <TouchableOpacity onPress={askAi} style={styles.askBtn} activeOpacity={0.7}>
                  <Ionicons name="sparkles" size={16} color="#7C5CFF" />
                  <Text style={styles.askBtnText}>
                    Ask <Text style={styles.askBtnAi}>AI</Text>
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Divider */}
              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>or search by area</Text>
                <View style={styles.dividerLine} />
              </View>
              </>
            )}

            {/* Buy / Lease */}
            <View style={styles.segment}>
              {(['sale', 'lease'] as const).map(t => (
                <TouchableOpacity
                  key={t}
                  onPress={() => setListingType(t)}
                  style={[styles.segmentBtn, listingType === t && styles.segmentBtnActive]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.segmentText, listingType === t && styles.segmentTextActive]}>
                    {t === 'sale' ? 'Buy' : 'Lease'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Shared search bar — same place suggestions as Listings, and
                hands the typed text through instead of opening an empty tab */}
            <SearchBar
              value={searchText}
              onChangeText={setSearchText}
              onSubmit={submitSearch}
              onFilterPress={() => router.push('/(tabs)/listings')}
              placeholder="Search properties, city…"
            />
          </View>
        </View>

        {/* Sell CTA */}
        <TouchableOpacity
          style={styles.sellCta}
          onPress={() => router.push('/contact')}
          activeOpacity={0.8}
        >
          <Ionicons name="call-outline" size={15} color={Colors.primary} />
          <Text style={styles.sellCtaText}>Have a property to sell? Contact us</Text>
        </TouchableOpacity>

        {/* Property Types */}
        <SectionHeader title="Browse by Type" onSeeAll={() => router.push('/(tabs)/listings')} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typesRow}>
          {TYPES.map((t) => (
            <TouchableOpacity
              key={t.value}
              style={styles.typeCard}
              onPress={() => router.push({ pathname: '/(tabs)/listings', params: { type: t.value } })}
              activeOpacity={0.8}
            >
              <View style={[styles.typeIcon, { backgroundColor: `${t.color}22` }]}>
                <Ionicons name={t.icon as any} size={22} color={t.color} />
              </View>
              <Text style={styles.typeLabel}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Featured Listings */}
        <SectionHeader
          title={featuredPersonalized ? 'For You' : 'Featured'}
          onSeeAll={() => router.push('/(tabs)/listings')}
        />
        {featured.length === 0 ? (
          <Text style={styles.empty}>No featured listings yet.</Text>
        ) : (
          <FlatList
            data={featured}
            keyExtractor={(p) => p.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.featuredRow}
            ItemSeparatorComponent={() => <View style={{ width: 14 }} />}
            scrollEnabled
            renderItem={({ item }) => (
              <PropertyCard
                property={item}
                isSaved={savedIds.has(item.id)}
                onToggleSave={() => handleToggleSave(item.id)}
              />
            )}
          />
        )}

        {featured.length > 0 && (
          <TouchableOpacity
            style={styles.viewAllBtn}
            onPress={() => router.push('/(tabs)/listings')}
            activeOpacity={0.85}
          >
            <Text style={styles.viewAllBtnText}>View All Listings</Text>
            <Ionicons name="arrow-forward" size={16} color={Colors.primary} />
          </TouchableOpacity>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* FAB — TODO: restore post listing, temporarily disabled
      <TouchableOpacity style={styles.fab} onPress={() => router.push('/post-listing')} activeOpacity={0.85}>
        <Ionicons name="add" size={28} color="#fff" />
      </TouchableOpacity>
      */}
    </SafeAreaView>
  );
}

function SectionHeader({ title, onSeeAll }: { title: string; onSeeAll: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <TouchableOpacity onPress={onSeeAll}>
        <Text style={styles.seeAll}>See all</Text>
      </TouchableOpacity>
    </View>
  );
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { paddingBottom: 20 },

  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16,
  },
  headerLeft: { gap: 4 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  locationText: { fontSize: 12, color: Colors.textSecondary, fontWeight: '500' },
  greeting: { fontSize: 20, fontWeight: '700', color: Colors.textPrimary },
  avatar: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: Colors.primary,
  },
  avatarInitial: { color: '#fff', fontWeight: '700', fontSize: 16 },

  // zIndex handles iOS; Android also needs elevation to lift this above the
  // sibling cards below, which carry their own elevation from Shadows.
  searchWrap: { marginHorizontal: 20, marginBottom: 20, zIndex: 100, elevation: 20 },
  searchCard: {
    backgroundColor: Colors.surface, borderRadius: 20, padding: 14,
    borderWidth: 1, borderColor: Colors.border, gap: 12, ...Shadows.md,
  },
  askRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderWidth: 1.5, borderColor: Colors.border, borderRadius: 24,
    paddingLeft: 16, paddingRight: 6, paddingVertical: 4,
  },
  askInput: { flex: 1, height: 40, fontSize: 14, color: Colors.textPrimary, padding: 0 },
  askBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, paddingVertical: 8, borderRadius: 20,
  },
  askBtnText: { fontSize: 14, fontWeight: '800', color: Colors.textPrimary },
  askBtnAi: { color: '#3D9CF5' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dividerLine: { flex: 1, height: 1, backgroundColor: Colors.border },
  dividerText: { fontSize: 11, color: Colors.textMuted },
  segment: {
    flexDirection: 'row', backgroundColor: Colors.background,
    borderRadius: 10, padding: 3, alignSelf: 'flex-start',
  },
  segmentBtn: { paddingHorizontal: 22, paddingVertical: 7, borderRadius: 8 },
  segmentBtnActive: { backgroundColor: Colors.surface, ...Shadows.sm },
  segmentText: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary },
  segmentTextActive: { color: Colors.primary },
  sellCta: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    alignSelf: 'center',
    backgroundColor: Colors.primary + '1A',
    paddingHorizontal: 14, paddingVertical: 9,
    borderRadius: 20, marginBottom: 20,
  },
  sellCtaText: { fontSize: 12.5, fontWeight: '600', color: Colors.primary },
  viewAllBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginHorizontal: 20, marginTop: 18,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    borderRadius: 14, paddingVertical: 14,
  },
  viewAllBtnText: { fontSize: 14, fontWeight: '700', color: Colors.textPrimary },

  heroBanner: {
    marginHorizontal: 20, borderRadius: 22,
    padding: 24, marginBottom: 28,
    backgroundColor: Colors.primary,
    overflow: 'hidden', ...Shadows.purple,
  },
  heroContent: { zIndex: 2 },
  heroTag: { fontSize: 10, fontWeight: '700', color: 'rgba(255,255,255,0.7)', letterSpacing: 1.5, marginBottom: 8 },
  heroTitle: { fontSize: 26, fontWeight: '800', color: '#fff', lineHeight: 34, marginBottom: 20 },
  heroBtns: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  heroBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#fff', alignSelf: 'flex-start',
    paddingHorizontal: 16, paddingVertical: 10,
    borderRadius: 12,
  },
  heroBtnText: { fontSize: 13, fontWeight: '700', color: Colors.primaryDark },
  heroPostBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 16, paddingVertical: 10,
    borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)',
  },
  heroPostBtnText: { fontSize: 13, fontWeight: '700', color: '#fff' },
  fab: {
    position: 'absolute', bottom: 90, right: 20,
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: Colors.primary,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: Colors.primary, shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4, shadowRadius: 12, elevation: 8,
  },
  heroCircle1: {
    position: 'absolute', width: 160, height: 160, borderRadius: 80,
    backgroundColor: 'rgba(255,255,255,0.08)',
    right: -40, top: -40, zIndex: 1,
  },
  heroCircle2: {
    position: 'absolute', width: 100, height: 100, borderRadius: 50,
    backgroundColor: 'rgba(255,255,255,0.06)',
    right: 30, bottom: -30, zIndex: 1,
  },

  sectionHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, marginBottom: 14,
  },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary },
  seeAll: { fontSize: 13, color: Colors.primary, fontWeight: '600' },

  typesRow: { paddingHorizontal: 20, gap: 16, marginBottom: 28 },
  typeCard: { alignItems: 'center', gap: 8 },
  typeIcon: {
    width: 62, height: 62, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center',
  },
  typeLabel: { fontSize: 11, fontWeight: '600', color: Colors.textSecondary },

  featuredRow: { paddingHorizontal: 20, paddingBottom: 8 },
  empty: { paddingHorizontal: 20, color: Colors.textMuted, fontSize: 14 },
});
