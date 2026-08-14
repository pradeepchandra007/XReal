import React, { useEffect, useRef, useState, useMemo } from 'react';
import { View, StyleSheet, Text, Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { PropertyCard } from '@/components/property/PropertyCard';
import { SearchBar } from '@/components/common/SearchBar';
import { Colors } from '@/constants/Colors';
import { usePropertyStore } from '@/store/propertyStore';
import { useAuthStore } from '@/store/authStore';
import { router } from 'expo-router';
import type { Property } from '@/types';
import { TILE_URL, TILE_ATTRIBUTION } from '@/lib/tiles';

// Derive a consistent ±~400m offset from the property ID so the pin
// never reveals the exact address but always lands in the same spot.
function fuzzyCoords(id: string, lat: number, lng: number) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(31, h) + id.charCodeAt(i)) | 0;
  const offsetLat = ((h & 0xff) / 255 - 0.5) * 0.008;   // ≈ ±440 m
  const offsetLng = (((h >> 8) & 0xff) / 255 - 0.5) * 0.008;
  return { latitude: lat + offsetLat, longitude: lng + offsetLng };
}

const DEFAULT_CENTER = { lat: 20.5937, lng: 78.9629 }; // India center — overridden by GPS

function buildMapHtml(
  points: Array<{ id: string; lat: number; lng: number; color: string }>,
  center: { lat: number; lng: number },
  zoom: number
): string {
  const markersJs = points.map(p => `
    (function() {
      var color = ${JSON.stringify(p.color)};
      L.circle([${p.lat}, ${p.lng}], { radius: 400, color: color, weight: 1.5, fillColor: color, fillOpacity: 0.15 }).addTo(map);
      var icon = L.divIcon({
        className: '',
        html: '<div style="width:20px;height:20px;border-radius:50%;background:' + color + ';border:2.5px solid white;box-shadow:0 1px 4px rgba(0,0,0,0.4);"></div>',
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });
      var marker = L.marker([${p.lat}, ${p.lng}], { icon: icon }).addTo(map);
      marker.on('click', function() {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'markerPress', id: ${JSON.stringify(p.id)} }));
      });
    })();
  `).join('\n')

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
  var map = L.map('map', { zoomControl: true }).setView([${center.lat}, ${center.lng}], ${zoom});
  L.tileLayer('${TILE_URL}', {
    attribution: '${TILE_ATTRIBUTION}', maxZoom: 19
  }).addTo(map);

  map.on('click', function() {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'mapPress' }));
  });

  ${markersJs}

  document.addEventListener('message', function(e) { handle(e.data); });
  window.addEventListener('message', function(e) { handle(e.data); });
  function handle(data) {
    try {
      var msg = JSON.parse(data);
      if (msg.type === 'flyTo') {
        map.flyTo([msg.lat, msg.lng], msg.zoom || 15, { duration: 0.5 });
      }
    } catch(err) {}
  }
</script>
</body>
</html>`
}

export default function MapScreen() {
  const { properties, loadProperties, savedIds, toggleSaved } = usePropertyStore();
  const { user } = useAuthStore();
  const webViewRef = useRef<any>(null);
  const [selected, setSelected] = useState<Property | null>(null);
  const [searchText, setSearchText] = useState('');
  const [center, setCenter] = useState(DEFAULT_CENTER);
  const [zoom, setZoom] = useState(4);

  useEffect(() => { loadProperties(); }, []);

  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
      setCenter({ lat: loc.coords.latitude, lng: loc.coords.longitude });
      setZoom(11);
    })();
  }, []);

  const points = useMemo(() =>
    properties.filter(p => p.latitude && p.longitude).map(p => {
      const coords = fuzzyCoords(p.id, p.latitude, p.longitude);
      const color = (Colors as any)[p.type] ?? Colors.primary;
      return { id: p.id, lat: coords.latitude, lng: coords.longitude, color };
    }), [properties]);

  const html = useMemo(() => buildMapHtml(points, center, zoom), [points, center]);

  const handleSearch = () => {
    loadProperties({ query: searchText });
    setSelected(null);
  };

  const handleMessage = (e: any) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data);
      if (msg.type === 'markerPress') {
        const property = properties.find(p => p.id === msg.id);
        if (!property) return;
        setSelected(property);
        const coords = fuzzyCoords(property.id, property.latitude, property.longitude);
        webViewRef.current?.postMessage(JSON.stringify({ type: 'flyTo', lat: coords.latitude, lng: coords.longitude, zoom: 15 }));
      } else if (msg.type === 'mapPress') {
        setSelected(null);
      }
    } catch {}
  };

  return (
    <View style={styles.container}>
      <WebView
        ref={webViewRef}
        style={StyleSheet.absoluteFillObject}
        originWhitelist={['*']}
        javaScriptEnabled
        source={{ html }}
        onMessage={handleMessage}
      />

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
