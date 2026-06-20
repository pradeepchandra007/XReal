import React, { useEffect, useState } from 'react';
import {
  View, Text, FlatList, StyleSheet, TouchableOpacity, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { Colors, Shadows } from '@/constants/Colors';

const STATUS_COLOR: Record<string, string> = {
  pending:  '#F0B429',
  replied:  '#3D9CF5',
  closed:   '#A0ABBE',
};

export default function MyInquiriesScreen() {
  const { user } = useAuthStore();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('inquiries')
      .select('*, property:properties(title, city, images)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) console.error('My inquiries error:', error);
        setRows(data ?? []);
        setLoading(false);
      });
  }, [user]);

  return (
    <SafeAreaView style={styles.safe}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="arrow-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.heading}>My Inquiries</Text>
        <View style={{ width: 22 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : rows.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="mail-outline" size={52} color={Colors.textMuted} />
          <Text style={styles.emptyText}>No inquiries yet.</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/listings')}>
            <Text style={styles.browseLink}>Browse listings →</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={r => r.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.card}
              activeOpacity={0.85}
              onPress={() => router.push(`/property/${item.property_id}`)}
            >
              <View style={styles.cardTop}>
                <View style={[styles.iconWrap, item.type === 'call' && styles.iconWrapCall]}>
                  <Ionicons name={item.type === 'call' ? 'call-outline' : 'mail-outline'} size={18} color={item.type === 'call' ? Colors.success : Colors.primary} />
                </View>
                <View style={styles.cardInfo}>
                  <Text style={styles.propertyTitle} numberOfLines={1}>
                    {item.property?.title ?? 'Unknown property'}
                  </Text>
                  <Text style={styles.propertyCity} numberOfLines={1}>
                    {item.property?.city ?? ''}
                  </Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: `${STATUS_COLOR[item.status] ?? Colors.textMuted}20` }]}>
                  <View style={[styles.statusDot, { backgroundColor: STATUS_COLOR[item.status] ?? Colors.textMuted }]} />
                  <Text style={[styles.statusText, { color: STATUS_COLOR[item.status] ?? Colors.textMuted }]}>
                    {item.status}
                  </Text>
                </View>
              </View>

              <Text style={styles.message} numberOfLines={2}>{item.message}</Text>

              <View style={styles.cardBottom}>
                <Ionicons name="call-outline" size={12} color={Colors.textMuted} />
                <Text style={styles.metaText}>{item.phone}</Text>
                <Text style={styles.dot}>·</Text>
                <Text style={styles.metaText}>
                  {new Date(item.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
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
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 16,
  },
  heading: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  emptyText: { fontSize: 16, color: Colors.textSecondary },
  browseLink: { fontSize: 14, color: Colors.primary, fontWeight: '600' },
  list: { paddingHorizontal: 16, paddingBottom: 40 },
  card: {
    backgroundColor: Colors.surface, borderRadius: 16, padding: 16,
    gap: 10, ...Shadows.sm,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWrap: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: Colors.primaryDim, alignItems: 'center', justifyContent: 'center',
  },
  iconWrapCall: { backgroundColor: 'rgba(62,207,142,0.12)' },
  cardInfo: { flex: 1 },
  propertyTitle: { fontSize: 14, fontWeight: '600', color: Colors.textPrimary },
  propertyCity: { fontSize: 12, color: Colors.textMuted, marginTop: 1 },
  statusBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 20,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 11, fontWeight: '600', textTransform: 'capitalize' },
  message: { fontSize: 13, color: Colors.textSecondary, lineHeight: 19 },
  cardBottom: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { fontSize: 11, color: Colors.textMuted },
  dot: { color: Colors.textMuted, fontSize: 11 },
});
