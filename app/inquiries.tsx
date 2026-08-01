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

export default function MyInquiriesScreen() {
  const { user } = useAuthStore();
  const [sent, setSent] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    const fetchSent = async () => {
      setLoading(true);

      const { data } = await supabase
        .from('inquiries')
        .select('*, property:properties(title, city, images)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      setSent(data ?? []);
      setLoading(false);
    };
    fetchSent();
  }, [user]);

  return (
    <SafeAreaView style={styles.safe}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="arrow-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.heading}>Inquiries</Text>
        <View style={{ width: 22 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : sent.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="mail-outline" size={52} color={Colors.textMuted} />
          <Text style={styles.emptyText}>No inquiries sent yet.</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/listings')}>
            <Text style={styles.browseLink}>Browse listings →</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={sent}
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
                <View style={[
                  styles.statusBadge,
                  item.status === 'answered' ? styles.statusAnswered :
                  item.status === 'closed' ? styles.statusClosed : styles.statusUnread,
                ]}>
                  <Text style={[
                    styles.statusText,
                    item.status === 'answered' ? styles.statusAnsweredText :
                    item.status === 'closed' ? styles.statusClosedText : styles.statusUnreadText,
                  ]}>
                    {item.status === 'pending' ? 'Unread' : item.status === 'answered' ? 'Answered' : 'Closed'}
                  </Text>
                </View>
              </View>

              <Text style={styles.message} numberOfLines={2}>{item.message}</Text>

              <View style={styles.cardBottom}>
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
  list: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40 },
  card: {
    backgroundColor: Colors.surface, borderRadius: 12, padding: 14,
    gap: 8, borderWidth: 1, borderColor: '#E5E7EB',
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
  message: { fontSize: 13, color: Colors.textSecondary, lineHeight: 19 },
  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  metaText: { fontSize: 11, color: Colors.textMuted },
  statusBadge: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1 },
  statusUnread: { backgroundColor: '#FFF7ED', borderColor: '#FED7AA' },
  statusAnswered: { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' },
  statusClosed: { backgroundColor: '#F3F4F6', borderColor: '#E5E7EB' },
  statusText: { fontSize: 10, fontWeight: '600' },
  statusUnreadText: { color: '#C2410C' },
  statusAnsweredText: { color: '#15803D' },
  statusClosedText: { color: '#6B7280' },
});
