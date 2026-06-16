import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { Colors } from '@/constants/Colors';
import { Button } from '@/components/common/Button';
import type { SearchFilters, PropertyType, ListingType } from '@/types';

const PROPERTY_TYPES: { label: string; value: PropertyType }[] = [
  { label: 'Office', value: 'office' },
  { label: 'Retail', value: 'retail' },
  { label: 'Industrial', value: 'industrial' },
  { label: 'Land', value: 'land' },
  { label: 'Mixed Use', value: 'mixed' },
];

const PRICE_RANGES = [
  { label: 'Under $500K', min: 0, max: 500000 },
  { label: '$500K–$1M', min: 500000, max: 1000000 },
  { label: '$1M–$5M', min: 1000000, max: 5000000 },
  { label: '$5M–$20M', min: 5000000, max: 20000000 },
  { label: '$20M+', min: 20000000, max: undefined },
];

const SIZE_RANGES = [
  { label: 'Under 2K SF', min: 0, max: 2000 },
  { label: '2K–10K SF', min: 2000, max: 10000 },
  { label: '10K–50K SF', min: 10000, max: 50000 },
  { label: '50K–200K SF', min: 50000, max: 200000 },
  { label: '200K+ SF', min: 200000, max: undefined },
];

interface FilterSheetProps {
  initialFilters: SearchFilters;
  onApply: (filters: SearchFilters) => void;
  onClose: () => void;
}

export function FilterSheet({ initialFilters, onApply, onClose }: FilterSheetProps) {
  const [types, setTypes] = useState<PropertyType[]>(initialFilters.type ?? []);
  const [listingType, setListingType] = useState<ListingType | undefined>(initialFilters.listingType);
  const [priceRange, setPriceRange] = useState<number>(
    PRICE_RANGES.findIndex((r) => r.min === initialFilters.minPrice)
  );
  const [sizeRange, setSizeRange] = useState<number>(
    SIZE_RANGES.findIndex((r) => r.min === initialFilters.minSize)
  );

  const toggleType = (t: PropertyType) => {
    setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  const handleApply = () => {
    const pr = PRICE_RANGES[priceRange];
    const sr = SIZE_RANGES[sizeRange];
    onApply({
      ...initialFilters,
      type: types.length ? types : undefined,
      listingType,
      minPrice: pr?.min,
      maxPrice: pr?.max,
      minSize: sr?.min,
      maxSize: sr?.max,
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.handle} />
      <Text style={styles.title}>Filter Properties</Text>

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Listing Type */}
        <Section label="Listing Type">
          <Row>
            <Chip label="For Sale"   active={listingType === 'sale'}  onPress={() => setListingType(listingType === 'sale' ? undefined : 'sale')} />
            <Chip label="For Lease"  active={listingType === 'lease'} onPress={() => setListingType(listingType === 'lease' ? undefined : 'lease')} />
          </Row>
        </Section>

        {/* Property Type */}
        <Section label="Property Type">
          <Row wrap>
            {PROPERTY_TYPES.map((t) => (
              <Chip key={t.value} label={t.label} active={types.includes(t.value)} onPress={() => toggleType(t.value)} />
            ))}
          </Row>
        </Section>

        {/* Price */}
        <Section label="Price Range">
          {PRICE_RANGES.map((r, i) => (
            <RadioRow key={i} label={r.label} selected={priceRange === i} onPress={() => setPriceRange(i === priceRange ? -1 : i)} />
          ))}
        </Section>

        {/* Size */}
        <Section label="Size">
          {SIZE_RANGES.map((r, i) => (
            <RadioRow key={i} label={r.label} selected={sizeRange === i} onPress={() => setSizeRange(i === sizeRange ? -1 : i)} />
          ))}
        </Section>
      </ScrollView>

      <View style={styles.footer}>
        <Button title="Clear All" variant="outline" onPress={() => { setTypes([]); setListingType(undefined); setPriceRange(-1); setSizeRange(-1); }} style={styles.clearBtn} />
        <Button title="Apply Filters" onPress={handleApply} style={styles.applyBtn} />
      </View>
    </View>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{label}</Text>
      {children}
    </View>
  );
}

function Row({ children, wrap }: { children: React.ReactNode; wrap?: boolean }) {
  return <View style={[styles.row, wrap && styles.rowWrap]}>{children}</View>;
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      style={[styles.chip, active && styles.chipActive]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function RadioRow({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.radioRow} onPress={onPress} activeOpacity={0.7}>
      <View style={[styles.radio, selected && styles.radioSelected]}>
        {selected && <View style={styles.radioDot} />}
      </View>
      <Text style={styles.radioLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20 },
  handle: { width: 40, height: 4, backgroundColor: Colors.border, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  title: { fontSize: 20, fontWeight: '700', color: Colors.textPrimary, marginBottom: 20 },
  section: { marginBottom: 24 },
  sectionLabel: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 8 },
  rowWrap: { flexWrap: 'wrap' },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1.5, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: 13, color: Colors.textSecondary, fontWeight: '500' },
  chipTextActive: { color: '#fff' },
  radioRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 12 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  radioSelected: { borderColor: Colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.primary },
  radioLabel: { fontSize: 14, color: Colors.textPrimary },
  footer: { flexDirection: 'row', gap: 12, paddingTop: 16, borderTopWidth: 1, borderColor: Colors.border },
  clearBtn: { flex: 1 },
  applyBtn: { flex: 2 },
});
