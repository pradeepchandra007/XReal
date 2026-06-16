import React, { useState } from 'react';
import {
  View, Text, TextInput, StyleSheet,
  TouchableOpacity, KeyboardAvoidingView, Platform, ScrollView, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Shadows } from '@/constants/Colors';
import { Button } from '@/components/common/Button';
import { useAuthStore } from '@/store/authStore';

export default function SignUpScreen() {
  const { signUp, loading } = useAuthStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);

  const handleSignUp = async () => {
    if (!name || !email || !password) { Alert.alert('Please fill all fields'); return; }
    if (password.length < 8) { Alert.alert('Password must be at least 8 characters'); return; }
    try {
      await signUp(email.trim(), password, name.trim());
      Alert.alert('Account Created', 'Check your email to confirm your account.', [
        { text: 'OK', onPress: () => router.replace('/(tabs)') },
      ]);
    } catch (e: any) {
      Alert.alert('Sign Up Failed', e.message);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <TouchableOpacity onPress={() => router.back()} style={styles.back}>
            <Ionicons name="arrow-back" size={24} color={Colors.primary} />
          </TouchableOpacity>

          <Text style={styles.title}>Create Account</Text>
          <Text style={styles.subtitle}>Join XReal to browse commercial properties</Text>

          <View style={styles.form}>
            <Field label="Full Name" value={name} onChangeText={setName} placeholder="Jane Smith" />
            <Field label="Email" keyboardType="email-address" value={email} onChangeText={setEmail} placeholder="you@example.com" />
            <View style={styles.fieldWrap}>
              <Text style={styles.label}>Password</Text>
              <View style={styles.pwWrap}>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Min 8 characters"
                  placeholderTextColor={Colors.textMuted}
                  secureTextEntry={!showPw}
                  style={styles.pwInput}
                />
                <TouchableOpacity onPress={() => setShowPw(!showPw)}>
                  <Ionicons name={showPw ? 'eye-off-outline' : 'eye-outline'} size={20} color={Colors.textMuted} />
                </TouchableOpacity>
              </View>
            </View>

            <Button title="Create Account" onPress={handleSignUp} loading={loading} style={styles.submitBtn} />

            <TouchableOpacity style={styles.switchLink} onPress={() => router.replace('/(auth)/sign-in')}>
              <Text style={styles.switchText}>
                Already have an account? <Text style={styles.switchAction}>Sign In</Text>
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, value, onChangeText, placeholder, keyboardType }: any) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value} onChangeText={onChangeText} placeholder={placeholder}
        placeholderTextColor={Colors.textMuted} keyboardType={keyboardType}
        autoCapitalize={keyboardType === 'email-address' ? 'none' : 'words'}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  container: { padding: 24, paddingTop: 8 },
  back: { marginBottom: 24 },
  title: { fontSize: 28, fontWeight: '800', color: Colors.textPrimary, marginBottom: 4 },
  subtitle: { fontSize: 15, color: Colors.textSecondary, marginBottom: 32 },
  form: { gap: 16 },
  fieldWrap: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: Colors.textPrimary },
  input: {
    backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14,
    fontSize: 15, color: Colors.textPrimary, borderWidth: 1.5, borderColor: Colors.border, ...Shadows.sm,
  },
  pwWrap: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 16,
    borderWidth: 1.5, borderColor: Colors.border, ...Shadows.sm,
  },
  pwInput: { flex: 1, paddingVertical: 14, fontSize: 15, color: Colors.textPrimary },
  submitBtn: { marginTop: 8 },
  switchLink: { alignItems: 'center' },
  switchText: { fontSize: 14, color: Colors.textSecondary },
  switchAction: { color: Colors.primary, fontWeight: '700' },
});
