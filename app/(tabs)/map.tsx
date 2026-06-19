import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, Text, TouchableOpacity, ScrollView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Marker, Circle, PROVIDER_GOOGLE } from 'react-native-maps';
import * as Location from 'expo-location';
import { PropertyMapPin } from '@/components/map/PropertyMapPin';
import { PropertyCard } from '@/components/property/PropertyCard';
import { SearchBar } from '@/components/common/SearchBar';
import { Colors } from '@/constants/Colors';
import { usePropertyStore } from '@/store/propertyStore';
import { useAuthStore } from '@/store/authStore';
import { router } from 'expo-router';
import type { Property } from '@/types';

// Derive a consistent ±~400m offset from the property ID so the pin
// never reveals the exact address but always lands in the same spot.
function fuzzyCoords(id: string, lat: number, lng: number) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(31, h) + id.charCodeAt(i)) | 0;
  const offsetLat = ((h & 0xff) / 255 - 0.5) * 0.008;   // ≈ ±440 m
  const offsetLng = (((h >> 8) & 0xff) / 255 - 0.5) * 0.008;
  return { latitude: lat + offsetLat, longitude: lng + offsetLng };
}

const DEFAULT_REGION = {
  latitude: 20.5937, longitude: 78.9629, // India center — overridden by GPS immediately
  latitudeDelta: 20, longitudeDelta: 20,
};

export default function MapScreen() {
  const { properties, loadProperties, savedIds, toggleSaved } = usePropertyStore();
  const { user } = useAuthStore();
  const mapRef = useRef<MapView>(null);
  const [selected, setSelected] = useState<Property | null>(null);
  const [searchText, setSearchText] = useState('');
  useEffect(() => { loadProperties(); }, []);

  const goToCurrentLocation = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return;
    const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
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
    const coords = fuzzyCoords(property.id, property.latitude, property.longitude);
    mapRef.current?.animateToRegion({
      latitude: coords.latitude,
      longitude: coords.longitude,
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
        onMapReady={goToCurrentLocation}
        showsUserLocation
        showsMyLocationButton={false}
        toolbarEnabled={false}
        moveOnMarkerPress={false}
        onPress={() => setSelected(null)}
      >
        {properties.filter(p => p.latitude && p.longitude).map((p) => {
          const coords = fuzzyCoords(p.id, p.latitude, p.longitude);
          const color = (Colors as any)[p.type] ?? Colors.primary;
          const isSelected = selected?.id === p.id;
          return (
            <React.Fragment key={p.id}>
              <Circle
                center={coords}
                radius={400}
                strokeColor={color}
                strokeWidth={1.5}
                fillColor={`${color}22`}
              />
              <Marker
                coordinate={coords}
                onPress={() => handlePinPress(p)}
                tracksViewChanges={true}
              >
                <PropertyMapPin type={p.type} selected={isSelected} />
              </Marker>
            </React.Fragment>
          );
        })}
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

{/* Selected property card */}
      {selected && (
        <View style={styles.selectedCard}>
          <PropertyCard
            property={selected}
            compact
            isSaved={savedIds.has(selected.id)}
            onClose={() => setSelected(null)}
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
  selectedCard: {
    position: 'absolute', bottom: 90, left: 16, right: 16,
  },
});
