import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  TextInput, Alert, ActivityIndicator, Platform, KeyboardAvoidingView, Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import * as Location from 'expo-location';
import { WebView } from 'react-native-webview';
import { Colors, Shadows } from '@/constants/Colors';
import { useAuthStore } from '@/store/authStore';
import { supabase } from '@/lib/supabase';
import { resizeImage } from '@/lib/imageResize';
import { TILE_URL, TILE_ATTRIBUTION } from '@/lib/tiles';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;

const TYPES = [
  { label: 'Apartment', value: 'apartment' },
  { label: 'House',     value: 'house' },
  { label: 'Villa',     value: 'villa' },
  { label: 'Land',      value: 'land' },
  { label: 'Plot around ORR', value: 'orr_plot' },
  { label: 'Commercial', value: 'commercial' },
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

const BHK_OPTIONS = ['Studio', '1 BHK', '2 BHK', '3 BHK', '4 BHK', '4+ BHK'];
const CONDITION_OPTIONS = [
  { label: 'New Property', value: 'new' },
  { label: 'Resale',       value: 'resale' },
];

const EMPTY = {
  title: '', description: '', type: 'apartment', listing_type: 'sale',
  price: '', price_unit: 'total', size: '',
  address: '', city: '', state: '', zip: '',
  contact_phone: '', bhk: '', property_condition: 'new',
};

function buildLeafletHtml(lat: number, lng: number, hasPin: boolean): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html, body, #map { width:100%; height:100%; }
</style>
</head>
<body>
<div id="map"></div>
<script>
  var map = L.map('map').setView([${lat}, ${lng}], 15);
  L.tileLayer('${TILE_URL}', {
    attribution: '${TILE_ATTRIBUTION}', maxZoom: 19
  }).addTo(map);

  var marker = null;

  function placeMarker(ll) {
    if (marker) { marker.setLatLng(ll); }
    else {
      marker = L.marker(ll, { draggable: true }).addTo(map);
      marker.on('dragend', function(ev) {
        var pos = ev.target.getLatLng();
        window.ReactNativeWebView.postMessage(JSON.stringify({ lat: pos.lat, lng: pos.lng }));
      });
    }
    window.ReactNativeWebView.postMessage(JSON.stringify({ lat: ll.lat ?? ll[0], lng: ll.lng ?? ll[1] }));
  }

  ${hasPin ? `placeMarker(L.latLng(${lat}, ${lng}));` : ''}

  map.on('click', function(e) {
    placeMarker(e.latlng);
  });

  // Listen for jump-to messages from React Native (saved locations / GPS)
  document.addEventListener('message', function(e) { handle(e.data); });
  window.addEventListener('message', function(e) { handle(e.data); });
  function handle(data) {
    try {
      var msg = JSON.parse(data);
      if (msg.type === 'jumpTo') {
        var ll = L.latLng(msg.lat, msg.lng);
        map.setView(ll, 15);
        placeMarker(ll);
      }
    } catch(err) {}
  }
</script>
</body>
</html>`
}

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
  const [plans, setPlans] = useState<any[]>([]);

  // OTP verification
  const [otpSent, setOtpSent] = useState(false);
  const [otpValue, setOtpValue] = useState('');
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [verifiedPhone, setVerifiedPhone] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [otpResendTimer, setOtpResendTimer] = useState(0);

  useEffect(() => {
    supabase.from('plans').select('*').eq('active', true).order('sort_order')
      .then(({ data }) => { if (data) setPlans(data); });
  }, []);

  useEffect(() => {
    if (!user) return;
    supabase.from('properties').select('contact_phone').eq('user_id', user.id).not('contact_phone', 'is', null)
      .then(({ data }) => {
        const unique = [...new Set((data ?? []).map((r: any) => r.contact_phone).filter(Boolean))];
        setPhoneSuggestions(unique);
      });
  }, [user]);

  const [savedLocations, setSavedLocations] = useState<Array<{ label: string; lat: number; lng: number }>>([]);
  useEffect(() => {
    if (!user) return;
    supabase.from('properties')
      .select('address, city, latitude, longitude')
      .eq('user_id', user.id)
      .not('latitude', 'is', null)
      .not('longitude', 'is', null)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data }) => {
        if (!data) return;
        const seen = new Set<string>();
        const unique = data
          .filter((r: any) => r.latitude && r.longitude)
          .filter((r: any) => {
            const key = `${Number(r.latitude).toFixed(3)},${Number(r.longitude).toFixed(3)}`;
            if (seen.has(key)) return false;
            seen.add(key); return true;
          })
          .slice(0, 5)
          .map((r: any) => ({ label: r.address || r.city || 'Saved location', lat: r.latitude, lng: r.longitude }));
        setSavedLocations(unique);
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
      // Downscale before upload — see lib/imageResize.ts. A resized photo is
      // always re-encoded as JPEG, so the extension follows suit.
      const resized = await resizeImage(asset.uri, asset.width, asset.height);
      const ext = resized.skipped
        ? (asset.uri.split('.').pop() ?? 'jpg').toLowerCase()
        : 'jpg';
      const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      const path = `properties/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

      const formData = new FormData();
      formData.append('file', { uri: resized.uri, name: `photo.${ext}`, type: mime } as any);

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

  const [lat, setLat] = useState(0);
  const [lng, setLng] = useState(0);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [tempLat, setTempLat] = useState(17.3850);
  const [tempLng, setTempLng] = useState(78.4867);
  const [tempLocationSet, setTempLocationSet] = useState(false);
  const [detectingLoc, setDetectingLoc] = useState(false);
  const webViewRef = useRef<any>(null);

  const jumpMapTo = (la: number, ln: number) => {
    setTempLat(la); setTempLng(ln); setTempLocationSet(true);
    webViewRef.current?.postMessage(JSON.stringify({ type: 'jumpTo', lat: la, lng: ln }));
  };

  // Auto-center map on user's location when modal opens
  useEffect(() => {
    if (!showMapPicker) return;
    (async () => {
      setDetectingLoc(true);
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          // Small delay so WebView is mounted before we postMessage
          setTimeout(() => jumpMapTo(loc.coords.latitude, loc.coords.longitude), 800);
        }
      } catch {}
      setDetectingLoc(false);
    })();
  }, [showMapPicker]);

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
        bhk: !['land', 'commercial', 'orr_plot'].includes(form.type) ? (form.bhk || null) : null,
        property_condition: form.property_condition || 'new',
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
        latitude: lat || null,
        longitude: lng || null,
        user_id: user!.id,
      }),
      supabase.from('profiles').update({ phone }).eq('id', user!.id),
    ]);
    return error;
  };

  const handlePhoneChange = (value: string) => {
    set('contact_phone', value);
    if (phoneVerified && value !== verifiedPhone) {
      setPhoneVerified(false);
      setOtpSent(false);
      setOtpValue('');
      setOtpError('');
    }
  };

  const sendOtp = async () => {
    const phone = form.contact_phone.trim();
    if (!phone) { setOtpError('Enter a phone number first'); return; }
    setOtpSending(true); setOtpError('');
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`${SUPABASE_URL}/functions/v1/send-otp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session?.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });
    const data = await res.json();
    setOtpSending(false);
    if (data.error) { setOtpError(data.error); return; }
    setOtpSent(true);
    setOtpResendTimer(30);
    const interval = setInterval(() => setOtpResendTimer(t => { if (t <= 1) { clearInterval(interval); return 0; } return t - 1; }), 1000);
  };

  const verifyOtp = async () => {
    if (otpValue.length !== 6) { setOtpError('Enter the 6-digit OTP'); return; }
    setOtpVerifying(true); setOtpError('');
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`${SUPABASE_URL}/functions/v1/verify-otp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session?.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: form.contact_phone.trim(), otp: otpValue }),
    });
    const data = await res.json();
    setOtpVerifying(false);
    if (data.verified) {
      setPhoneVerified(true);
      setVerifiedPhone(form.contact_phone.trim());
      setOtpSent(false);
      setOtpValue('');
    } else {
      setOtpError(data.error ?? 'Invalid OTP. Please try again.');
    }
  };

  const submit = async () => {
    if (!user) { Alert.alert('Sign in required'); return; }
    if (!form.title.trim()) { Alert.alert('Title required'); return; }
    if (!form.price) { Alert.alert('Price required'); return; }
    if (!form.city.trim())    { Alert.alert('City required'); return; }
    if (!form.address.trim()) { Alert.alert('Address required', 'Please enter a street address.'); return; }
    if (!form.contact_phone.trim()) { Alert.alert('Contact number required', 'Please enter a contact phone number.'); return; }
    if (!form.property_condition) { Alert.alert('Required', 'Please select New Property or Resale.'); return; }
    if (!['land', 'commercial', 'orr_plot'].includes(form.type) && !form.bhk) { Alert.alert('Required', 'Please select BHK.'); return; }
    if (!lat || !lng) { Alert.alert('Location required', 'Please pin your property location on the map.'); return; }
    // OTP verification temporarily disabled
    // if (!phoneVerified) { Alert.alert('Verify your number', 'Please verify your contact number with OTP before submitting.'); return; }

    setSaving(true);
    const phone = form.contact_phone.trim();

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token ?? '';
    // Use the existing deployed function just for the free/credits check (no Razorpay order is created)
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

  const launchPayment = async (plan: string) => {
    setShowPlanPicker(false);
    setSaving(true);

    const token = pendingToken;
    const phone = pendingPhone;

    let orderData: any = {};
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/create-phonepe-order`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, source: 'app' }),
      });
      const raw = await res.text();
      try { orderData = JSON.parse(raw); } catch { throw new Error(`Bad response: ${raw}`); }
      if (!res.ok) throw new Error(orderData.error || orderData.message || `Server error ${res.status}`);
    } catch (e: any) {
      setSaving(false);
      Alert.alert('Payment Error', e.message || 'Could not initiate payment. Please try again.');
      return;
    }
    setSaving(false);

    if (orderData.error) { Alert.alert('Payment Error', orderData.error); return; }

    if (!orderData.redirectUrl) {
      Alert.alert('Payment Error', `No redirect URL from PhonePe.\n\nResponse: ${JSON.stringify(orderData)}`);
      return;
    }

    // Open PhonePe hosted checkout in browser
    await WebBrowser.openBrowserAsync(orderData.redirectUrl);

    // Browser closed (user paid, cancelled, or dismissed)
    setSaving(true);
    try {
      const checkPayment = async (attempts = 0): Promise<void> => {
        const verifyRes = await fetch(`${SUPABASE_URL}/functions/v1/check-phonepe-order`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ merchantOrderId: orderData.merchantOrderId, plan }),
        });
        const verifyData = await verifyRes.json();

        if (!verifyData.verified) {
          const state = verifyData.state ?? 'FAILED';
          // Retry up to 3 times (3s apart) if still pending
          if (state === 'PENDING' && attempts < 3) {
            await new Promise(r => setTimeout(r, 3000));
            return checkPayment(attempts + 1);
          }
          setSaving(false);
          if (state === 'PENDING') {
            Alert.alert('Payment Pending', 'Your payment is still processing. We will update your listing once confirmed.');
          } else {
            Alert.alert('Payment Failed', 'The payment was not completed. Please try again.');
          }
          return;
        }

        const error = await doInsert(phone);
        setSaving(false);
        if (error) { Alert.alert('Error', error.message); return; }

        const sp = plans.find((p: any) => p.id === plan);
        const msg = sp && sp.listing_credits > 1
          ? `You have ${sp.listing_credits - 1} listing credits remaining. Listing submitted for review.`
          : 'Listing submitted for review.';
        Alert.alert('Payment Successful!', msg, [
          { text: 'OK', onPress: () => router.push('/my-listings') },
        ]);
      };

      await checkPayment();
    } catch (e: any) {
      setSaving(false);
      Alert.alert('Error', e.message || 'Could not verify payment. Please contact support.');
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

            {plans.map((p: any, i: number) => (
              <TouchableOpacity key={p.id} onPress={() => launchPayment(p.id)}
                style={{
                  flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                  padding: 16, borderRadius: 12, marginBottom: i < plans.length - 1 ? 12 : 20,
                  borderWidth: p.badge ? 2 : 1,
                  borderColor: p.badge ? Colors.primary : Colors.border,
                  backgroundColor: p.badge ? Colors.primary + '15' : 'transparent',
                }}>
                <View>
                  <Text style={{ fontWeight: '600', color: Colors.textPrimary }}>
                    {p.name}{p.badge ? `  ` : ''}
                    {p.badge && <Text style={{ fontSize: 11, color: Colors.primary, fontWeight: '700' }}>{p.badge}</Text>}
                  </Text>
                  <Text style={{ fontSize: 13, color: Colors.textSecondary }}>{p.description}</Text>
                </View>
                <Text style={{ fontSize: 18, fontWeight: '700', color: Colors.primary }}>
                  ₹{(p.price_paise / 100).toLocaleString('en-IN')}
                </Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity onPress={() => setShowPlanPicker(false)}>
              <Text style={{ textAlign: 'center', color: Colors.textSecondary, fontSize: 14 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      {/* Map Location Picker Modal */}
      <Modal visible={showMapPicker} animationType="slide" onRequestClose={() => setShowMapPicker(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: Colors.background }}>
          {/* Header */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border }}>
            <TouchableOpacity onPress={() => setShowMapPicker(false)}>
              <Text style={{ color: Colors.textSecondary, fontSize: 15 }}>Cancel</Text>
            </TouchableOpacity>
            <Text style={{ fontSize: 16, fontWeight: '700', color: Colors.textPrimary }}>Pin Location</Text>
            <TouchableOpacity onPress={async () => {
              setDetectingLoc(true);
              try {
                const { status } = await Location.requestForegroundPermissionsAsync();
                if (status === 'granted') {
                  const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
                  jumpMapTo(loc.coords.latitude, loc.coords.longitude);
                }
              } catch {}
              setDetectingLoc(false);
            }}>
              <Text style={{ color: Colors.primary, fontSize: 15, fontWeight: '600' }}>
                {detectingLoc ? 'Locating…' : '⊙ My Location'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Previously used locations */}
          {savedLocations.length > 0 && (
            <View style={{ paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: Colors.textPrimary, marginBottom: 6 }}>Select a previously used location</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {savedLocations.map((loc, i) => (
                  <TouchableOpacity key={i}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border }}
                    onPress={() => jumpMapTo(loc.lat, loc.lng)}>
                    <Text style={{ fontSize: 11 }}>📍</Text>
                    <Text style={{ fontSize: 12, color: Colors.textSecondary, maxWidth: 140 }} numberOfLines={1}>{loc.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Map */}
          <WebView
            ref={webViewRef}
            style={{ flex: 1 }}
            originWhitelist={['*']}
            javaScriptEnabled
            source={{ html: buildLeafletHtml(tempLat, tempLng, tempLocationSet) }}
            onMessage={e => {
              try {
                const { lat, lng } = JSON.parse(e.nativeEvent.data);
                setTempLat(lat);
                setTempLng(lng);
                setTempLocationSet(true);
              } catch {}
            }}
          />

          {/* Hint + Confirm */}
          <View style={{ paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: 1, borderTopColor: Colors.border, gap: 10 }}>
            <Text style={{ fontSize: 12, color: Colors.textMuted, textAlign: 'center' }}>
              {tempLocationSet ? 'Drag the pin or tap to adjust' : 'Tap on the map to set your property location'}
            </Text>
            {tempLocationSet && (
              <Text style={{ fontSize: 12, color: Colors.textSecondary, textAlign: 'center', fontWeight: '500' }}>
                📍 {tempLat.toFixed(5)}, {tempLng.toFixed(5)}
              </Text>
            )}
            <TouchableOpacity
              style={[styles.submitBtn, { marginTop: 0, opacity: tempLocationSet ? 1 : 0.4 }]}
              onPress={() => {
                if (!tempLocationSet) return;
                setLat(tempLat); setLng(tempLng); setShowMapPicker(false);
              }}
              activeOpacity={0.85}
            >
              <Text style={styles.submitText}>Confirm Location</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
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

            <Text style={styles.fieldLabel}>New or Resale</Text>
            <View style={styles.chipRow}>
              {CONDITION_OPTIONS.map(c => (
                <TouchableOpacity key={c.value} style={[styles.chip, form.property_condition === c.value && styles.chipActive]} onPress={() => set('property_condition', c.value)}>
                  <Text style={[styles.chipText, form.property_condition === c.value && styles.chipTextActive]}>{c.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {!['land', 'commercial', 'orr_plot'].includes(form.type) && (
              <>
                <Text style={styles.fieldLabel}>BHK</Text>
                <View style={[styles.chipRow, { flexWrap: 'wrap' }]}>
                  {BHK_OPTIONS.map(b => (
                    <TouchableOpacity key={b} style={[styles.chip, form.bhk === b && styles.chipActive]} onPress={() => set('bhk', form.bhk === b ? '' : b)}>
                      <Text style={[styles.chipText, form.bhk === b && styles.chipTextActive]}>{b}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}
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

            {/* Map location picker */}
            <TouchableOpacity
              style={styles.mapPickerBtn}
              onPress={async () => {
                if (lat) { setTempLat(lat); setTempLng(lng); setTempLocationSet(true); }
                else { setTempLocationSet(false); }
                setShowMapPicker(true);
                // Auto-detect if no location set yet
                if (!lat) {
                  try {
                    const { status } = await Location.requestForegroundPermissionsAsync();
                    if (status === 'granted') {
                      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
                      setTempLat(loc.coords.latitude);
                      setTempLng(loc.coords.longitude);
                      setTempLocationSet(true);
                    }
                  } catch {}
                }
              }}
              activeOpacity={0.8}
            >
              <Ionicons name="map-outline" size={16} color={lat ? Colors.primary : Colors.textMuted} />
              <Text style={[styles.mapPickerBtnText, lat && { color: Colors.primary }]}>
                {lat ? `📍 ${lat.toFixed(5)}, ${lng.toFixed(5)}` : 'Pin location on map'}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={Colors.textMuted} />
            </TouchableOpacity>
          </Section>

          {/* Contact */}
          <Section title="Contact">
            {/* Phone input row */}
            <View style={{ marginBottom: 8 }}>
              <Text style={styles.fieldLabel}>Contact Number *</Text>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <TextInput
                  style={[styles.input, { flex: 1, opacity: phoneVerified ? 0.6 : 1 }]}
                  value={form.contact_phone}
                  onChangeText={handlePhoneChange}
                  placeholder="+91 98765 43210"
                  keyboardType="phone-pad"
                  editable={!phoneVerified}
                />
                {/* OTP verification temporarily disabled */}
              </View>
            </View>

            {/* Previous numbers */}
            {!phoneVerified && phoneSuggestions.filter(p => !form.contact_phone || p.includes(form.contact_phone)).length > 0 && (
              <>
                <Text style={styles.contactHintLabel}>Your previous numbers</Text>
                <View style={styles.phoneSuggestions}>
                  {phoneSuggestions.filter(p => !form.contact_phone || p.includes(form.contact_phone)).map(p => (
                    <TouchableOpacity key={p} style={styles.phoneChip} onPress={() => handlePhoneChange(p)}>
                      <Text style={styles.phoneChipText}>{p}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            {/* OTP input — temporarily disabled */}
            {false && otpSent && !phoneVerified && (
              <View style={{ marginTop: 8, gap: 8 }}>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <TextInput
                    style={[styles.input, { flex: 1, letterSpacing: 6, fontFamily: 'monospace', fontSize: 18 }]}
                    value={otpValue}
                    onChangeText={v => setOtpValue(v.replace(/\D/g, '').slice(0, 6))}
                    placeholder="------"
                    keyboardType="number-pad"
                    maxLength={6}
                    autoFocus
                  />
                  <TouchableOpacity
                    onPress={verifyOtp}
                    disabled={otpVerifying || otpValue.length !== 6}
                    style={[styles.otpBtn, (otpVerifying || otpValue.length !== 6) && { opacity: 0.5 }]}
                  >
                    <Text style={styles.otpBtnText}>{otpVerifying ? 'Checking…' : 'Verify'}</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.contactHint}>
                  OTP sent to {form.contact_phone}.{' '}
                  {otpResendTimer > 0
                    ? `Resend in ${otpResendTimer}s`
                    : <Text onPress={sendOtp} style={{ color: Colors.primary, fontWeight: '600' }}>Resend OTP</Text>}
                </Text>
              </View>
            )}

            {/* OTP error + hint temporarily hidden */}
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
  otpBtn: { backgroundColor: Colors.primary, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, justifyContent: 'center' },
  otpBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  verifiedBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#BBF7D0' },
  verifiedText: { fontSize: 12, fontWeight: '600', color: '#15803D' },
  submitBtn: { backgroundColor: Colors.primary, borderRadius: 14, padding: 16, alignItems: 'center' },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  mapPickerBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderColor: Colors.border, borderRadius: 10, padding: 12, backgroundColor: Colors.background },
  mapPickerBtnText: { flex: 1, fontSize: 14, color: Colors.textMuted, fontWeight: '500' },
});
