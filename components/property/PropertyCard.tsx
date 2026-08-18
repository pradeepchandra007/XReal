import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Colors, Shadows } from '@/constants/Colors';
import { typeLabel } from '@/lib/propertyTypes';
import { nativeFrameStyle } from '@/lib/imagePosition';
import type { Property } from '@/types';

const { width } = Dimensions.get('window');
const CARD_WIDTH = width * 0.74;
const PLACEHOLDER = 'https://via.placeholder.com/400x220/EEF0F7/6C5CE7';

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
  const images = property.images?.length ? property.images : [PLACEHOLDER];
  const extra = images.length - 3; // images beyond the 3 we show

  return (
    <TouchableOpacity
      style={[styles.card, compact && styles.cardCompact]}
      activeOpacity={0.93}
      onPress={() => router.push(`/property/${property.id}`)}
    >
      {/* Image grid */}
      <View style={[styles.imageWrap, compact && styles.imageWrapCompact]}>
        {images.length === 1 ? (
          /* Single image — full width */
          <Image
            source={{ uri: images[0] }}
            style={[styles.imageFull, nativeFrameStyle(property.image_positions, images[0]).imageStyle]}
            contentFit="cover"
            contentPosition={nativeFrameStyle(property.image_positions, images[0]).contentPosition}
            transition={300}
          />
        ) : (
          /* 2-col grid: main left + up to 2 stacked right.
             Each tile is wrapped in an overflow:'hidden' View — a zoomed photo
             is scaled past its own bounds and would otherwise spill over its
             neighbours. */
          <View style={styles.imageGrid}>
            <View style={styles.imageMainWrap}>
              <Image
                source={{ uri: images[0] }}
                style={[styles.imageFull, nativeFrameStyle(property.image_positions, images[0]).imageStyle]}
                contentFit="cover"
                contentPosition={nativeFrameStyle(property.image_positions, images[0]).contentPosition}
                transition={300}
              />
            </View>
            <View style={styles.imageSide}>
              <View style={styles.imageSmallWrap}>
                <Image
                  source={{ uri: images[1] ?? PLACEHOLDER }}
                  style={[styles.imageFull, nativeFrameStyle(property.image_positions, images[1]).imageStyle]}
                  contentFit="cover"
                  contentPosition={nativeFrameStyle(property.image_positions, images[1]).contentPosition}
                  transition={300}
                />
              </View>
              <View style={styles.imageSmallWrap}>
                <Image
                  source={{ uri: images[2] ?? PLACEHOLDER }}
                  style={[styles.imageFull, nativeFrameStyle(property.image_positions, images[2]).imageStyle]}
                  contentFit="cover"
                  contentPosition={nativeFrameStyle(property.image_positions, images[2]).contentPosition}
                  transition={300}
                />
                {extra > 0 && (
                  <View style={styles.moreOverlay}>
                    <Text style={styles.moreText}>+{extra}</Text>
                  </View>
                )}
              </View>
            </View>
          </View>
        )}

        {/* Sold / Leased overlay */}
        {(property.status === 'sold' || property.status === 'leased') && (
          <View style={styles.soldOverlay}>
            <View style={[styles.soldBanner, property.status === 'leased' && styles.leasedBanner]}>
              <Ionicons
                name={property.status === 'sold' ? 'checkmark-circle' : 'key'}
                size={15}
                color="#fff"
              />
              <Text style={styles.soldText}>
                {property.status === 'sold' ? 'SOLD' : 'LEASED'}
              </Text>
            </View>
          </View>
        )}

        {/* Badges */}
        <View style={styles.topRow}>
          <View style={[styles.badge, { backgroundColor: typeColor }]}>
            <Text style={styles.badgeText}>{typeLabel(property.type).toUpperCase()}</Text>
          </View>
          <View style={[styles.listingBadge, property.listingType === 'lease' && styles.leaseBadge]}>
            <Text style={styles.badgeText}>
              {property.listingType === 'sale' ? 'SALE' : 'LEASE'}
            </Text>
          </View>

          {/* Boosted listings are paid/manual placement, so they're labelled.
              Unlabelled promotion is what people object to, and it costs
              nothing to be straight about it. */}
          {!!property.priority && property.priority > 0 && (
            <View style={styles.promotedBadge} accessibilityLabel="Promoted listing">
              <Ionicons name="trending-up" size={12} color="#2F7FE0" />
            </View>
          )}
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

          {/* Brand new vs resale, pushed right. Distinct colours so it's
              scannable down a list rather than needing to be read. */}
          {property.propertyCondition && (
            <View
              style={[
                styles.conditionBadge,
                property.propertyCondition === 'new' ? styles.conditionNew : styles.conditionResale,
              ]}
            >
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
  const n = Number(price);
  const base = n >= 10000000 ? `₹${(n / 10000000).toFixed(2).replace(/\.?0+$/, '')}Cr`
             : n >= 100000   ? `₹${(n / 100000).toFixed(2).replace(/\.?0+$/, '')}L`
             : `₹${n.toLocaleString('en-IN')}`;
  if (unit === 'sqft') return `${base}/SF`;
  if (unit === 'month') return `${base}/mo`;
  return base;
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
  imageFull: { width: '100%', height: '100%' },
  imageGrid: { flexDirection: 'row', flex: 1, gap: 2 },
  imageMainWrap: { flex: 2, height: '100%', overflow: 'hidden' },
  imageSide: { flex: 1, flexDirection: 'column', gap: 2 },
  imageSmall: { flex: 1, width: '100%' },
  imageSmallWrap: { flex: 1, position: 'relative', overflow: 'hidden' },
  moreOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center', justifyContent: 'center',
  },
  moreText: { color: '#fff', fontSize: 16, fontWeight: '700' },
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
  promotedBadge: {
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 6, paddingVertical: 4, borderRadius: 6,
  },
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
  statsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: Colors.surface2,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 20,
  },
  statText: { fontSize: 11, color: Colors.textSecondary, fontWeight: '500' },
  // marginLeft:auto pushes the badge to the right edge of the row
  conditionBadge: {
    marginLeft: 'auto', paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 6, borderWidth: 1,
  },
  conditionNew: { backgroundColor: `${Colors.primary}14`, borderColor: `${Colors.primary}55` },
  conditionResale: { backgroundColor: '#FFF8E7', borderColor: '#F0C97A' },
  conditionText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  conditionTextNew: { color: Colors.primary },
  conditionTextResale: { color: '#A9761B' },
  soldOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  soldBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#C0392B',
    paddingHorizontal: 16, paddingVertical: 8,
    borderRadius: 8,
    transform: [{ rotate: '-12deg' }],
  },
  leasedBanner: { backgroundColor: '#7B5EA7' },
  soldText: { color: '#fff', fontSize: 16, fontWeight: '900', letterSpacing: 2 },
});
