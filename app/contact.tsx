import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput,
  ScrollView, Linking, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { isValidPhone, PHONE_ERROR, readLocalPhones, rememberLocalPhone, fetchAccountPhones } from '@/lib/phone';
import { useAuthStore } from '@/store/authStore';
import { Colors, Shadows } from '@/constants/Colors';

export default function ContactScreen() {
  const { user } = useAuthStore();
  const [form, setForm] = useState({ name: user?.name ?? '', phone: '', subject: '', message: '' });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [recentPhones, setRecentPhones] = useState<string[]>([]);

  // Signed-in users see only their own account's numbers; signed-out visitors
  // see this device's history. Never mixed — on a shared device that would show
  // one person their predecessor's number.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const phones = user ? await fetchAccountPhones(user.id) : (await readLocalPhones()).slice(0, 3);
      if (!cancelled) setRecentPhones(phones);
    })();
    return () => { cancelled = true; };
  }, [user]);

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const submit = async () => {
    if (!form.name.trim() || !form.phone.trim() || !form.message.trim()) {
      setError('Please fill in all required fields.');
      return;
    }
    if (!isValidPhone(form.phone)) {
      setError(PHONE_ERROR);
      return;
    }
    setSending(true);
    setError('');
    const phone = form.phone.trim();
    const { error: err } = await supabase.from('contact_messages').insert({
      name: form.name.trim(),
      phone,
      subject: form.subject.trim(),
      message: form.message.trim(),
    });
    setSending(false);
    if (err) { setError('Something went wrong. Please try calling us directly.'); return; }
    // Only persist to the device for signed-out visitors — a signed-in user's
    // number is already recoverable from their account history.
    if (!user) await rememberLocalPhone(phone);
    setRecentPhones(prev => [phone, ...prev.filter(p => p !== phone)].slice(0, 3));
    setSent(true);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="arrow-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.heading}>Contact Us</Text>
        <View style={{ width: 22 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <Text style={styles.subtitle}>Have a question or need help? We'd love to hear from you.</Text>

          {/* Get in touch */}
          <View style={styles.card}>
            <InfoRow icon="mail-outline" label="Email" value="support@sonthillu.com" onPress={() => Linking.openURL('mailto:support@sonthillu.com')} />
            <InfoRow icon="call-outline" label="Phone" value="+91 96427 98955" sub="Mon–Sat, 9am–6pm IST" onPress={() => Linking.openURL('tel:+919642798955')} />
            <InfoRow icon="location-outline" label="Office" value="Hyderabad, Telangana, India" />
          </View>

          {/* Support hours */}
          <View style={styles.hoursCard}>
            <Text style={styles.hoursTitle}>Support hours</Text>
            <View style={styles.hoursRow}><Text style={styles.hoursDay}>Monday – Friday</Text><Text style={styles.hoursTime}>9:00 AM – 6:00 PM IST</Text></View>
            <View style={styles.hoursRow}><Text style={styles.hoursDay}>Saturday</Text><Text style={styles.hoursTime}>10:00 AM – 4:00 PM IST</Text></View>
            <View style={styles.hoursRow}><Text style={styles.hoursDay}>Sunday</Text><Text style={styles.hoursTime}>Closed</Text></View>
          </View>

          {/* Form */}
          {sent ? (
            <View style={styles.sentCard}>
              <View style={styles.sentIcon}>
                <Ionicons name="paper-plane-outline" size={24} color={Colors.primary} />
              </View>
              <Text style={styles.sentTitle}>Message sent!</Text>
              <Text style={styles.sentText}>Thanks for reaching out. We'll get back to you within 1–2 business days.</Text>
              <TouchableOpacity onPress={() => { setSent(false); setForm({ name: '', phone: '', subject: '', message: '' }); }}>
                <Text style={styles.sentLink}>Send another message</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.formCard}>
              <Field label="Name *" value={form.name} onChange={v => set('name', v)} placeholder="Your name" />
              <Field label="Mobile Number *" value={form.phone} onChange={v => set('phone', v)} placeholder="10-digit mobile number" keyboardType="phone-pad" />
              {recentPhones.length > 0 && (
                <View style={styles.phoneChipRow}>
                  {recentPhones.map(p => (
                    <TouchableOpacity
                      key={p}
                      onPress={() => set('phone', p)}
                      activeOpacity={0.8}
                      style={[styles.phoneChip, form.phone === p && styles.phoneChipActive]}
                    >
                      <Text style={[styles.phoneChipText, form.phone === p && styles.phoneChipTextActive]}>{p}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              <Field label="Subject" value={form.subject} onChange={v => set('subject', v)} placeholder="How can we help?" />
              <Field label="Message *" value={form.message} onChange={v => set('message', v)} placeholder="Tell us more…" multiline />

              {error ? <Text style={styles.error}>{error}</Text> : null}

              <TouchableOpacity style={styles.submitBtn} onPress={submit} disabled={sending} activeOpacity={0.85}>
                {sending ? <ActivityIndicator color="#fff" /> : (
                  <>
                    <Ionicons name="send" size={15} color="#fff" />
                    <Text style={styles.submitBtnText}>Send message</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          )}

          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function InfoRow({ icon, label, value, sub, onPress }: { icon: any; label: string; value: string; sub?: string; onPress?: () => void }) {
  const Wrapper = onPress ? TouchableOpacity : View;
  return (
    <Wrapper style={styles.infoRow} onPress={onPress} activeOpacity={0.7}>
      <View style={styles.infoIconWrap}>
        <Ionicons name={icon} size={16} color={Colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={[styles.infoValue, onPress && { color: Colors.primary }]}>{value}</Text>
        {sub ? <Text style={styles.infoSub}>{sub}</Text> : null}
      </View>
    </Wrapper>
  );
}

function Field({ label, value, onChange, placeholder, multiline, keyboardType }: any) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.inputMulti]}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={Colors.textMuted}
        multiline={multiline}
        numberOfLines={multiline ? 4 : 1}
        keyboardType={keyboardType ?? 'default'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 16,
  },
  heading: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary },
  scroll: { paddingHorizontal: 20 },
  subtitle: { fontSize: 14, color: Colors.textSecondary, marginBottom: 18, lineHeight: 20 },

  card: { backgroundColor: Colors.surface, borderRadius: 16, padding: 16, marginBottom: 14, ...Shadows.sm },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 8 },
  infoIconWrap: {
    width: 34, height: 34, borderRadius: 12, marginTop: 1,
    backgroundColor: `${Colors.primary}12`, alignItems: 'center', justifyContent: 'center',
  },
  infoLabel: { fontSize: 13, fontWeight: '600', color: Colors.textPrimary },
  infoValue: { fontSize: 13, color: Colors.textSecondary, marginTop: 1 },
  infoSub: { fontSize: 11, color: Colors.textMuted, marginTop: 1 },

  hoursCard: { backgroundColor: `${Colors.primary}0D`, borderWidth: 1, borderColor: `${Colors.primary}33`, borderRadius: 16, padding: 16, marginBottom: 20 },
  hoursTitle: { fontSize: 14, fontWeight: '700', color: Colors.textPrimary, marginBottom: 8 },
  hoursRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  hoursDay: { fontSize: 13, color: Colors.textSecondary },
  hoursTime: { fontSize: 13, color: Colors.textSecondary },

  formCard: {},
  fieldWrap: { marginBottom: 12 },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: Colors.textSecondary, marginBottom: 6 },
  input: { borderWidth: 1.5, borderColor: Colors.border, borderRadius: 10, padding: 12, fontSize: 14, color: Colors.textPrimary, backgroundColor: Colors.surface },
  inputMulti: { height: 90, textAlignVertical: 'top' },
  error: { color: Colors.error, fontSize: 13, marginBottom: 10 },
  phoneChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: -4, marginBottom: 12 },
  phoneChip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16,
    borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.surface,
  },
  phoneChipActive: { backgroundColor: `${Colors.primary}1A`, borderColor: Colors.primary },
  phoneChipText: { fontSize: 12, color: Colors.textSecondary, fontWeight: '600' },
  phoneChipTextActive: { color: Colors.primary },

  submitBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: Colors.primary, borderRadius: 14, paddingVertical: 14, marginTop: 4,
  },
  submitBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },

  sentCard: { alignItems: 'center', backgroundColor: `${Colors.primary}0D`, borderWidth: 1, borderColor: `${Colors.primary}33`, borderRadius: 16, padding: 28 },
  sentIcon: {
    width: 56, height: 56, borderRadius: 28, backgroundColor: `${Colors.primary}1A`,
    alignItems: 'center', justifyContent: 'center', marginBottom: 12,
  },
  sentTitle: { fontSize: 16, fontWeight: '700', color: Colors.textPrimary, marginBottom: 6 },
  sentText: { fontSize: 13, color: Colors.textSecondary, textAlign: 'center', lineHeight: 19, marginBottom: 12 },
  sentLink: { fontSize: 13, fontWeight: '600', color: Colors.primary },
});
