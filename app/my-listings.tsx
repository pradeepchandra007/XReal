import React, { useCallback, useRef, useState } from 'react';
import {
  View, Text, FlatList, StyleSheet, TouchableOpacity,
  ActivityIndicator, Alert, Modal, ScrollView, TextInput,
  KeyboardAvoidingView, Platform, Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Colors, Shadows } from '@/constants/Colors';
import { useAuthStore } from '@/store/authStore';
import { supabase } from '@/lib/supabase';
import { resizeImage } from '@/lib/imageResize';
import { typeLabel } from '@/lib/propertyTypes';

const STATUS_COLOR: Record<string, string> = {
  active:   Colors.primary,
  pending:  '#F0B429',
  rejected: Colors.error,
  sold:     '#A0ABBE',
};

const TYPES = ['apartment', 'house', 'villa', 'land', 'orr_plot', 'commercial'];
const LISTING_TYPES = [{ label: 'For Sale', value: 'sale' }, { label: 'For Lease', value: 'lease' }];

function fmt(price: number, unit?: string): string {
  const n = Number(price);
  const base = n >= 10000000 ? `₹${(n / 10000000).toFixed(2).replace(/\.?0+$/, '')}Cr`
             : n >= 100000   ? `₹${(n / 100000).toFixed(2).replace(/\.?0+$/, '')}L`
             : `₹${n.toLocaleString('en-IN')}`;
  if (unit === 'sqft') return `${base}/SF`;
  if (unit === 'month') return `${base}/mo`;
  return base;
}

export default function MyListingsScreen() {
  const { user } = useAuthStore();
  const [listings, setListings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit modal
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  async function load() {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('properties')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    if (error) console.error('My listings error:', error);
    setListings(data ?? []);
    setLoading(false);
  }

  useFocusEffect(useCallback(() => { load(); }, [user]));

  // Edit
  function openEdit(p: any) {
    setForm({
      title: p.title ?? '',
      description: p.description ?? '',
      type: p.type ?? 'apartment',
      listing_type: p.listing_type ?? 'sale',
      price: String(p.price ?? ''),
      price_unit: p.price_unit ?? 'total',
      size: String(p.size ?? ''),
      address: p.address ?? '',
      city: p.city ?? '',
      state: p.state ?? '',
      zip: p.zip ?? '',
      contact_phone: p.contact_phone ?? '',
      images: p.images ?? [],
    });
    setEditing(p);
  }

  const setF = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  async function pickImages() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 0.8,
    });
    if (result.canceled) return;
    setUploading(true);
    const urls: string[] = [];
    for (const asset of result.assets) {
      // Downscale before upload — see lib/imageResize.ts
      const resized = await resizeImage(asset.uri, asset.width, asset.height);
      const ext = resized.skipped ? (asset.uri.split('.').pop() ?? 'jpg') : 'jpg';
      const path = `properties/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const response = await fetch(resized.uri);
      const blob = await response.blob();
      const { error } = await supabase.storage.from('property-images').upload(path, blob, { contentType: `image/${ext}` });
      if (error) continue;
      const { data } = supabase.storage.from('property-images').getPublicUrl(path);
      urls.push(data.publicUrl);
    }
    setF('images', [...(form.images ?? []), ...urls]);
    setUploading(false);
  }

  async function saveEdit() {
    if (!form.title.trim()) { Alert.alert('Required', 'Title is required'); return; }
    if (!form.price) { Alert.alert('Required', 'Price is required'); return; }
    setSaving(true);
    const { error } = await supabase.from('properties').update({
      title: form.title.trim(),
      description: form.description.trim(),
      type: form.type,
      listing_type: form.listing_type,
      price: Number(form.price),
      price_unit: form.price_unit,
      size: Number(form.size) || 0,
      address: form.address.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      zip: form.zip.trim(),
      contact_phone: form.contact_phone.trim() || null,
      images: form.images,
    }).eq('id', editing.id).eq('user_id', user!.id);
    setSaving(false);
    if (error) { Alert.alert('Error', error.message); return; }
    setEditing(null);
    load();
  }

  // Delete
  function confirmDelete(p: any) {
    Alert.alert(
      'Delete Listing',
      `Are you sure you want to delete "${p.title}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: async () => {
            await supabase.from('properties').delete().eq('id', p.id).eq('user_id', user!.id);
            load();
          },
        },
      ]
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="arrow-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.heading}>My Listings</Text>
        {/* TODO: restore post listing — temporarily disabled
        <TouchableOpacity onPress={() => router.push('/post-listing')}>
          <Ionicons name="add" size={24} color={Colors.primary} />
        </TouchableOpacity>
        */}
        <View style={{ width: 24 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : listings.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="home-outline" size={52} color={Colors.textMuted} />
          <Text style={styles.emptyText}>No listings yet</Text>
          {/* TODO: restore post listing — temporarily disabled
          <TouchableOpacity style={styles.postBtn} onPress={() => router.push('/post-listing')}>
            <Text style={styles.postBtnText}>Post a Listing</Text>
          </TouchableOpacity>
          */}
        </View>
      ) : (
        <FlatList
          data={listings}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.card}
              activeOpacity={0.85}
              onPress={() => router.push(`/property/${item.id}`)}
            >
              {item.images?.[0] ? (
                <Image source={{ uri: item.images[0] }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, styles.thumbPlaceholder]}>
                  <Ionicons name="home-outline" size={24} color={Colors.textMuted} />
                </View>
              )}
              <View style={styles.info}>
                <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
                <View style={styles.row}>
                  <Ionicons name="location-outline" size={11} color={Colors.textMuted} />
                  <Text style={styles.city} numberOfLines={1}>{[item.address, item.city].filter(Boolean).join(', ')}</Text>
                </View>
                <Text style={styles.price}>{fmt(item.price ?? 0, item.price_unit)}</Text>
                <View style={[styles.statusBadge, { backgroundColor: `${STATUS_COLOR[item.status] ?? Colors.textMuted}20` }]}>
                  <View style={[styles.statusDot, { backgroundColor: STATUS_COLOR[item.status] ?? Colors.textMuted }]} />
                  <Text style={[styles.statusText, { color: STATUS_COLOR[item.status] ?? Colors.textMuted }]}>
                    {item.status}
                  </Text>
                </View>
              </View>
              <View style={styles.actions}>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => openEdit(item)}
                  hitSlop={6}
                >
                  <Ionicons name="pencil-outline" size={16} color={Colors.primary} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.actionBtnRed]}
                  onPress={() => confirmDelete(item)}
                  hitSlop={6}
                >
                  <Ionicons name="trash-outline" size={16} color={Colors.error} />
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      {/* Edit Modal */}
      <Modal visible={!!editing} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setEditing(null)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <SafeAreaView style={styles.modalSafe}>
            {/* Modal header */}
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setEditing(null)} hitSlop={10}>
                <Ionicons name="close" size={22} color={Colors.textPrimary} />
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Edit Listing</Text>
              <TouchableOpacity onPress={saveEdit} disabled={saving} hitSlop={10}>
                {saving
                  ? <ActivityIndicator size="small" color={Colors.primary} />
                  : <Text style={styles.saveBtn}>Save</Text>}
              </TouchableOpacity>
            </View>

            {form && (
              <ScrollView contentContainerStyle={styles.modalBody} showsVerticalScrollIndicator={false}>

                {/* Images */}
                <Text style={styles.sectionLabel}>Photos</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
                  <View style={{ flexDirection: 'row', gap: 10, paddingVertical: 4 }}>
                    {(form.images ?? []).map((url: string, i: number) => (
                      <View key={i} style={styles.imgWrap}>
                        <Image source={{ uri: url }} style={styles.imgThumb} contentFit="cover" />
                        {i === 0 && (
                          <View style={styles.coverBadge}><Text style={styles.coverText}>Cover</Text></View>
                        )}
                        <TouchableOpacity
                          style={styles.imgRemove}
                          onPress={() => setF('images', form.images.filter((_: string, j: number) => j !== i))}
                        >
                          <Ionicons name="close" size={12} color="#fff" />
                        </TouchableOpacity>
                      </View>
                    ))}
                    <TouchableOpacity style={styles.addImgBtn} onPress={pickImages} disabled={uploading}>
                      {uploading
                        ? <ActivityIndicator size="small" color={Colors.primary} />
                        : <Ionicons name="add" size={24} color={Colors.primary} />}
                    </TouchableOpacity>
                  </View>
                </ScrollView>

                {/* Fields */}
                <Field label="Title *" value={form.title} onChange={v => setF('title', v)} placeholder="e.g. 3BHK Apartment in Banjara Hills" />
                <Field label="Description" value={form.description} onChange={v => setF('description', v)} placeholder="Describe the property..." multiline />

                <Text style={styles.sectionLabel}>Property Type</Text>
                <View style={styles.chips}>
                  {TYPES.map(t => (
                    <TouchableOpacity key={t} onPress={() => setF('type', t)}
                      style={[styles.chip, form.type === t && styles.chipActive]}>
                      <Text style={[styles.chipText, form.type === t && styles.chipTextActive]}>{typeLabel(t)}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.sectionLabel}>Listing Type</Text>
                <View style={styles.chips}>
                  {LISTING_TYPES.map(lt => (
                    <TouchableOpacity key={lt.value} onPress={() => setF('listing_type', lt.value)}
                      style={[styles.chip, form.listing_type === lt.value && styles.chipActive]}>
                      <Text style={[styles.chipText, form.listing_type === lt.value && styles.chipTextActive]}>{lt.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Field label="Price (₹) *" value={form.price} onChange={v => setF('price', v)} placeholder="5000000" keyboardType="numeric" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Per</Text>
                    <View style={styles.chips}>
                      {['total', 'sqft', 'month'].map(u => (
                        <TouchableOpacity key={u} onPress={() => setF('price_unit', u)}
                          style={[styles.chip, styles.chipSm, form.price_unit === u && styles.chipActive]}>
                          <Text style={[styles.chipText, form.price_unit === u && styles.chipTextActive]}>{u}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </View>

                <Field label="Size (sq ft)" value={form.size} onChange={v => setF('size', v)} placeholder="1200" keyboardType="numeric" />
                <Field label="Street Address" value={form.address} onChange={v => setF('address', v)} placeholder="Plot 10, MG Road" />
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Field label="City" value={form.city} onChange={v => setF('city', v)} placeholder="Hyderabad" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Field label="State" value={form.state} onChange={v => setF('state', v)} placeholder="Telangana" />
                  </View>
                </View>
                <Field label="ZIP" value={form.zip} onChange={v => setF('zip', v)} placeholder="500001" keyboardType="numeric" />
                <Field label="Contact Number" value={form.contact_phone} onChange={v => setF('contact_phone', v)} placeholder="+91 98765 43210" keyboardType="phone-pad" />

                <View style={{ height: 40 }} />
              </ScrollView>
            )}
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

function Field({ label, value, onChange, placeholder, multiline, keyboardType }: {
  label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; multiline?: boolean; keyboardType?: any;
}) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={Colors.textMuted}
        multiline={multiline}
        numberOfLines={multiline ? 4 : 1}
        keyboardType={keyboardType ?? 'default'}
        style={[styles.input, multiline && styles.inputMulti]}
      />
    </View>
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
  thumb: { width: 72, height: 72, borderRadius: 12, backgroundColor: Colors.border },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, gap: 3 },
  title: { fontSize: 14, fontWeight: '600', color: Colors.textPrimary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  city: { fontSize: 11, color: Colors.textMuted, flex: 1 },
  price: { fontSize: 14, fontWeight: '700', color: Colors.primary, marginTop: 2 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, alignSelf: 'flex-start', marginTop: 2 },
  statusDot: { width: 5, height: 5, borderRadius: 3 },
  statusText: { fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },
  actions: { gap: 8, justifyContent: 'center' },
  actionBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: `${Colors.primary}15`, alignItems: 'center', justifyContent: 'center' },
  actionBtnRed: { backgroundColor: `${Colors.error}15` },

  // Modal
  modalSafe: { flex: 1, backgroundColor: Colors.background },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.surface },
  modalTitle: { fontSize: 17, fontWeight: '700', color: Colors.textPrimary },
  saveBtn: { fontSize: 15, fontWeight: '700', color: Colors.primary },
  modalBody: { padding: 20 },

  sectionLabel: { fontSize: 11, fontWeight: '700', color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10, marginTop: 4 },
  fieldLabel: { fontSize: 11, fontWeight: '700', color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 },
  input: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, color: Colors.textPrimary },
  inputMulti: { height: 100, textAlignVertical: 'top', paddingTop: 12 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface },
  chipSm: { paddingHorizontal: 10, paddingVertical: 6 },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary, textTransform: 'capitalize' },
  chipTextActive: { color: '#fff' },

  imgWrap: { position: 'relative', width: 80, height: 80 },
  imgThumb: { width: 80, height: 80, borderRadius: 12, backgroundColor: Colors.border },
  coverBadge: { position: 'absolute', bottom: 4, left: 4, backgroundColor: Colors.primary, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2 },
  coverText: { fontSize: 8, fontWeight: '800', color: '#fff' },
  imgRemove: { position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  addImgBtn: { width: 80, height: 80, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed', borderColor: Colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.surface },
});
