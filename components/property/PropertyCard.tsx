import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Colors, Shadows } from '@/constants/Colors';
import type { Property } from '@/types';

const { width } = Dimensions.get('window');
const CARD_WIDTH = width * 0.72;

interface PropertyCardProps {
  property: Property;
  isSaved?: boolean;
  onToggleSave?: () => void;
  compact?: boolean;
}

export function PropertyCard({ property, isSaved, onToggleSave, compact }: PropertyCardProps) {
  const typeColor = Colors[property.type] ?? Colors.primary;
  const formattedPrice = formatPrice(property.price, property.priceUnit, property.listingType);

  return (
    <TouchableOpacity
      style={[styles.card, compact && styles.cardCompact]}
      activeOpacity={0.92}
      onPress={() => router.push(`/property/${property.id}`)}
    >
      {/* Image */}
      <View style={[styles.imageWrap, compact && styles.imageWrapCompact]}>
        <Image
          source={{ uri: property.images[0] ?? 'https://via.placeholder.com/400x220' }}
          style={styles.image}
          contentFit="cover"
          transition={200}
        />
        <View style={[styles.badge, { backgroundColor: typeColor }]}>
          <Text style={styles.badgeText}>{property.type.toUpperCase()}</Text>
        </View>
        <View style={[styles.listingBadge, property.listingType === 'lease' && styles.leaseBadge]}>
          <Text style={styles.listingBadgeText}>
            {property.listingType === 'sale' ? 'FOR SALE' : 'FOR LEASE'}
          </Text>
        </View>
        {onToggleSave && (
          <TouchableOpacity style={styles.saveBtn} onPress={onToggleSave} hitSlop={8}>
            <Ionicons
              name={isSaved ? 'bookmark' : 'bookmark-outline'}
              size={20}
              color={isSaved ? Colors.accent : '#fff'}
            />
          </TouchableOpacity>
        )}
      </View>

      {/* Info */}
      <View style={styles.info}>
        <Text style={styles.price}>{formattedPrice}</Text>
        <Text style={styles.title} numberOfLines={1}>{property.title}</Text>
        <View style={styles.metaRow}>
          <Ionicons name="location-outline" size={13} color={Colors.textSecondary} />
          <Text style={styles.meta} numberOfLines={1}>
            {property.city}, {property.state}
          </Text>
        </View>
        <View style={styles.statsRow}>
          <Stat icon="resize-outline" value={`${Number(property.size).toLocaleString()} SF`} />
          {property.parkingSpaces != null && (
            <Stat icon="car-outline" value={`${property.parkingSpaces} Parking`} />
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

function Stat({ icon, value }: { icon: any; value: string }) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={13} color={Colors.textSecondary} />
      <Text style={styles.statText}>{value}</Text>
    </View>
  );
}

function formatPrice(price: number, unit: string, listingType: string): string {
  const f = Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  if (unit === 'sqft') return `${f.format(price)}/SF${listingType === 'lease' ? '/yr' : ''}`;
  if (unit === 'month') return `${f.format(price)}/mo`;
  return f.format(price);
}

const styles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    backgroundColor: Colors.surface,
    borderRadius: 16,
    overflow: 'hidden',
    ...Shadows.md,
  },
  cardCompact: { width: '100%' },
  imageWrap: { height: 180, position: 'relative' },
  imageWrapCompact: { height: 200 },
  image: { width: '100%', height: '100%' },
  badge: {
    position: 'absolute', top: 12, left: 12,
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  listingBadge: {
    position: 'absolute', top: 12, right: 44,
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 6, backgroundColor: Colors.primary,
  },
  leaseBadge: { backgroundColor: Colors.accent },
  listingBadgeText: { color: '#fff', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  saveBtn: {
    position: 'absolute', top: 8, right: 8,
    backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 20, padding: 6,
  },
  info: { padding: 14, overflow: 'hidden' },
  price: { fontSize: 18, fontWeight: '700', color: Colors.primary, marginBottom: 2 },
  title: { fontSize: 14, fontWeight: '500', color: Colors.textPrimary, marginBottom: 6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 3 },
  meta: { fontSize: 12, color: Colors.textSecondary, flex: 1 },
  statsRow: { flexDirection: 'row', gap: 12 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  statText: { fontSize: 12, color: Colors.textSecondary },
});
