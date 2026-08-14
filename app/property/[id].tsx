import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  Dimensions, Alert, TextInput, Modal, KeyboardAvoidingView, Platform, Share, Linking,
  FlatList, StatusBar,
} from 'react-native';
// react-native's own SafeAreaView is iOS-only and has no `edges` prop
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { WebView } from 'react-native-webview';
import { useLocalSearchParams, router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Shadows } from '@/constants/Colors';
import { Button } from '@/components/common/Button';
import { fetchPropertyById } from '@/lib/api';
import { submitInquiry } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { isValidPhone, PHONE_ERROR, readLocalPhones, fetchAccountPhones } from '@/lib/phone';
import { usePropertyStore } from '@/store/propertyStore';
import { useAuthStore } from '@/store/authStore';
import type { Property } from '@/types';
import { TILE_URL, TILE_ATTRIBUTION } from '@/lib/tiles';

const { width } = Dimensions.get('window');

function getAmenityIcon(name: string): any {
  const n = name.toLowerCase();
  if (n.includes('pool') || n.includes('swim'))          return 'water-outline';
  if (n.includes('gym') || n.includes('fitness'))        return 'barbell-outline';
  if (n.includes('park'))                                return 'car-outline';
  if (n.includes('wifi') || n.includes('internet') || n.includes('fiber')) return 'wifi-outline';
  if (n.includes('power') || n.includes('backup') || n.includes('generator')) return 'flash-outline';
  if (n.includes('security') || n.includes('cctv') || n.includes('guard'))   return 'shield-checkmark-outline';
  if (n.includes('lift') || n.includes('elevator'))      return 'arrow-up-outline';
  if (n.includes('garden') || n.includes('park') || n.includes('lawn'))      return 'leaf-outline';
  if (n.includes('club') || n.includes('lounge'))        return 'people-outline';
  if (n.includes('cafe') || n.includes('cafeteria') || n.includes('food'))   return 'cafe-outline';
  if (n.includes('air') || n.includes('ac') || n.includes('hvac'))           return 'snow-outline';
  if (n.includes('water') || n.includes('supply'))       return 'water-outline';
  if (n.includes('solar') || n.includes('green'))        return 'sunny-outline';
  if (n.includes('balcon') || n.includes('terrace'))     return 'partly-sunny-outline';
  if (n.includes('pet'))                                 return 'paw-outline';
  if (n.includes('play') || n.includes('kids'))          return 'game-controller-outline';
  if (n.includes('store') || n.includes('storage'))      return 'cube-outline';
  if (n.includes('gas'))                                 return 'flame-outline';
  if (n.includes('cctv') || n.includes('camera'))        return 'videocam-outline';
  if (n.includes('concierge') || n.includes('reception')) return 'person-outline';
  if (n.includes('wheelchair') || n.includes('access'))  return 'accessibility-outline';
  if (n.includes('ev') || n.includes('charging'))        return 'battery-charging-outline';
  return 'checkmark-circle-outline';
}

// Jitter the coordinates deterministically (based on lat/lng) so the same
// listing always fuzzes to the same spot, but the true point isn't revealed.
function fuzzyCenter(lat: number, lng: number): [number, number] {
  const seed = Math.abs(Math.sin(lat * 12.9898 + lng * 78.233) * 43758.5453) % 1;
  const seed2 = Math.abs(Math.sin(lat * 45.164 + lng * 21.317) * 21563.231) % 1;
  const angle = seed * Math.PI * 2;
  const dist = 0.0015 + seed2 * 0.0015; // roughly 150-300m offset
  return [lat + Math.cos(angle) * dist, lng + Math.sin(angle) * dist];
}

function buildStaticMapHtml(lat: number, lng: number): string {
  const [flat, flng] = fuzzyCenter(lat, lng);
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
  var map = L.map('map', { zoomControl: false, dragging: true }).setView([${flat}, ${flng}], 14);
  L.tileLayer('${TILE_URL}', {
    attribution: '${TILE_ATTRIBUTION}', maxZoom: 19
  }).addTo(map);
  // Approximate area only — no exact pin, to protect the owner's privacy until contacted
  L.circle([${flat}, ${flng}], {
    radius: 400,
    color: '#2E7D5B',
    weight: 1.5,
    fillColor: '#2E7D5B',
    fillOpacity: 0.15,
  }).addTo(map);
</script>
</body>
</html>`
}

export default function PropertyDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [property, setProperty] = useState<Property | null>(null);
  const [loading, setLoading] = useState(true);
  const [imgIndex, setImgIndex] = useState(0);
  const [showInquiry, setShowInquiry] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [showViewer, setShowViewer] = useState(false);
  const viewerRef = useRef<FlatList>(null);
  const [message, setMessage] = useState('');
  const [phone, setPhone] = useState('');
  const [recentPhones, setRecentPhones] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const { savedIds, toggleSaved } = usePropertyStore();
  const { user } = useAuthStore();
  const isSaved = property ? savedIds.has(property.id) : false;
  // Only the assigned agent's number — no fallback. If there's no agent (or
  // they have no number on file) the Call button is hidden entirely.
  const callNumber = property?.agentPhone || null;

  useEffect(() => {
    if (!id) return;
    fetchPropertyById(id)
      .then(setProperty)
      .catch(() => Alert.alert('Error', 'Could not load property.'))
      .finally(() => setLoading(false));
  }, [id]);

  // Log this view for the admin's "recently visited" panel (re-viewing just bumps the timestamp)
  useEffect(() => {
    if (!id || !user) return;
    supabase
      .rpc('log_property_view', { p_property_id: id })
      .then(({ error }) => { if (error) console.error('View log failed:', error); });
  }, [id, user]);

  // Numbers this visitor has given before — offered as one-tap suggestions.
  // Signed-in users see only their own account's numbers; signed-out visitors
  // see this device's history. Never mixed: on a shared device that would show
  // one person their predecessor's number.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const phones = user ? await fetchAccountPhones(user.id) : (await readLocalPhones()).slice(0, 3);
      if (!cancelled) setRecentPhones(phones);
    })();
    return () => { cancelled = true; };
  }, [user]);

  const handleToggleSave = () => {
    if (!user) { router.push('/(auth)/sign-in'); return; }
    if (property) toggleSaved(user.id, property.id);
  };

  const handleShare = async () => {
    if (!property) return;
    const price = formatPrice(property.price, property.priceUnit, property.listingType);
    const url = `https://sonthillu.com/property/${property.id}`;
    await Share.share(
      {
        title: property.title,
        url,  // iOS shows this as a tappable link
        message: `🏢 ${property.title}\n📍 ${property.address}, ${property.city}, ${property.state}\n💰 ${price}\n\n${url}`,
      },
      { dialogTitle: 'Share property' },
    );
  };

  const handleSubmitInquiry = async () => {
    if (!user) { setShowInquiry(false); router.push('/(auth)/sign-in'); return; }
    if (!phone.trim()) { Alert.alert('Phone required', 'Please enter your phone number so the owner can contact you.'); return; }
    if (!isValidPhone(phone)) { Alert.alert('Invalid number', PHONE_ERROR); return; }
    if (!message.trim()) { Alert.alert('Please enter a message'); return; }
    if (!property) return;
    setSubmitting(true);
    const trimmedPhone = phone.trim();
    try {
      await submitInquiry({
        propertyId: property.id,
        userId: user.id,
        message: message.trim(),
        phone: trimmedPhone,
      });
      // Not persisted to the device: this flow requires sign-in, so the number
      // is already recoverable from the user's account history.
      setRecentPhones(prev => [trimmedPhone, ...prev.filter(p => p !== trimmedPhone)].slice(0, 3));
      setShowInquiry(false);
      setMessage('');
      Alert.alert('Inquiry Sent', 'The owner will contact you shortly.');
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !property) {
    return <View style={styles.loadingWrap}><Text style={styles.loading}>Loading…</Text></View>;
  }

  const typeColor = (Colors as any)[property.type] ?? Colors.primary;
  const price = formatPrice(property.price, property.priceUnit, property.listingType);

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          headerTransparent: true,
          headerTintColor: '#fff',
          title: '',
          headerRight: () => (
            <View style={styles.headerActions}>
              <TouchableOpacity onPress={handleShare} hitSlop={12} style={styles.headerBtn}>
                <Ionicons name="share-outline" size={22} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity onPress={handleToggleSave} hitSlop={12} style={styles.headerBtn}>
                <Ionicons
                  name={isSaved ? 'bookmark' : 'bookmark-outline'}
                  size={22}
                  color={isSaved ? Colors.accent : '#fff'}
                />
              </TouchableOpacity>
            </View>
          ),
        }}
      />
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Image carousel */}
        <View style={styles.imgCarousel}>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) =>
              setImgIndex(Math.round(e.nativeEvent.contentOffset.x / width))
            }
          >
            {property.images.map((uri, i) => (
              <TouchableOpacity key={i} activeOpacity={0.95} onPress={() => { setViewerIndex(i); setShowViewer(true); }}>
                <Image source={{ uri }} style={styles.carouselImg} contentFit="cover" />
              </TouchableOpacity>
            ))}
          </ScrollView>
          {/* Dots */}
          <View style={styles.dots} pointerEvents="none">
            {property.images.map((_, i) => (
              <View key={i} style={[styles.dot, i === imgIndex && styles.dotActive]} />
            ))}
          </View>
          {/* Type badge */}
          <View style={[styles.typeBadge, { backgroundColor: typeColor }]} pointerEvents="none">
            <Text style={styles.badgeText}>{property.type.toUpperCase()}</Text>
          </View>
        </View>

        <View style={styles.body}>
          {/* Price & title */}
          <View style={styles.priceRow}>
            <Text style={styles.price}>{price}</Text>
            <View style={[styles.listingBadge, property.listingType === 'lease' && styles.leaseBadge]}>
              <Text style={styles.listingText}>{property.listingType === 'sale' ? 'FOR SALE' : 'FOR LEASE'}</Text>
            </View>
          </View>
          <Text style={styles.title}>{property.title}</Text>
          <View style={styles.locationRow}>
            <Ionicons name="location-outline" size={14} color={Colors.textSecondary} />
            <Text style={styles.location}>{property.address}, {property.city}, {property.state} {property.zip}</Text>
          </View>

          {/* Brand new vs resale — same colours as the listing card */}
          {property.propertyCondition && (
            <View
              style={[
                styles.conditionBadge,
                property.propertyCondition === 'new' ? styles.conditionNew : styles.conditionResale,
              ]}
            >
              <Ionicons
                name={property.propertyCondition === 'new' ? 'sparkles-outline' : 'time-outline'}
                size={12}
                color={property.propertyCondition === 'new' ? Colors.primary : '#A9761B'}
              />
              <Text
                style={[
                  styles.conditionText,
                  property.propertyCondition === 'new' ? styles.conditionTextNew : styles.conditionTextResale,
                ]}
              >
                {property.propertyCondition === 'new' ? 'BRAND NEW' : 'RESALE'}
              </Text>
            </View>
          )}

          {/* Stats grid */}
          <View style={styles.statsGrid}>
            <StatItem icon="resize-outline" label="Size" value={`${Number(property.size).toLocaleString()} SF`} />
            {property.parkingSpaces != null && (
              <StatItem icon="car-outline" label="Parking" value={`${property.parkingSpaces} spaces`} />
            )}
            {property.yearBuilt && (
              <StatItem icon="calendar-outline" label="Built" value={String(property.yearBuilt)} />
            )}
            {property.zoning && (
              <StatItem icon="document-text-outline" label="Zoning" value={property.zoning} />
            )}
          </View>

          {/* Description */}
          <Section title="Description">
            <Text style={styles.description}>{property.description}</Text>
          </Section>

          {/* Features */}
          {property.features.length > 0 && (
            <Section title="Features & Amenities">
              <View style={styles.featuresWrap}>
                {property.features.map((f, i) => (
                  <View key={i} style={styles.featureChip}>
                    <Ionicons name={getAmenityIcon(f)} size={15} color={Colors.primary} />
                    <Text style={styles.featureText}>{f}</Text>
                  </View>
                ))}
              </View>
            </Section>
          )}

          {/* Location map */}
          {!!(property.latitude && property.longitude) && (
            <Section title="Location">
              <View style={styles.mapWrap}>
                <WebView
                  style={{ flex: 1 }}
                  originWhitelist={['*']}
                  javaScriptEnabled
                  scrollEnabled={false}
                  source={{ html: buildStaticMapHtml(property.latitude, property.longitude) }}
                />
              </View>
              <Text style={styles.mapCaption}>
                Shaded area shows the approximate location. Exact address is shared after you contact the owner.
              </Text>
            </Section>
          )}

          <View style={{ height: 100 }} />
        </View>
      </ScrollView>

      {/* CTA */}
      <View style={styles.cta}>
        {callNumber && (
          <TouchableOpacity
            style={styles.callBtn}
            onPress={async () => {
              try {
                await submitInquiry({
                  propertyId: property.id,
                  userId: user?.id ?? null,
                  message: 'Tapped "Call" on listing',
                  type: 'call',
                });
              } catch {}
              Linking.openURL(`tel:${callNumber}`);
            }}
          >
            <Ionicons name="call-outline" size={20} color={Colors.primary} />
            <Text style={styles.callBtnText}>Call</Text>
          </TouchableOpacity>
        )}
        <Button
          title="Send an Inquiry"
          onPress={() => setShowInquiry(true)}
          style={styles.ctaBtn}
          size="lg"
        />
      </View>

      {/* Image Viewer */}
      <Modal visible={showViewer} animationType="fade" statusBarTranslucent>
        <View style={styles.viewerBg}>
          <StatusBar hidden />
          <FlatList
            ref={viewerRef}
            data={property?.images ?? []}
            keyExtractor={(_, i) => String(i)}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={viewerIndex}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={e => setViewerIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item }) => (
              <View style={{ width, justifyContent: 'center', alignItems: 'center' }}>
                <Image source={{ uri: item }} style={styles.viewerImg} contentFit="contain" />
              </View>
            )}
          />
          {/* Close */}
          <TouchableOpacity style={styles.viewerClose} onPress={() => setShowViewer(false)}>
            <Ionicons name="close" size={22} color="#fff" />
          </TouchableOpacity>
          {/* Counter */}
          <View style={styles.viewerCounter}>
            <Text style={styles.viewerCounterText}>{viewerIndex + 1} / {property?.images.length}</Text>
          </View>
          {/* Thumbnail strip */}
          {(property?.images.length ?? 0) > 1 && (
            <View style={styles.thumbStrip}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbRow}>
                {property!.images.map((uri, i) => (
                  <TouchableOpacity key={i} onPress={() => {
                    setViewerIndex(i);
                    viewerRef.current?.scrollToIndex({ index: i, animated: true });
                  }}>
                    <Image
                      source={{ uri }}
                      style={[styles.thumb, i === viewerIndex && styles.thumbActive]}
                      contentFit="cover"
                    />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      </Modal>

      {/* Inquiry Modal */}
      {/* pageSheet is iOS-only — on Android this fills the screen from y=0, so
          the header needs a top safe area or the close button sits under the
          status bar and can't be tapped. */}
      <Modal
        visible={showInquiry}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowInquiry(false)}   // Android hardware back
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: Colors.background }} edges={['top']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.modal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Send Inquiry</Text>
              <TouchableOpacity
                onPress={() => setShowInquiry(false)}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Ionicons name="close" size={24} color={Colors.textPrimary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalProperty} numberOfLines={1}>{property.title}</Text>
            <Text style={styles.fieldLabel}>Message *</Text>
            <TextInput
              value={message}
              onChangeText={setMessage}
              placeholder="I'm interested in this property and would like to schedule a viewing…"
              placeholderTextColor={Colors.textMuted}
              multiline
              style={styles.messageInput}
            />
            <Text style={styles.fieldLabel}>Phone <Text style={{ color: Colors.error }}>*</Text></Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="10-digit mobile number"
              placeholderTextColor={Colors.textMuted}
              keyboardType="phone-pad"
              maxLength={15}
              style={styles.phoneInput}
            />
            {recentPhones.length > 0 && (
              <View style={styles.phoneChipRow}>
                {recentPhones.map((p) => (
                  <TouchableOpacity
                    key={p}
                    onPress={() => setPhone(p)}
                    activeOpacity={0.8}
                    style={[styles.phoneChip, phone === p && styles.phoneChipActive]}
                  >
                    <Text style={[styles.phoneChipText, phone === p && styles.phoneChipTextActive]}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <Button
              title="Send Inquiry"
              onPress={handleSubmitInquiry}
              loading={submitting}
              style={styles.sendBtn}
            />
          </View>
        </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </View>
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

function StatItem({ icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <View style={styles.statItem}>
      <Ionicons name={icon} size={20} color={Colors.primary} />
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

function formatPrice(price: number, unit: string, listingType: string): string {
  const n = Number(price);
  const base = n >= 10000000 ? `₹${(n / 10000000).toFixed(2).replace(/\.?0+$/, '')}Cr`
             : n >= 100000   ? `₹${(n / 100000).toFixed(2).replace(/\.?0+$/, '')}L`
             : `₹${n.toLocaleString('en-IN')}`;
  if (unit === 'sqft') return `${base}/SF${listingType === 'lease' ? '/yr' : ''}`;
  if (unit === 'month') return `${base}/mo`;
  return base;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loading: { color: Colors.textSecondary, fontSize: 16 },
  imgCarousel: { height: 280, position: 'relative' },
  carouselImg: { width, height: 280 },
  dots: { position: 'absolute', bottom: 12, alignSelf: 'center', flexDirection: 'row', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.5)' },
  dotActive: { backgroundColor: '#fff', width: 18 },
  typeBadge: { position: 'absolute', bottom: 36, left: 16, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  badgeText: { color: '#fff', fontWeight: '700', fontSize: 11, letterSpacing: 0.5 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6, marginRight: 4 },
  headerBtn: { backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: 20, padding: 8 },
  body: { padding: 20 },
  priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  price: { fontSize: 26, fontWeight: '800', color: Colors.primary },
  listingBadge: { backgroundColor: Colors.primary, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 },
  leaseBadge: { backgroundColor: Colors.accent },
  listingText: { color: '#fff', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  title: { fontSize: 20, fontWeight: '700', color: Colors.textPrimary, marginBottom: 8 },
  locationRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4, marginBottom: 12 },
  location: { fontSize: 13, color: Colors.textSecondary, flex: 1 },
  conditionBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start',
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8,
    borderWidth: 1, marginBottom: 20,
  },
  conditionNew: { backgroundColor: `${Colors.primary}14`, borderColor: `${Colors.primary}55` },
  conditionResale: { backgroundColor: '#FFF8E7', borderColor: '#F0C97A' },
  conditionText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  conditionTextNew: { color: Colors.primary },
  conditionTextResale: { color: '#A9761B' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 24 },
  statItem: { flex: 1, minWidth: '42%', backgroundColor: Colors.surface, borderRadius: 14, padding: 14, gap: 4, ...Shadows.sm, alignItems: 'center' },
  statLabel: { fontSize: 11, color: Colors.textMuted, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  statValue: { fontSize: 14, fontWeight: '700', color: Colors.textPrimary },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: Colors.textPrimary, marginBottom: 12 },
  description: { fontSize: 14, color: Colors.textSecondary, lineHeight: 22 },
  featuresWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  featureChip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.surface, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: Colors.border },
  featureText: { fontSize: 13, color: Colors.textPrimary, fontWeight: '500' },
  mapWrap: { height: 180, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: Colors.border },
  mapCaption: { fontSize: 11, color: Colors.textMuted, textAlign: 'center', marginTop: 10, lineHeight: 16 },
  cta: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 20, paddingBottom: 36, backgroundColor: Colors.surface, borderTopWidth: 1, borderColor: Colors.border, flexDirection: 'row', gap: 12 },
  callBtn: { width: 64, height: 52, borderRadius: 14, borderWidth: 1.5, borderColor: Colors.primary, alignItems: 'center', justifyContent: 'center', gap: 2 },
  callBtnText: { fontSize: 10, fontWeight: '700', color: Colors.primary },
  ctaBtn: { flex: 1 },
  modal: { flex: 1, padding: 24, paddingTop: 20 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  modalTitle: { fontSize: 20, fontWeight: '700', color: Colors.textPrimary },
  modalProperty: { fontSize: 13, color: Colors.textSecondary, marginBottom: 20 },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: Colors.textPrimary, marginBottom: 6 },
  messageInput: {
    borderWidth: 1.5, borderColor: Colors.border, borderRadius: 12,
    padding: 14, fontSize: 14, color: Colors.textPrimary, backgroundColor: Colors.surface,
    height: 120, textAlignVertical: 'top', marginBottom: 16,
  },
  phoneInput: {
    borderWidth: 1.5, borderColor: Colors.border, borderRadius: 12,
    padding: 14, fontSize: 14, color: Colors.textPrimary, backgroundColor: Colors.surface, marginBottom: 12,
  },
  phoneChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  phoneChip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16,
    borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.surface,
  },
  phoneChipActive: { backgroundColor: `${Colors.primary}1A`, borderColor: Colors.primary },
  phoneChipText: { fontSize: 12, color: Colors.textSecondary, fontWeight: '600' },
  phoneChipTextActive: { color: Colors.primary },
  sendBtn: { width: '100%', marginTop: 12 },
  viewerBg: { flex: 1, backgroundColor: '#000' },
  viewerImg: { width, height: '100%' },
  viewerClose: {
    position: 'absolute', top: 52, right: 20,
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center', justifyContent: 'center',
  },
  viewerCounter: {
    position: 'absolute', top: 58, alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20,
  },
  viewerCounterText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  thumbStrip: { position: 'absolute', bottom: 40, left: 0, right: 0 },
  thumbRow: { paddingHorizontal: 16, gap: 8 },
  thumb: { width: 56, height: 56, borderRadius: 8, borderWidth: 2, borderColor: 'transparent' },
  thumbActive: { borderColor: Colors.primary },
});
