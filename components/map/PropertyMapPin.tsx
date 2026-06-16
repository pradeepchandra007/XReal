import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Colors } from '@/constants/Colors';

interface PropertyMapPinProps {
  price: number;
  priceUnit: string;
  type: string;
  selected?: boolean;
  onPress?: () => void;
}

export function PropertyMapPin({ price, priceUnit, type, selected, onPress }: PropertyMapPinProps) {
  const color = (Colors as any)[type] ?? Colors.primary;
  const label = formatPinPrice(price, priceUnit);

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85}>
      <View style={[styles.pin, { backgroundColor: selected ? Colors.accent : color }, selected && styles.pinSelected]}>
        <Text style={styles.label}>{label}</Text>
      </View>
      <View style={[styles.tail, { borderTopColor: selected ? Colors.accent : color }]} />
    </TouchableOpacity>
  );
}

function formatPinPrice(price: number, unit: string): string {
  if (price >= 1_000_000) return `$${(price / 1_000_000).toFixed(1)}M`;
  if (price >= 1_000) return `$${Math.round(price / 1_000)}K`;
  return `$${price}`;
}

const styles = StyleSheet.create({
  pin: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    minWidth: 52,
    alignItems: 'center',
  },
  pinSelected: {
    transform: [{ scale: 1.1 }],
  },
  label: { color: '#fff', fontSize: 11, fontWeight: '700' },
  tail: {
    width: 0, height: 0,
    borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 8,
    borderLeftColor: 'transparent', borderRightColor: 'transparent',
    alignSelf: 'center',
  },
});
