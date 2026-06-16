import React, { useEffect } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  FlatList, Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Shadows } from '@/constants/Colors';
import { PropertyCard } from '@/components/property/PropertyCard';
import { usePropertyStore } from '@/store/propertyStore';
import { useAuthStore } from '@/store/authStore';

const TYPES = [
  { label: 'Office', icon: 'business-outline', value: 'office' },
  { label: 'Retail', icon: 'storefront-outline', value: 'retail' },
  { label: 'Industrial', icon: 'construct-outline', value: 'industrial' },
  { label: 'Land', icon: 'leaf-outline', value: 'land' },
  { label: 'Mixed', icon: 'layers-outline', value: 'mixed' },
];

export default function HomeScreen() {
  const { featured, savedIds, loadFeatured, toggleSaved } = usePropertyStore();
  const { user } = useAuthStore();

  useEffect(() => { loadFeatured(); }, []);

  const handleToggleSave = (propertyId: string) => {
    if (!user) { router.push('/(auth)/sign-in'); return; }
    toggleSaved(user.id, propertyId);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Good {greeting()},</Text>
            <Text style={styles.name}>{user?.name ?? 'Explorer'} 👋</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/(auth)/sign-in')} style={styles.avatarBtn}>
            <Ionicons name="person-circle-outline" size={36} color={Colors.primary} />
          </TouchableOpacity>
        </View>

        {/* Hero Search */}
        <TouchableOpacity
          style={styles.heroBanner}
          onPress={() => router.push('/(tabs)/listings')}
          activeOpacity={0.9}
        >
          <Text style={styles.heroTitle}>Find Your Next{'\n'}Commercial Property</Text>
          <View style={styles.heroSearchBar}>
            <Ionicons name="search-outline" size={16} color={Colors.textMuted} />
            <Text style={styles.heroSearchText}>City, address, or type…</Text>
          </View>
        </TouchableOpacity>

        {/* Property Types */}
        <View style={styles.section}>
          <SectionHeader title="Browse by Type" onSeeAll={() => router.push('/(tabs)/listings')} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typesRow}>
            {TYPES.map((t) => (
              <TouchableOpacity
                key={t.value}
                style={styles.typeCard}
                onPress={() => router.push({ pathname: '/(tabs)/listings', params: { type: t.value } })}
                activeOpacity={0.8}
              >
                <View style={[styles.typeIcon, { backgroundColor: `${(Colors as any)[t.value]}20` }]}>
                  <Ionicons name={t.icon as any} size={22} color={(Colors as any)[t.value]} />
                </View>
                <Text style={styles.typeLabel}>{t.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Featured Listings */}
        <View style={styles.section}>
          <SectionHeader title="Featured Listings" onSeeAll={() => router.push('/(tabs)/listings')} />
          {featured.length === 0 ? (
            <Text style={styles.empty}>No featured listings yet.</Text>
          ) : (
            <View style={styles.featuredClip}>
              <FlatList
                data={featured}
                keyExtractor={(p) => p.id}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.featuredRow}
                ItemSeparatorComponent={() => <View style={{ width: 14 }} />}
                renderItem={({ item }) => (
                  <PropertyCard
                    property={item}
                    isSaved={savedIds.has(item.id)}
                    onToggleSave={() => handleToggleSave(item.id)}
                  />
                )}
              />
            </View>
          )}
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>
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
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  greeting: { fontSize: 13, color: Colors.textSecondary },
  name: { fontSize: 22, fontWeight: '700', color: Colors.textPrimary },
  avatarBtn: {},
  heroBanner: {
    marginHorizontal: 20, marginTop: 16, marginBottom: 28, backgroundColor: Colors.primary,
    borderRadius: 20, padding: 24, ...Shadows.lg,
  },
  heroTitle: { fontSize: 24, fontWeight: '800', color: '#fff', lineHeight: 32, marginBottom: 16 },
  heroSearchBar: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, gap: 8,
  },
  heroSearchText: { fontSize: 14, color: Colors.textMuted },
  section: { marginBottom: 28 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginBottom: 14 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary },
  seeAll: { fontSize: 13, color: Colors.primary, fontWeight: '600' },
  typesRow: { paddingHorizontal: 20, gap: 12 },
  typeCard: { alignItems: 'center', gap: 8 },
  typeIcon: { width: 60, height: 60, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  typeLabel: { fontSize: 12, fontWeight: '600', color: Colors.textPrimary },
  featuredClip: { overflow: 'hidden' },
  featuredRow: { paddingHorizontal: 20, paddingBottom: 8 },
  empty: { paddingHorizontal: 20, color: Colors.textMuted, fontSize: 14 },
});
