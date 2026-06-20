import React, { useCallback, useState } from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Colors, Shadows } from '@/constants/Colors';
import { useAuthStore } from '@/store/authStore';
import { supabase } from '@/lib/supabase';

const STATUS_COLOR: Record<string, string> = {
  active:  Colors.primary,
  pending: '#F0B429',
  sold:    '#A0ABBE',
  leased:  '#8B7FF5',
};

export default function MyListingsScreen() {
  const { user } = useAuthStore();
  const [listings, setListings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    if (!user) return;
    setLoading(true);
    supabase
      .from('properties')
      .select('id, title, city, type, price, price_unit, status, images, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) console.error('My listings error:', error);
        setListings(data ?? []);
        setLoading(false);
      });
  }, [user]));

  return (
    <SafeAreaView style={styles.safe}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="arrow-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.heading}>My Listings</Text>
        <TouchableOpacity onPress={() => router.push('/post-listing')}>
          <Ionicons name="add" size={24} color={Colors.primary} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : listings.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="home-outline" size={52} color={Colors.textMuted} />
          <Text style={styles.emptyText}>No listings yet</Text>
          <TouchableOpacity style={styles.postBtn} onPress={() => router.push('/post-listing')}>
            <Text style={styles.postBtnText}>Post a Listing</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={listings}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={() => router.push(`/property/${item.id}`)}>
              <Image
                source={{ uri: item.images?.[0] }}
                style={styles.thumb}
                contentFit="cover"
              />
              <View style={styles.info}>
                <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
                <View style={styles.row}>
                  <Ionicons name="location-outline" size={11} color={Colors.textMuted} />
                  <Text style={styles.city}>{item.city}</Text>
                </View>
                <Text style={styles.price}>₹{Number(item.price).toLocaleString('en-IN')}
                  <Text style={styles.priceUnit}> /{item.price_unit}</Text>
                </Text>
              </View>
              <View style={[styles.statusBadge, { backgroundColor: `${STATUS_COLOR[item.status] ?? Colors.textMuted}20` }]}>
                <View style={[styles.statusDot, { backgroundColor: STATUS_COLOR[item.status] ?? Colors.textMuted }]} />
                <Text style={[styles.statusText, { color: STATUS_COLOR[item.status] ?? Colors.textMuted }]}>
                  {item.status}
                </Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16 },
  heading: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  emptyText: { fontSize: 16, color: Colors.textSecondary },
  postBtn: { backgroundColor: Colors.primary, borderRadius: 12, paddingHorizontal: 24, paddingVertical: 12, marginTop: 4 },
  postBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  list: { paddingHorizontal: 16, paddingBottom: 40 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surface, borderRadius: 16, padding: 12, gap: 12, ...Shadows.sm },
  thumb: { width: 70, height: 70, borderRadius: 12, backgroundColor: Colors.border },
  info: { flex: 1, gap: 3 },
  title: { fontSize: 14, fontWeight: '600', color: Colors.textPrimary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  city: { fontSize: 12, color: Colors.textMuted },
  price: { fontSize: 14, fontWeight: '700', color: Colors.primary },
  priceUnit: { fontSize: 11, fontWeight: '400', color: Colors.textMuted },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 20 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },
});
