import React, { useState, useEffect, useRef } from 'react';
import {
  View, TextInput, TouchableOpacity, StyleSheet,
  Text, Keyboard,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Shadows } from '@/constants/Colors';
import { fetchSuggestionItems, type SuggestionItem } from '@/lib/api';
import { suggestPlaces, getCurrentLocation, type Coords } from '@/lib/geo';

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onSubmit?: (text?: string) => void;
  onFilterPress?: () => void;
  placeholder?: string;
  /** Active search terms, rendered as removable tokens inside the field */
  chips?: string[];
  onRemoveChip?: (chip: string) => void;
  /** When set, the × at the end of the field clears terms and filters too */
  onClearAll?: () => void;
}

export function SearchBar({
  value, onChangeText, onSubmit, onFilterPress, placeholder,
  chips = [], onRemoveChip, onClearAll,
}: SearchBarProps) {
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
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
      let listings: SuggestionItem[] = [];
      let places: SuggestionItem[] = [];

      const render = () => {
        if (stale) return;
        const seen = new Set<string>();
        const cities: SuggestionItem[] = [];
        const properties: SuggestionItem[] = [];

        // Locations lead — that's usually what someone is searching for.
        for (const s of [...listings, ...places]) {
          const k = s.label.toLowerCase().trim();
          if (!k || seen.has(k)) continue;
          seen.add(k);
          (s.type === 'city' ? cities : properties).push(s);
        }
        setSuggestions([...cities.slice(0, 4), ...properties.slice(0, 4)]);
      };

      fetchSuggestionItems(value)
        .then(r => { listings = r; render(); })
        .catch(() => {});

      // Location is read from cache only — blocking on a permissions call
      // would mean an empty dropdown whenever it hangs.
      suggestPlaces(value, cachedCoords)
        .then(r => { places = r.map(label => ({ type: 'city' as const, label })); render(); })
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

  // One control: clears what's typed, the tokens, and any filters — whichever
  // of those are actually set.
  const handleClear = () => {
    onChangeText('');
    setSuggestions([]);
    onClearAll?.();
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

        {/* Chips share the field with the input and wrap onto new lines, so the
            bar grows rather than squeezing what's being typed. */}
        <View style={styles.fieldBody}>
          {chips.map(chip => (
            <View key={chip} style={styles.chip}>
              <Text style={styles.chipText} numberOfLines={1}>{chip}</Text>
              <TouchableOpacity
                onPress={() => onRemoveChip?.(chip)}
                hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
              >
                <Ionicons name="close" size={13} color={Colors.primary} />
              </TouchableOpacity>
            </View>
          ))}
          <TextInput
            value={value}
            onChangeText={onChangeText}
            onSubmitEditing={() => { setSuggestions([]); onSubmit?.(); }}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => { setFocused(false); setSuggestions([]); }, 150)}
            onKeyPress={e => {
              // Backspace on an empty input removes the last chip — standard
              // token-field behaviour. Android soft keyboards don't always
              // report this, so the × on each chip stays the reliable path.
              if (e.nativeEvent.key === 'Backspace' && !value && chips.length) {
                onRemoveChip?.(chips[chips.length - 1]);
              }
            }}
            placeholder={placeholder ?? (chips.length ? 'Add another area…' : 'City, address, or property type…')}
            placeholderTextColor={Colors.textMuted}
            returnKeyType="search"
            style={styles.input}
            autoCorrect={false}
          />
        </View>

        {(value.length > 0 || (!!onClearAll && chips.length > 0)) && (
          <TouchableOpacity
            onPress={handleClear}
            style={styles.clearBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel={onClearAll ? 'Clear search and filters' : 'Clear'}
          >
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

      {/* Suggestions dropdown — locations first, then individual listings */}
      {suggestions.length > 0 && (
        <View style={styles.dropdown}>
          {(['city', 'property'] as const).map(group => {
            const items = suggestions.filter(s => s.type === group);
            if (!items.length) return null;
            return (
              <View key={group}>
                <View style={styles.dropdownHeader}>
                  <Ionicons
                    name={group === 'city' ? 'location' : 'business'}
                    size={11}
                    color={Colors.textMuted}
                  />
                  <Text style={styles.dropdownHeaderText}>
                    {group === 'city' ? 'Cities & Areas' : 'Properties'}
                  </Text>
                </View>
                {items.map((item, i) => (
                  <TouchableOpacity
                    key={`${item.type}-${item.label}-${i}`}
                    style={[styles.suggestionRow, i === items.length - 1 && styles.suggestionRowLast]}
                    // onPressIn, not onPress: the blur timer that hides this
                    // dropdown can otherwise unmount the row before onPress fires
                    onPressIn={() => handleSelect(item.label)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.sugIconWrap, item.type === 'property' && styles.sugIconWrapProperty]}>
                      <Ionicons
                        name={item.type === 'city' ? 'location-outline' : 'home-outline'}
                        size={15}
                        color={item.type === 'city' ? Colors.primary : Colors.textSecondary}
                      />
                    </View>
                    <View style={styles.sugContent}>
                      {highlight(item.label)}
                      {item.sub ? <Text style={styles.sugSub}>{item.sub}</Text> : null}
                    </View>
                    <Ionicons name="arrow-up-outline" size={14} color={Colors.textMuted} />
                  </TouchableOpacity>
                ))}
              </View>
            );
          })}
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
    minHeight: 48,
    borderWidth: 1.5,
    borderColor: Colors.border,
    ...Shadows.sm,
  },
  focused: {
    borderColor: Colors.primary,
    ...Shadows.md,
  },
  icon: { marginRight: 8 },
  fieldBody: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: `${Colors.primary}18`,
    borderWidth: 1,
    borderColor: `${Colors.primary}33`,
    borderRadius: 14,
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.primary,
    flexShrink: 1,
  },
  input: {
    flex: 1,
    minWidth: 110,
    height: 34,
    fontSize: 15,
    padding: 0,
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
    // Anchored to the field's own height, not a fixed offset — the bar grows
    // as chips wrap onto extra lines.
    top: '100%',
    marginTop: 8,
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
  sugIconWrapProperty: { backgroundColor: `${Colors.textSecondary}12` },
  sugContent: { flex: 1 },
  sugSub: { fontSize: 11, color: Colors.textMuted, marginTop: 1 },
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
