import React, { useEffect, useState } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TextInput,
  TouchableOpacity, Alert, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Colors, Shadows } from '@/constants/Colors';
import { useAuthStore } from '@/store/authStore';

const MENU_ITEMS = [
  { icon: 'home-outline', label: 'My Listings', route: '/my-listings' },
  { icon: 'bookmark-outline', label: 'Saved Properties', route: '/(tabs)/saved' },
  { icon: 'mail-outline', label: 'My Inquiries', route: '/inquiries' },
  { icon: 'notifications-outline', label: 'Notifications', route: '/notifications' },
  { icon: 'help-circle-outline', label: 'Help & Support', route: '/support' },
  { icon: 'document-text-outline', label: 'Terms & Privacy', route: '/terms' },
];


export default function ProfileScreen() {
  const { user, session, loading, signInWithGoogle, signOut, updateCity } = useAuthStore();
  const [city, setCity] = useState('');
  const [savingCity, setSavingCity] = useState(false);

  useEffect(() => { setCity(user?.city ?? ''); }, [user?.city]);

  const handleSaveCity = async () => {
    setSavingCity(true);
    await updateCity(city);
    setSavingCity(false);
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: signOut },
    ]);
  };

  const handleGoogleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (e: any) {
      Alert.alert('Sign In Failed', e.message);
    }
  };

  // ── Loading state (session exists but profile still fetching) ──
  if (session && !user) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  // ── Guest state ──
  if (!user) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.guest}>
          <View style={styles.guestIcon}>
            <Ionicons name="person-outline" size={36} color={Colors.primary} />
          </View>
          <Text style={styles.guestTitle}>Welcome to Sonthillu</Text>
          <Text style={styles.guestText}>
            Sign in to save properties, track inquiries, and get personalised recommendations.
          </Text>

          <TouchableOpacity
            style={styles.googleBtn}
            onPress={handleGoogleSignIn}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color={Colors.textPrimary} />
            ) : (
              <>
                <View style={styles.googleIconWrap}>
                  <Text style={styles.googleG}>G</Text>
                </View>
                <Text style={styles.googleBtnText}>Continue with Google</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ── Signed-in state ──
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Profile header */}
        <View style={styles.profileHeader}>
          {user.avatar ? (
            <Image source={{ uri: user.avatar }} style={styles.avatar} contentFit="cover" />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.avatarInitial}>{user.name.charAt(0).toUpperCase()}</Text>
            </View>
          )}
          <Text style={styles.userName}>{user.name}</Text>
          <Text style={styles.userEmail}>{user.email}</Text>
          <View style={styles.roleBadge}>
            <Text style={styles.roleText}>{user.role.toUpperCase()}</Text>
          </View>
        </View>

        {/* Your city — used to personalize Featured Listings when there's no saved/viewed history yet */}
        <View style={styles.cityCard}>
          <View style={styles.cityLabelRow}>
            <Ionicons name="location-outline" size={15} color={Colors.primary} />
            <Text style={styles.cityLabel}>Your City</Text>
          </View>
          <View style={styles.cityRow}>
            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder="e.g. Hyderabad"
              placeholderTextColor={Colors.textMuted}
              style={styles.cityInput}
            />
            <TouchableOpacity style={styles.citySaveBtn} onPress={handleSaveCity} disabled={savingCity} activeOpacity={0.85}>
              {savingCity ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.citySaveBtnText}>Save</Text>}
            </TouchableOpacity>
          </View>
        </View>

        {/* Post listing CTA — TODO: restore post listing, temporarily disabled
        <TouchableOpacity style={styles.postBtn} onPress={() => router.push('/post-listing')} activeOpacity={0.85}>
          <Ionicons name="add-circle-outline" size={20} color="#fff" />
          <Text style={styles.postBtnText}>Post a Listing</Text>
        </TouchableOpacity>
        */}

        {/* Menu */}
        <View style={styles.menuCard}>
          {MENU_ITEMS.map((item, idx) => (
            <TouchableOpacity
              key={item.route}
              style={[styles.menuItem, idx < MENU_ITEMS.length - 1 && styles.menuItemBorder]}
              onPress={() => router.push(item.route as any)}
              activeOpacity={0.7}
            >
              <View style={styles.menuIconWrap}>
                <Ionicons name={item.icon as any} size={20} color={Colors.primary} />
              </View>
              <Text style={styles.menuLabel}>{item.label}</Text>
              <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity style={styles.signOutBtn} onPress={handleSignOut} activeOpacity={0.8}>
          <Ionicons name="log-out-outline" size={20} color={Colors.error} />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>

        <Text style={styles.version}>Sonthillu v1.0.0</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },

  // Guest
  guest: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 36, gap: 16 },
  guestIcon: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: `${Colors.primary}12`,
    alignItems: 'center', justifyContent: 'center', marginBottom: 8,
  },
  guestTitle: { fontSize: 22, fontWeight: '800', color: Colors.textPrimary },
  guestText: { fontSize: 15, color: Colors.textSecondary, textAlign: 'center', lineHeight: 22 },
  googleBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.surface, borderRadius: 14, paddingVertical: 16,
    paddingHorizontal: 28, gap: 12, borderWidth: 1.5, borderColor: Colors.border,
    marginTop: 8, width: '100%', ...Shadows.sm,
  },
  googleIconWrap: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: '#4285F4', alignItems: 'center', justifyContent: 'center',
  },
  googleG: { color: '#fff', fontWeight: '800', fontSize: 14 },
  googleBtnText: { fontSize: 16, fontWeight: '700', color: Colors.textPrimary },

  // Signed in
  profileHeader: { alignItems: 'center', paddingVertical: 32, paddingHorizontal: 20 },
  avatar: { width: 88, height: 88, borderRadius: 44, marginBottom: 14 },
  avatarPlaceholder: {
    width: 88, height: 88, borderRadius: 44,
    backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 14,
  },
  avatarInitial: { fontSize: 36, fontWeight: '700', color: '#fff' },
  userName: { fontSize: 22, fontWeight: '700', color: Colors.textPrimary },
  userEmail: { fontSize: 14, color: Colors.textSecondary, marginTop: 2, marginBottom: 10 },
  roleBadge: { backgroundColor: `${Colors.accent}25`, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 4 },
  roleText: { fontSize: 11, fontWeight: '700', color: Colors.accent, letterSpacing: 1 },
  cityCard: { marginHorizontal: 16, marginBottom: 14, backgroundColor: Colors.surface, borderRadius: 16, padding: 16, ...Shadows.sm },
  cityLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  cityLabel: { fontSize: 14, fontWeight: '700', color: Colors.textPrimary },
  cityRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  cityInput: {
    flex: 1, borderWidth: 1, borderColor: Colors.border, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, color: Colors.textPrimary,
  },
  citySaveBtn: {
    backgroundColor: Colors.primary, borderRadius: 12, paddingHorizontal: 18,
    alignItems: 'center', justifyContent: 'center',
  },
  citySaveBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  postBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginHorizontal: 16, marginBottom: 14, backgroundColor: Colors.primary, borderRadius: 14, paddingVertical: 14, ...Shadows.sm },
  postBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  menuCard: { marginHorizontal: 16, backgroundColor: Colors.surface, borderRadius: 16, ...Shadows.sm },
  menuItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 16 },
  menuItemBorder: { borderBottomWidth: 1, borderBottomColor: Colors.border },
  menuIconWrap: {
    width: 36, height: 36, borderRadius: 10,
    backgroundColor: `${Colors.primary}12`, alignItems: 'center', justifyContent: 'center', marginRight: 14,
  },
  menuLabel: { flex: 1, fontSize: 15, color: Colors.textPrimary, fontWeight: '500' },
  signOutBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    marginTop: 24, marginHorizontal: 16, backgroundColor: `${Colors.error}12`,
    borderRadius: 14, padding: 16, gap: 8,
  },
  signOutText: { fontSize: 15, fontWeight: '600', color: Colors.error },
  version: { textAlign: 'center', fontSize: 12, color: Colors.textMuted, marginTop: 24, marginBottom: 40 },
});
