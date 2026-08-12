import React, { useState, useEffect, useRef } from 'react';
import {
  View, TextInput, TouchableOpacity, StyleSheet,
  FlatList, Text, Keyboard,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Shadows } from '@/constants/Colors';
import { fetchSuggestions } from '@/lib/api';
import { suggestPlaces, getCurrentLocation, type Coords } from '@/lib/geo';

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onSubmit?: (text?: string) => void;
  onFilterPress?: () => void;
  placeholder?: string;
}

export function SearchBar({ value, onChangeText, onSubmit, onFilterPress, placeholder }: SearchBarProps) {
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [cachedCoords, setCachedCoords] = useState<Coords | null>(null);

  // Resolved once in the background; suggestions never wait on it.
  useEffect(() => { getCurrentLocation().then(setCachedCoords).catch(() => {}); }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!focused || value.length < 2) { setSuggestions([]); return; }

    let stale = false;

    debounceRef.current = setTimeout(() => {
      // Rendered progressively rather than with Promise.all: our own listings
      // come back in one round-trip, while place lookups may hit an external
      // geocoder. Waiting for both made every keystroke pay the slowest path.
      //
      // Each source is guarded so one failing can't wipe out the other, and
      // `stale` stops a slow response from overwriting a newer query.
      let listings: string[] = [];
      let places: string[] = [];

      const render = () => {
        if (stale) return;
        const seen = new Set<string>();
        const merged: string[] = [];
        for (const s of [...listings, ...places]) {
          const k = s.toLowerCase().trim();
          if (!k || seen.has(k)) continue;
          seen.add(k);
          merged.push(s);
          if (merged.length === 6) break;
        }
        setSuggestions(merged);
      };

      fetchSuggestions(value)
        .then(r => { listings = r; render(); })
        .catch(() => {});

      // Location is read from cache only — blocking on a permissions call
      // would mean an empty dropdown whenever it hangs.
      suggestPlaces(value, cachedCoords)
        .then(r => { places = r; render(); })
        .catch(() => {});
    }, 220);

    return () => {
      stale = true;
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [value, focused]);

  const handleSelect = (suggestion: string) => {
    onChangeText(suggestion);
    setSuggestions([]);
    Keyboard.dismiss();
    onSubmit?.(suggestion);
  };

  const handleClear = () => {
    onChangeText('');
    setSuggestions([]);
  };

  const highlight = (text: string) => {
    if (!value || value.length < 2) return <Text style={styles.suggestionText}>{text}</Text>;
    const idx = text.toLowerCase().indexOf(value.toLowerCase());
    if (idx === -1) return <Text style={styles.suggestionText}>{text}</Text>;
    return (
      <Text style={styles.suggestionText}>
        {text.slice(0, idx)}
        <Text style={styles.suggestionHighlight}>{text.slice(idx, idx + value.length)}</Text>
        {text.slice(idx + value.length)}
      </Text>
    );
  };

  return (
    <View style={styles.wrapper}>
      {/* Search input */}
      <View style={[styles.container, focused && styles.focused]}>
        <Ionicons name="search-outline" size={20} color={focused ? Colors.primary : Colors.textSecondary} style={styles.icon} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={() => { setSuggestions([]); onSubmit?.(); }}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => { setFocused(false); setSuggestions([]); }, 150)}
          placeholder={placeholder ?? 'City, address, or property type…'}
          placeholderTextColor={Colors.textMuted}
          returnKeyType="search"
          style={styles.input}
          autoCorrect={false}
        />
        {value.length > 0 && (
          <TouchableOpacity onPress={handleClear} style={styles.clearBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        )}
        {onFilterPress && (
          <View style={styles.divider} />
        )}
        {onFilterPress && (
          <TouchableOpacity onPress={onFilterPress} style={styles.filterBtn}>
            <Ionicons name="options-outline" size={20} color={Colors.primary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Suggestions dropdown */}
      {suggestions.length > 0 && (
        <View style={styles.dropdown}>
          {/* Header label */}
          <View style={styles.dropdownHeader}>
            <Ionicons name="search" size={12} color={Colors.textMuted} />
            <Text style={styles.dropdownHeaderText}>Suggestions</Text>
          </View>

          <FlatList
            data={suggestions}
            keyExtractor={(item, i) => `${item}-${i}`}
            keyboardShouldPersistTaps="always"
            scrollEnabled={false}
            renderItem={({ item, index }) => (
              <TouchableOpacity
                style={[
                  styles.suggestionRow,
                  index === suggestions.length - 1 && styles.suggestionRowLast,
                ]}
                // onPressIn, not onPress: the blur timer that hides this
                // dropdown can otherwise unmount the row before onPress fires
                onPressIn={() => handleSelect(item)}
                activeOpacity={0.7}
              >
                <View style={styles.sugIconWrap}>
                  <Ionicons name="location-outline" size={15} color={Colors.primary} />
                </View>
                <View style={styles.sugContent}>
                  {highlight(item)}
                </View>
                <Ionicons name="arrow-up-outline" size={14} color={Colors.textMuted} />
              </TouchableOpacity>
            )}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { zIndex: 100 },

  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 14,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: Colors.border,
    ...Shadows.sm,
  },
  focused: {
    borderColor: Colors.primary,
    ...Shadows.md,
  },
  icon: { marginRight: 8 },
  input: {
    flex: 1,
    height: 48,
    fontSize: 15,
    color: Colors.textPrimary,
  },
  clearBtn: { marginLeft: 4 },
  divider: {
    width: 1,
    height: 24,
    backgroundColor: Colors.border,
    marginHorizontal: 10,
  },
  filterBtn: {
    padding: 6,
    backgroundColor: `${Colors.primary}12`,
    borderRadius: 8,
  },

  // Dropdown
  dropdown: {
    position: 'absolute',
    top: 58,
    left: 0,
    right: 0,
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Colors.border,
    overflow: 'hidden',
    ...Shadows.lg,
  },
  dropdownHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: Colors.background,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  dropdownHeaderText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textMuted,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    gap: 10,
  },
  suggestionRowLast: {
    borderBottomWidth: 0,
  },
  sugIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: `${Colors.primary}10`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sugContent: { flex: 1 },
  suggestionText: {
    fontSize: 14,
    color: Colors.textPrimary,
    fontWeight: '400',
  },
  suggestionHighlight: {
    color: Colors.primary,
    fontWeight: '700',
  },
});
