import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Colors, Shadows } from '@/constants/Colors';
import type { Property } from '@/types';

const { width } = Dimensions.get('window');
const CARD_WIDTH = width * 0.74;

interface PropertyCardProps {
  property: Property;
  isSaved?: boolean;
  onToggleSave?: () => void;
  onClose?: () => void;
  compact?: boolean;
}

export function PropertyCard({ property, isSaved, onToggleSave, onClose, compact }: PropertyCardProps) {
  const typeColor = Colors[property.type as keyof typeof Colors] as string ?? Colors.primary;
  const formattedPrice = formatPrice(property.price, property.priceUnit, property.listingType);

  return (
    <TouchableOpacity
      style={[styles.card, compact && styles.cardCompact]}
      activeOpacity={0.93}
      onPress={() => router.push(`/property/${property.id}`)}
    >
      {/* Image */}
      <View style={[styles.imageWrap, compact && styles.imageWrapCompact]}>
        <Image
          source={{ uri: property.images[0] ?? 'https://via.placeholder.com/400x220/EEF0F7/6C5CE7' }}
          style={styles.image}
          contentFit="cover"
          transition={300}
        />
        {/* Badges */}
        <View style={styles.topRow}>
          <View style={[styles.badge, { backgroundColor: typeColor }]}>
            <Text style={styles.badgeText}>{property.type.toUpperCase()}</Text>
          </View>
          <View style={[styles.listingBadge, property.listingType === 'lease' && styles.leaseBadge]}>
            <Text style={styles.badgeText}>
              {property.listingType === 'sale' ? 'SALE' : 'LEASE'}
            </Text>
          </View>
        </View>
        {/* Close button (map) or Save button (listings) */}
        {onClose ? (
          <TouchableOpacity style={styles.saveBtn} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={18} color="#fff" />
          </TouchableOpacity>
        ) : onToggleSave ? (
          <TouchableOpacity style={styles.saveBtn} onPress={onToggleSave} hitSlop={10}>
            <Ionicons
              name={isSaved ? 'bookmark' : 'bookmark-outline'}
              size={18}
              color={isSaved ? Colors.accent : '#fff'}
            />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Info */}
      <View style={styles.info}>
        <Text style={styles.price}>{formattedPrice}</Text>
        <Text style={styles.title} numberOfLines={1}>{property.title}</Text>
        <View style={styles.metaRow}>
          <Ionicons name="location-outline" size={12} color={Colors.textMuted} />
          <Text style={styles.meta} numberOfLines={1}>{property.city}, {property.state}</Text>
        </View>
        <View style={styles.statsRow}>
          <StatPill icon="resize-outline" value={`${Number(property.size).toLocaleString()} SF`} />
          {property.parkingSpaces != null && (
            <StatPill icon="car-outline" value={`${property.parkingSpaces}P`} />
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
}

function StatPill({ icon, value }: { icon: any; value: string }) {
  return (
    <View style={styles.statPill}>
      <Ionicons name={icon} size={11} color={Colors.textSecondary} />
      <Text style={styles.statText}>{value}</Text>
    </View>
  );
}

function formatPrice(price: number, unit: string, listingType: string): string {
  const formatted = `₹${Number(price).toLocaleString('en-IN')}`;
  if (unit === 'sqft') return `${formatted}/SF`;
  if (unit === 'month') return `${formatted}/mo`;
  return formatted;
}

const styles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    backgroundColor: Colors.surface,
    borderRadius: 20,
    overflow: 'hidden',
    ...Shadows.md,
  },
  cardCompact: { width: '100%' },
  imageWrap: { height: 180, position: 'relative' },
  imageWrapCompact: { height: 200 },
  image: { width: '100%', height: '100%' },
  topRow: {
    position: 'absolute', top: 12, left: 12,
    flexDirection: 'row', gap: 6,
  },
  badge: {
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8,
  },
  listingBadge: {
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8,
    backgroundColor: Colors.primary,
  },
  leaseBadge: { backgroundColor: Colors.accent },
  badgeText: { color: '#fff', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  saveBtn: {
    position: 'absolute', top: 10, right: 10,
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderRadius: 20, padding: 7,
  },
  info: { padding: 14, gap: 3 },
  price: { fontSize: 18, fontWeight: '800', color: Colors.primary, letterSpacing: -0.3 },
  title: { fontSize: 13, fontWeight: '500', color: Colors.textPrimary, marginBottom: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginBottom: 6 },
  meta: { fontSize: 11, color: Colors.textMuted, flex: 1 },
  statsRow: { flexDirection: 'row', gap: 6 },
  statPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: Colors.surface2,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 20,
  },
  statText: { fontSize: 11, color: Colors.textSecondary, fontWeight: '500' },
});
