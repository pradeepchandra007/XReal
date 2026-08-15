import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView,
  KeyboardAvoidingView, Platform, ActivityIndicator, Keyboard,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { Colors, Shadows } from '@/constants/Colors';
import { PropertyCard } from '@/components/property/PropertyCard';
import { supabase } from '@/lib/supabase';
import { usePropertyStore } from '@/store/propertyStore';
import { useAuthStore } from '@/store/authStore';
import type { Property } from '@/types';

interface Msg {
  role: 'user' | 'assistant';
  text: string;
  /** Listings the assistant looked at for this reply */
  properties?: Property[];
  /** Ways out of a dead end, sent verbatim when tapped */
  suggestions?: string[];
  error?: boolean;
}

const OPENERS = [
  '3 BHK in Kokapet under ₹2 crore',
  'Brand new commercial space for lease',
  'What land do you have near Kompally?',
  'Show me villas in Hyderabad',
];

const GREETING: Msg = {
  role: 'assistant',
  text: "Hi! Tell me what you're looking for — area, budget, type of property — and I'll pull up what we have.",
};

/**
 * The Edge Function returns raw database columns; the app's Property type is
 * camelCase. Same mapping the rest of the app does when reading from Supabase.
 */
function toProperty(row: any): Property {
  return {
    ...row,
    priceUnit: row.price_unit,
    listingType: row.listing_type,
    propertyCondition: row.property_condition,
    contactPhone: row.contact_phone,
    agentPhone: row.agent_phone,
  };
}

export default function AssistantScreen() {
  const [messages, setMessages] = useState<Msg[]>([GREETING]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const { savedIds, toggleSaved } = usePropertyStore();
  const { user } = useAuthStore();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ q?: string }>();

  useEffect(() => {
    // Delayed so the new bubble has laid out before we scroll to it
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(t);
  }, [messages, busy]);

  // A question typed into the home tab's Ask AI box arrives as ?q= and is sent
  // straight away, so the handover feels like one continuous action.
  const handedOver = useRef(false);
  useEffect(() => {
    const q = params.q?.trim();
    if (!q || handedOver.current) return;
    handedOver.current = true;
    send(q);
  }, [params.q]);

  const handleToggleSave = (id: string) => {
    if (!user) { router.push('/(tabs)/profile'); return; }
    toggleSaved(user.id, id);
  };

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || busy) return;

    const next: Msg[] = [...messages, { role: 'user', text: question }];
    setMessages(next);
    setInput('');
    setBusy(true);
    Keyboard.dismiss();

    try {
      // Only role/text goes up — cards are a rendering concern, and resending
      // them would waste tokens on every turn.
      const { data, error } = await supabase.functions.invoke('ai-assistant', {
        body: {
          messages: next
            .filter(m => m.text && !m.error)
            .map(m => ({ role: m.role, content: m.text })),
          // Attribution only — lets a lead created here show up under the
          // signed-in user's inquiries.
          user_id: user?.id ?? null,
        },
      });

      if (error || data?.error) {
        let msg = data?.error as string | undefined;
        if (!msg && error) {
          const ctx = (error as any).context;
          try { msg = JSON.parse((await ctx?.text?.()) ?? '{}').error; } catch { /* not JSON */ }
          console.error('[ai-assistant]', ctx?.status ?? '', error);
        }
        setMessages([...next, {
          role: 'assistant',
          text: msg ?? "I couldn't reach the assistant. Please try again in a moment.",
          error: true,
        }]);
      } else {
        setMessages([...next, {
          role: 'assistant',
          text: data.text || "Here's what I found.",
          properties: ((data.properties ?? []) as any[]).map(toProperty),
          suggestions: (data.suggestions ?? []) as string[],
        }]);
      }
    } catch {
      setMessages([...next, {
        role: 'assistant',
        text: "I couldn't reach the assistant. Please try again in a moment.",
        error: true,
      }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Ionicons name="sparkles" size={18} color={Colors.primary} />
          <Text style={styles.title}>AI Search</Text>
        </View>
        {messages.length > 1 && (
          <TouchableOpacity onPress={() => setMessages([GREETING])} hitSlop={10}>
            <Text style={styles.newChat}>New chat</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* iOS pads for the keyboard; Android pans the whole window instead
          (softwareKeyboardLayoutMode in app.json), so padding there would
          shift the composer twice. */}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.bottom + 56 : 0}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {messages.map((m, i) => (
            <View key={i} style={styles.turn}>
              <View
                style={[
                  styles.bubble,
                  m.role === 'user' ? styles.bubbleUser : m.error ? styles.bubbleError : styles.bubbleBot,
                ]}
              >
                <Text style={[
                  styles.bubbleText,
                  m.role === 'user' && styles.bubbleTextUser,
                  m.error && styles.bubbleTextError,
                ]}>
                  {m.text}
                </Text>
              </View>

              {/* Offered when a search came back empty — one tap re-asks with
                  a looser filter instead of making the user rephrase. */}
              {!!m.suggestions?.length && i === messages.length - 1 && !busy && (
                <View style={styles.suggestions}>
                  {m.suggestions.map(sg => (
                    <TouchableOpacity
                      key={sg}
                      style={styles.suggestion}
                      onPress={() => send(sg)}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.suggestionText}>{sg}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {/* Real listings — same card as the rest of the app, so saving
                  and navigation behave identically inside the chat. */}
              {!!m.properties?.length && (
                <View style={styles.cards}>
                  {m.properties.map(p => (
                    <View key={p.id} style={styles.cardWrap}>
                      <PropertyCard
                        property={p}
                        compact
                        isSaved={savedIds.has(p.id)}
                        onToggleSave={() => handleToggleSave(p.id)}
                      />
                    </View>
                  ))}
                </View>
              )}
            </View>
          ))}

          {busy && (
            <View style={[styles.bubble, styles.bubbleBot, styles.typing]}>
              <ActivityIndicator size="small" color={Colors.primary} />
            </View>
          )}

          {messages.length === 1 && (
            <View style={styles.openers}>
              {OPENERS.map(o => (
                <TouchableOpacity key={o} style={styles.opener} onPress={() => send(o)} activeOpacity={0.7}>
                  <Text style={styles.openerText}>{o}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>

        <View style={styles.composer}>
          <TextInput
            value={input}
            onChangeText={setInput}
            onSubmitEditing={() => send(input)}
            placeholder="What are you looking for?"
            placeholderTextColor={Colors.textMuted}
            style={styles.input}
            returnKeyType="send"
            autoCorrect={false}
            multiline
          />
          <TouchableOpacity
            onPress={() => send(input)}
            disabled={!input.trim() || busy}
            style={[styles.sendBtn, (!input.trim() || busy) && styles.sendBtnOff]}
          >
            <Ionicons name="arrow-up" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { fontSize: 20, fontWeight: '800', color: Colors.textPrimary },
  newChat: { fontSize: 13, color: Colors.textSecondary, fontWeight: '600' },

  list: { paddingHorizontal: 16, paddingBottom: 24 },
  turn: { marginBottom: 14 },
  bubble: {
    maxWidth: '88%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18,
  },
  bubbleUser: {
    alignSelf: 'flex-end', backgroundColor: Colors.primary, borderBottomRightRadius: 5,
  },
  bubbleBot: {
    alignSelf: 'flex-start', backgroundColor: Colors.surface,
    borderWidth: 1, borderColor: Colors.border, borderBottomLeftRadius: 5,
  },
  bubbleError: {
    alignSelf: 'flex-start', backgroundColor: '#FEF6E7',
    borderWidth: 1, borderColor: '#F5D9A8', borderBottomLeftRadius: 5,
  },
  bubbleText: { fontSize: 14.5, lineHeight: 21, color: Colors.textPrimary },
  bubbleTextUser: { color: '#fff' },
  bubbleTextError: { color: '#8A6014' },
  typing: { paddingVertical: 14, paddingHorizontal: 20 },

  suggestions: { marginTop: 10, gap: 8, alignItems: 'flex-start' },
  suggestion: {
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: `${Colors.primary}55`,
    borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9,
  },
  suggestionText: { fontSize: 13, color: Colors.primary, fontWeight: '600' },

  cards: { marginTop: 12, gap: 12 },
  cardWrap: {},

  openers: { marginTop: 18, gap: 8, alignItems: 'flex-start' },
  opener: {
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
    borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9,
  },
  openerText: { fontSize: 13, color: Colors.textSecondary, fontWeight: '500' },

  composer: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8,
    paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12,
    borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.background,
  },
  input: {
    flex: 1, maxHeight: 110, minHeight: 44,
    backgroundColor: Colors.surface, borderWidth: 1.5, borderColor: Colors.border,
    borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12,
    fontSize: 15, color: Colors.textPrimary,
  },
  sendBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.primary,
    alignItems: 'center', justifyContent: 'center', ...Shadows.sm,
  },
  sendBtnOff: { opacity: 0.4 },
});
