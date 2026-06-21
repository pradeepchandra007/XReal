import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  TextInput, Alert, ActivityIndicator, Platform, KeyboardAvoidingView, Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import RazorpayCheckout from 'react-native-razorpay';
import { Colors, Shadows } from '@/constants/Colors';
import { useAuthStore } from '@/store/authStore';
import { supabase } from '@/lib/supabase';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;

const TYPES = [
  { label: 'Apartment', value: 'apartment' },
  { label: 'House',     value: 'house' },
  { label: 'Villa',     value: 'villa' },
  { label: 'Land',      value: 'land' },
];

const AMENITIES = [
  'Swimming Pool', 'Gym / Fitness Center', 'Parking', 'Security / CCTV',
  'Lift / Elevator', 'Power Backup', 'Water Supply 24/7', 'Garden / Park',
  "Children's Play Area", 'Club House', 'Wi-Fi', 'Air Conditioning',
  'Intercom', 'Maintenance Staff', 'Visitor Parking',
];

const LISTING_TYPES = [
  { label: 'For Sale',  value: 'sale' },
  { label: 'For Lease', value: 'lease' },
];

const EMPTY = {
  title: '', description: '', type: 'apartment', listing_type: 'sale',
  price: '', price_unit: 'total', size: '',
  address: '', city: '', state: '', zip: '',
  contact_phone: '',
};

export default function PostListingScreen() {
  const { user } = useAuthStore();
  const [form, setForm] = useState<any>(EMPTY);
  const [images, setImages] = useState<string[]>([]);
  const [amenities, setAmenities] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showPlanPicker, setShowPlanPicker] = useState(false);
  const [pendingPhone, setPendingPhone] = useState('');
  const [pendingToken, setPendingToken] = useState('');
  const [phoneSuggestions, setPhoneSuggestions] = useState<string[]>([]);

  useEffect(() => {
    if (!user) return;
    supabase.from('properties').select('contact_phone').eq('user_id', user.id).not('contact_phone', 'is', null)
      .then(({ data }) => {
        const unique = [...new Set((data ?? []).map((r: any) => r.contact_phone).filter(Boolean))];
        setPhoneSuggestions(unique);
      });
  }, [user]);

  const set = (key: string, val: string) => setForm((f: any) => ({ ...f, [key]: val }));

  const pickImages = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Permission needed', 'Allow photo access to upload images.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 0.8,
    });
    if (result.canceled) return;
    setUploading(true);
    const uploaded: string[] = [];
    for (const asset of result.assets) {
      const ext = (asset.uri.split('.').pop() ?? 'jpg').toLowerCase();
      const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      const path = `properties/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

      const formData = new FormData();
      formData.append('file', { uri: asset.uri, name: `photo.${ext}`, type: mime } as any);

      const { error } = await supabase.storage.from('property-images').upload(path, formData, {
        contentType: mime,
        upsert: false,
      });

      if (error) { console.error('Image upload error:', JSON.stringify(error)); continue; }
      const { data } = supabase.storage.from('property-images').getPublicUrl(path);
      uploaded.push(data.publicUrl);
    }
    setImages(prev => [...prev, ...uploaded]);
    setUploading(false);
  };

  const [amenityInput, setAmenityInput] = useState('');

  const toggleAmenity = (a: string) =>
    setAmenities(prev => prev.includes(a) ? prev.filter(x => x !== a) : [...prev, a]);

  const addCustomAmenity = () => {
    const val = amenityInput.trim();
    if (val && !amenities.includes(val)) {
      setAmenities(prev => [...prev, val]);
      setAmenityInput('');
    }
  };

  const doInsert = async (phone: string) => {
    const [{ error }] = await Promise.all([
      supabase.from('properties').insert({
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
        images,
        features: amenities,
        contact_phone: phone,
        status: 'pending',
        latitude: 0,
        longitude: 0,
        user_id: user!.id,
      }),
      supabase.from('profiles').update({ phone }).eq('id', user!.id),
    ]);
    return error;
  };

  const submit = async () => {
    if (!user) { Alert.alert('Sign in required'); return; }
    if (!form.title.trim()) { Alert.alert('Title required'); return; }
    if (!form.price) { Alert.alert('Price required'); return; }
    if (!form.city.trim())    { Alert.alert('City required'); return; }
    if (!form.address.trim()) { Alert.alert('Address required', 'Please enter a street address.'); return; }
    if (!form.contact_phone.trim()) { Alert.alert('Contact number required', 'Please enter a contact phone number.'); return; }

    setSaving(true);
    const phone = form.contact_phone.trim();

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token ?? '';
    let orderData: any = {};
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/create-razorpay-order`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) { const t = await res.text(); throw new Error(t || `Server error ${res.status}`); }
      orderData = await res.json();
    } catch (e: any) {
      setSaving(false);
      Alert.alert('Error', e.message || 'Could not initiate payment. Please try again.');
      return;
    }
    setSaving(false);

    if (orderData.error) { Alert.alert('Error', orderData.error); return; }

    if (orderData.free) {
      setSaving(true);
      const error = await doInsert(phone);
      setSaving(false);
      if (error) { Alert.alert('Error', error.message); return; }
      Alert.alert('Submitted!', 'Your listing has been submitted for review.', [
        { text: 'OK', onPress: () => router.push('/my-listings') },
      ]);
      return;
    }

    if (orderData.needs_payment) {
      setPendingPhone(phone);
      setPendingToken(token);
      setShowPlanPicker(true);
    }
  };

  const launchPayment = async (plan: 'single' | 'pro') => {
    setShowPlanPicker(false);
    const token = pendingToken;
    const phone = pendingPhone;
    setSaving(true);

    let orderData: any = {};
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/create-razorpay-order`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
      });
      if (!res.ok) { const t = await res.text(); throw new Error(t || `Server error ${res.status}`); }
      orderData = await res.json();
    } catch (e: any) {
      setSaving(false);
      Alert.alert('Error', e.message || 'Could not initiate payment. Please try again.');
      return;
    }
    setSaving(false);

    if (orderData.error) { Alert.alert('Error', orderData.error); return; }

    try {
      const description = plan === 'pro' ? 'Pro Plan — 10 listings for ₹1,200' : 'Listing fee — ₹199';
      const payment = await RazorpayCheckout.open({
        key: orderData.key_id,
        amount: String(orderData.amount),
        currency: orderData.currency,
        name: 'XReal',
        description,
        order_id: orderData.order_id,
        prefill: { contact: phone },
        method: { upi: true, card: true, netbanking: true, wallet: true },
        theme: { color: '#3ECF8E' },
      });

      setSaving(true);
      const verifyRes = await fetch(`${SUPABASE_URL}/functions/v1/verify-razorpay-payment`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          razorpay_order_id: payment.razorpay_order_id,
          razorpay_payment_id: payment.razorpay_payment_id,
          razorpay_signature: payment.razorpay_signature,
          plan,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyData.verified) { setSaving(false); Alert.alert('Error', 'Payment verification failed. Contact support.'); return; }

      const error = await doInsert(phone);
      setSaving(false);
      if (error) { Alert.alert('Error', error.message); return; }
      const msg = plan === 'pro'
        ? 'Payment successful! You have 9 listing credits remaining. Listing submitted for review.'
        : 'Payment successful! Listing submitted for review.';
      Alert.alert('Payment successful!', msg, [
        { text: 'OK', onPress: () => router.push('/my-listings') },
      ]);
    } catch (e: any) {
      if (e.code !== 'PAYMENT_CANCELLED') {
        Alert.alert('Payment failed', e.description ?? 'Please try again.');
      }
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Plan Picker Modal */}
      <Modal visible={showPlanPicker} transparent animationType="fade" onRequestClose={() => setShowPlanPicker(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: Colors.surface, borderRadius: 20, padding: 24 }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: Colors.textPrimary, marginBottom: 4 }}>Choose a plan</Text>
            <Text style={{ fontSize: 14, color: Colors.textSecondary, marginBottom: 20 }}>Your first listing was free. Select a plan to continue.</Text>

            <TouchableOpacity onPress={() => launchPayment('single')}
              style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 12 }}>
              <View>
                <Text style={{ fontWeight: '600', color: Colors.textPrimary }}>Single Listing</Text>
                <Text style={{ fontSize: 13, color: Colors.textSecondary }}>Post 1 listing</Text>
              </View>
              <Text style={{ fontSize: 18, fontWeight: '700', color: Colors.primary }}>₹199</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => launchPayment('pro')}
              style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderRadius: 12, borderWidth: 2, borderColor: Colors.primary, backgroundColor: Colors.primary + '15', marginBottom: 20 }}>
              <View>
                <Text style={{ fontWeight: '600', color: Colors.textPrimary }}>Pro Plan  <Text style={{ fontSize: 11, color: Colors.primary, fontWeight: '700' }}>BEST VALUE</Text></Text>
                <Text style={{ fontSize: 13, color: Colors.textSecondary }}>10 listings — save ₹790</Text>
              </View>
              <Text style={{ fontSize: 18, fontWeight: '700', color: Colors.primary }}>₹5,000</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => setShowPlanPicker(false)}>
              <Text style={{ textAlign: 'center', color: Colors.textSecondary, fontSize: 14 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>

        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
            <Ionicons name="arrow-back" size={22} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.heading}>Post a Listing</Text>
          <View style={{ width: 22 }} />
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>

          {/* Photos */}
          <Section title="Photos">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoRow}>
              {images.map((uri, i) => (
                <View key={i} style={styles.photoThumb}>
                  <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  <TouchableOpacity style={styles.removePhoto} onPress={() => setImages(p => p.filter((_, j) => j !== i))}>
                    <Ionicons name="close-circle" size={20} color="#fff" />
                  </TouchableOpacity>
                  {i === 0 && <View style={styles.coverBadge}><Text style={styles.coverText}>Cover</Text></View>}
                </View>
              ))}
              <TouchableOpacity style={styles.addPhoto} onPress={pickImages} disabled={uploading}>
                {uploading
                  ? <ActivityIndicator color={Colors.primary} />
                  : <><Ionicons name="camera-outline" size={24} color={Colors.primary} /><Text style={styles.addPhotoText}>Add Photos</Text></>
                }
              </TouchableOpacity>
            </ScrollView>
          </Section>

          {/* Basic Info */}
          <Section title="Basic Details">
            <Field label="Title *" value={form.title} onChange={v => set('title', v)} placeholder="e.g. 3BHK Apartment in Banjara Hills" />
            <Field label="Description" value={form.description} onChange={v => set('description', v)} placeholder="Describe the property…" multiline />

            <Text style={styles.fieldLabel}>Property Type</Text>
            <View style={styles.chipRow}>
              {TYPES.map(t => (
                <TouchableOpacity key={t.value} style={[styles.chip, form.type === t.value && styles.chipActive]} onPress={() => set('type', t.value)}>
                  <Text style={[styles.chipText, form.type === t.value && styles.chipTextActive]}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.fieldLabel}>Listing Type</Text>
            <View style={styles.chipRow}>
              {LISTING_TYPES.map(t => (
                <TouchableOpacity key={t.value} style={[styles.chip, form.listing_type === t.value && styles.chipActive]} onPress={() => set('listing_type', t.value)}>
                  <Text style={[styles.chipText, form.listing_type === t.value && styles.chipTextActive]}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </Section>

          {/* Pricing */}
          <Section title="Pricing & Size">
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Field label="Price (₹) *" value={form.price} onChange={v => set('price', v)} placeholder="e.g. 5000000" keyboardType="numeric" />
              </View>
              <View style={{ width: 12 }} />
              <View style={{ width: 110 }}>
                <Text style={styles.fieldLabel}>Per</Text>
                <View style={styles.chipRow}>
                  {['total','sqft','month'].map(u => (
                    <TouchableOpacity key={u} style={[styles.chip, styles.chipSm, form.price_unit === u && styles.chipActive]} onPress={() => set('price_unit', u)}>
                      <Text style={[styles.chipText, styles.chipTextSm, form.price_unit === u && styles.chipTextActive]}>{u}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </View>
            <Field label="Size (sq ft)" value={form.size} onChange={v => set('size', v)} placeholder="e.g. 1200" keyboardType="numeric" />
          </Section>

          {/* Location */}
          <Section title="Location">
            <Field label="Street Address *" value={form.address} onChange={v => set('address', v)} placeholder="Plot 10, MG Road" />
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Field label="City *" value={form.city} onChange={v => set('city', v)} placeholder="Hyderabad" />
              </View>
              <View style={{ width: 12 }} />
              <View style={{ flex: 1 }}>
                <Field label="State" value={form.state} onChange={v => set('state', v)} placeholder="Telangana" />
              </View>
            </View>
            <Field label="ZIP" value={form.zip} onChange={v => set('zip', v)} placeholder="500001" keyboardType="numeric" />
          </Section>

          {/* Contact */}
          <Section title="Contact">
            <Field label="Contact Number *" value={form.contact_phone} onChange={v => set('contact_phone', v)} placeholder="+91 98765 43210" keyboardType="phone-pad" />
            {phoneSuggestions.filter(p => !form.contact_phone || p.includes(form.contact_phone)).length > 0 && (
              <>
                <Text style={styles.contactHintLabel}>Your previous numbers</Text>
                <View style={styles.phoneSuggestions}>
                  {phoneSuggestions.filter(p => !form.contact_phone || p.includes(form.contact_phone)).map(p => (
                    <TouchableOpacity key={p} style={styles.phoneChip} onPress={() => set('contact_phone', p)}>
                      <Text style={styles.phoneChipText}>{p}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}
            <Text style={styles.contactHint}>This number will be shown to interested buyers/tenants.</Text>
          </Section>

          {/* Amenities */}
          <Section title="Amenities">
            <View style={styles.amenityGrid}>
              {AMENITIES.map(a => {
                const selected = amenities.includes(a);
                return (
                  <TouchableOpacity
                    key={a}
                    style={[styles.amenityChip, selected && styles.amenityChipSelected]}
                    onPress={() => toggleAmenity(a)}
                    activeOpacity={0.75}
                  >
                    <View style={[styles.amenityCheckbox, selected && styles.amenityCheckboxSelected]}>
                      {selected && <Ionicons name="checkmark" size={10} color="#fff" />}
                    </View>
                    <Text style={[styles.amenityChipText, selected && styles.amenityChipTextSelected]}>{a}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Custom amenity input */}
            <View style={styles.customAmenityDivider}>
              <Text style={styles.customAmenityLabel}>Add a custom amenity</Text>
              <View style={styles.amenityRow}>
                <TextInput
                  style={styles.amenityInput}
                  value={amenityInput}
                  onChangeText={setAmenityInput}
                  placeholder="e.g. Rooftop Terrace"
                  placeholderTextColor={Colors.textMuted}
                  onSubmitEditing={addCustomAmenity}
                  returnKeyType="done"
                />
                <TouchableOpacity style={styles.amenityAddBtn} onPress={addCustomAmenity}>
                  <Text style={styles.amenityAddText}>Add</Text>
                </TouchableOpacity>
              </View>
              {amenities.filter(a => !AMENITIES.includes(a)).length > 0 && (
                <View style={styles.customChips}>
                  {amenities.filter(a => !AMENITIES.includes(a)).map((a, i) => (
                    <View key={i} style={styles.customChip}>
                      <Text style={styles.amenityChipText}>{a}</Text>
                      <TouchableOpacity onPress={() => setAmenities(p => p.filter(x => x !== a))}>
                        <Ionicons name="close" size={13} color={Colors.textMuted} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </Section>

          <View style={styles.notice}>
            <Ionicons name="information-circle-outline" size={16} color={Colors.textMuted} />
            <Text style={styles.noticeText}>Your listing will be reviewed before going live.</Text>
          </View>

          <TouchableOpacity style={styles.submitBtn} onPress={submit} disabled={saving} activeOpacity={0.85}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Submit Listing</Text>}
          </TouchableOpacity>

          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Field({ label, value, onChange, placeholder, multiline, keyboardType }: any) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.inputMulti]}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={Colors.textMuted}
        multiline={multiline}
        numberOfLines={multiline ? 4 : 1}
        keyboardType={keyboardType ?? 'default'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16 },
  heading: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary },
  body: { paddingHorizontal: 16 },
  section: { backgroundColor: Colors.surface, borderRadius: 16, padding: 16, marginBottom: 14, ...Shadows.sm },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: Colors.textPrimary, marginBottom: 14 },
  fieldWrap: { marginBottom: 12 },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: Colors.textSecondary, marginBottom: 6 },
  input: { borderWidth: 1.5, borderColor: Colors.border, borderRadius: 10, padding: 12, fontSize: 14, color: Colors.textPrimary, backgroundColor: Colors.background },
  inputMulti: { height: 90, textAlignVertical: 'top' },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.background },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: 13, color: Colors.textSecondary, fontWeight: '500' },
  chipTextActive: { color: '#fff' },
  chipSm: { paddingHorizontal: 10, paddingVertical: 6 },
  chipTextSm: { fontSize: 11 },
  photoRow: { gap: 10, paddingBottom: 4 },
  photoThumb: { width: 90, height: 90, borderRadius: 12, overflow: 'hidden', backgroundColor: Colors.border },
  removePhoto: { position: 'absolute', top: 4, right: 4 },
  coverBadge: { position: 'absolute', bottom: 4, left: 4, backgroundColor: Colors.primary, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  coverText: { color: '#fff', fontSize: 9, fontWeight: '700' },
  addPhoto: { width: 90, height: 90, borderRadius: 12, borderWidth: 1.5, borderColor: Colors.primary, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 4 },
  addPhotoText: { fontSize: 10, color: Colors.primary, fontWeight: '600' },
  amenityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  amenityChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.background },
  amenityChipSelected: { borderColor: Colors.primary, backgroundColor: `${Colors.primary}18` },
  amenityCheckbox: { width: 16, height: 16, borderRadius: 4, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center' },
  amenityCheckboxSelected: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  amenityChipText: { fontSize: 12, color: Colors.textSecondary, fontWeight: '500' },
  amenityChipTextSelected: { color: Colors.primary, fontWeight: '600' },
  customAmenityDivider: { borderTopWidth: 1, borderTopColor: Colors.border, marginTop: 12, paddingTop: 12 },
  customAmenityLabel: { fontSize: 11, color: Colors.textMuted, marginBottom: 8 },
  amenityRow: { flexDirection: 'row', gap: 8 },
  amenityInput: { flex: 1, borderWidth: 1.5, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: Colors.textPrimary, backgroundColor: Colors.background },
  amenityAddBtn: { backgroundColor: Colors.primary, borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' },
  amenityAddText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  customChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  customChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.background, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: Colors.border },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  noticeText: { fontSize: 12, color: Colors.textMuted, flex: 1 },
  contactHintLabel: { fontSize: 11, fontWeight: '600', color: Colors.textMuted, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  phoneSuggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  phoneChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, borderWidth: 1.5, borderColor: Colors.primary, backgroundColor: `${Colors.primary}10` },
  phoneChipText: { fontSize: 13, color: Colors.primary, fontWeight: '600' },
  contactHint: { fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  submitBtn: { backgroundColor: Colors.primary, borderRadius: 14, padding: 16, alignItems: 'center' },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
