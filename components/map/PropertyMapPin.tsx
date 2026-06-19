import React from 'react';
import { View } from 'react-native';
import { Colors } from '@/constants/Colors';

interface PropertyMapPinProps {
  type: string;
  selected?: boolean;
}

export function PropertyMapPin({ type, selected }: PropertyMapPinProps) {
  const color = (Colors as any)[type] ?? Colors.primary;
  const size = selected ? 26 : 18;

  return (
    <View collapsable={false} style={{ width: size + 8, height: size + 8, alignItems: 'center', justifyContent: 'center' }}>
      {selected && (
        <View style={{
          position: 'absolute',
          width: size + 8, height: size + 8, borderRadius: (size + 8) / 2,
          backgroundColor: color, opacity: 0.25,
        }} />
      )}
      <View style={{
        width: size, height: size, borderRadius: size / 2,
        backgroundColor: color,
        borderWidth: 2.5, borderColor: '#fff',
      }} />
    </View>
  );
}
