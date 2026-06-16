import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, Text, TouchableOpacity, ScrollView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import * as Location from 'expo-location';
import { PropertyMapPin } from '@/components/map/PropertyMapPin';
import { PropertyCard } from '@/components/property/PropertyCard';
import { SearchBar } from '@/components/common/SearchBar';
import { Colors } from '@/constants/Colors';
import { usePropertyStore } from '@/store/propertyStore';
import { useAuthStore } from '@/store/authStore';
import { router } from 'expo-router';
import type { Property } from '@/types';

const DEFAULT_REGION = {
  latitude: 37.7749, longitude: -122.4194,
  latitudeDelta: 0.15, longitudeDelta: 0.15,
};

export default function MapScreen() {
  const { properties, loadProperties, savedIds, toggleSaved } = usePropertyStore();
  const { user } = useAuthStore();
  const mapRef = useRef<MapView>(null);
  const [selected, setSelected] = useState<Property | null>(null);
  const [searchText, setSearchText] = useState('');

  useEffect(() => {
    loadProperties();
    requestLocation();
  }, []);

  const requestLocation = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return;
    const loc = await Location.getCurrentPositionAsync({});
    mapRef.current?.animateToRegion({
      latitude: loc.coords.latitude,
      longitude: loc.coords.longitude,
      latitudeDelta: 0.12,
      longitudeDelta: 0.12,
    }, 800);
  };

  const handleSearch = () => {
    loadProperties({ query: searchText });
    setSelected(null);
  };

  const handlePinPress = (property: Property) => {
    setSelected(property);
    mapRef.current?.animateToRegion({
      latitude: property.latitude,
      longitude: property.longitude,
      latitudeDelta: 0.05,
      longitudeDelta: 0.05,
    }, 400);
  };

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFillObject}
        provider={PROVIDER_GOOGLE}
        initialRegion={DEFAULT_REGION}
        showsUserLocation
        showsMyLocationButton={false}
        onPress={() => setSelected(null)}
      >
        {properties.map((p) => (
          <Marker
            key={p.id}
            coordinate={{ latitude: p.latitude, longitude: p.longitude }}
            onPress={() => handlePinPress(p)}
            tracksViewChanges={false}
          >
            <PropertyMapPin
              price={p.price}
              priceUnit={p.priceUnit}
              type={p.type}
              selected={selected?.id === p.id}
              onPress={() => handlePinPress(p)}
            />
          </Marker>
        ))}
      </MapView>

      {/* Floating search bar */}
      <SafeAreaView style={styles.searchOverlay} pointerEvents="box-none">
        <View style={styles.searchWrap}>
          <SearchBar
            value={searchText}
            onChangeText={setSearchText}
            onSubmit={handleSearch}
          />
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.countText}>{properties.length} properties</Text>
        </View>
      </SafeAreaView>

      {/* My Location button */}
      <TouchableOpacity style={styles.locationBtn} onPress={requestLocation}>
        <Text style={styles.locationIcon}>📍</Text>
      </TouchableOpacity>

      {/* Selected property card */}
      {selected && (
        <View style={styles.selectedCard}>
          <PropertyCard
            property={selected}
            compact
            isSaved={savedIds.has(selected.id)}
            onToggleSave={() => {
              if (!user) { router.push('/(auth)/sign-in'); return; }
              toggleSaved(user.id, selected.id);
            }}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  searchOverlay: { position: 'absolute', top: 0, left: 0, right: 0 },
  searchWrap: { marginHorizontal: 16, marginTop: 16 },
  countBadge: {
    alignSelf: 'center', marginTop: 8,
    backgroundColor: Colors.primary, borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 4,
  },
  countText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  locationBtn: {
    position: 'absolute', bottom: 180, right: 16,
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, elevation: 4,
  },
  locationIcon: { fontSize: 20 },
  selectedCard: {
    position: 'absolute', bottom: 90, left: 16, right: 16,
  },
});
