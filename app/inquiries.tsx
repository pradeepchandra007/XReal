import React, { useEffect, useState } from 'react';
import {
  View, Text, FlatList, StyleSheet, TouchableOpacity, ActivityIndicator, Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { Colors, Shadows } from '@/constants/Colors';

export default function MyInquiriesScreen() {
  const { user } = useAuthStore();
  const [tab, setTab] = useState<'sent' | 'received'>('sent');
  const [sent, setSent] = useState<any[]>([]);
  const [received, setReceived] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    const fetchAll = async () => {
      setLoading(true);

      const { data: sentData } = await supabase
        .from('inquiries')
        .select('*, property:properties(title, city, images)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      const { data: myProps } = await supabase
        .from('properties')
        .select('id')
        .eq('user_id', user.id);

      const propIds = (myProps ?? []).map((p: any) => p.id);
      let receivedData: any[] = [];
      if (propIds.length > 0) {
        const { data } = await supabase
          .from('inquiries')
          .select('*, property:properties(title, city, images)')
          .in('property_id', propIds)
          .order('created_at', { ascending: false });
        receivedData = data ?? [];
      }

      setSent(sentData ?? []);
      setReceived(receivedData);
      setLoading(false);
    };
    fetchAll();
  }, [user]);

  const rows = tab === 'sent' ? sent : received;

  const handlePhonePress = async (inqId: string, phone: string) => {
    const { error } = await supabase.from('inquiries').update({ status: 'answered' }).eq('id', inqId);
    if (error) console.error('mark answered failed:', error.message);
    else setReceived(prev => prev.map(r => r.id === inqId ? { ...r, status: 'answered' } : r));
    Linking.openURL(`tel:${phone}`);
  };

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

      {/* Tabs */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tab, tab === 'sent' && styles.tabActive]}
          onPress={() => setTab('sent')}
        >
          <Text style={[styles.tabText, tab === 'sent' && styles.tabTextActive]}>
            Sent{sent.length > 0 ? ` (${sent.length})` : ''}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, tab === 'received' && styles.tabActive]}
          onPress={() => setTab('received')}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[styles.tabText, tab === 'received' && styles.tabTextActive]}>
              Received{received.length > 0 && received.filter(r => r.status === 'pending').length === 0 ? ` (${received.length})` : ''}
            </Text>
            {received.filter(r => r.status === 'pending').length > 0 && (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadBadgeText}>{received.filter(r => r.status === 'pending').length}</Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : rows.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="mail-outline" size={52} color={Colors.textMuted} />
          <Text style={styles.emptyText}>
            {tab === 'sent' ? 'No inquiries sent yet.' : 'No inquiries received yet.'}
          </Text>
          {tab === 'sent' && (
            <TouchableOpacity onPress={() => router.push('/(tabs)/listings')}>
              <Text style={styles.browseLink}>Browse listings →</Text>
            </TouchableOpacity>
          )}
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

              {tab === 'received' && (
                <View style={styles.buyerRow}>
                  <Ionicons name="person-outline" size={12} color={Colors.textMuted} />
                  <Text style={styles.buyerName}>{item.name}</Text>
                  {item.phone ? (
                    <Text style={styles.buyerContact}>· {item.phone}</Text>
                  ) : null}
                  {item.email ? (
                    <Text style={styles.buyerContact}>· {item.email}</Text>
                  ) : null}
                </View>
              )}

              <Text style={styles.message} numberOfLines={2}>{item.message}</Text>

              <View style={styles.cardBottom}>
                <Text style={styles.metaText}>
                  {new Date(item.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </Text>
                {tab === 'received' && item.phone && (
                  <TouchableOpacity style={styles.callBtn} onPress={() => handlePhonePress(item.id, item.phone)}>
                    <Ionicons name="call" size={17} color="#fff" />
                    <Text style={styles.callBtnText}>Call</Text>
                  </TouchableOpacity>
                )}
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
  tabBar: {
    flexDirection: 'row', marginHorizontal: 16, marginBottom: 16,
    backgroundColor: Colors.surface2 ?? '#F3F4F6', borderRadius: 12, padding: 4,
  },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  tabActive: { backgroundColor: Colors.surface },
  tabText: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary },
  tabTextActive: { color: Colors.textPrimary },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  emptyText: { fontSize: 16, color: Colors.textSecondary },
  browseLink: { fontSize: 14, color: Colors.primary, fontWeight: '600' },
  list: { paddingHorizontal: 16, paddingBottom: 40 },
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
  buyerRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  buyerName: { fontSize: 12, fontWeight: '600', color: Colors.textSecondary },
  buyerContact: { fontSize: 12, color: Colors.primary },
  message: { fontSize: 13, color: Colors.textSecondary, lineHeight: 19 },
  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  metaText: { fontSize: 11, color: Colors.textMuted },
  callBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#22C55E', borderRadius: 14, paddingHorizontal: 18, paddingVertical: 10,
  },
  callBtnText: { fontSize: 15, fontWeight: '700', color: '#fff' },
  unreadBadge: {
    backgroundColor: '#F97316', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2,
  },
  unreadBadgeText: { fontSize: 10, fontWeight: '700', color: '#fff' },
  statusBadge: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1 },
  statusUnread: { backgroundColor: '#FFF7ED', borderColor: '#FED7AA' },
  statusAnswered: { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' },
  statusClosed: { backgroundColor: '#F3F4F6', borderColor: '#E5E7EB' },
  statusText: { fontSize: 10, fontWeight: '600' },
  statusUnreadText: { color: '#C2410C' },
  statusAnsweredText: { color: '#15803D' },
  statusClosedText: { color: '#6B7280' },
});
