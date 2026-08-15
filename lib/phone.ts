import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

// Fallback for listings whose assigned agent has no number on file (or that
// have no agent yet) — calls route to the main desk rather than dead-ending.
export const DEFAULT_AGENT_PHONE = '+919642798955';

// Strips formatting (spaces, dashes, brackets) and any +91 / 91 / leading-0
// prefix so the same number typed different ways validates the same.
export function normalizePhone(input: string): string {
  const digits = (input ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

export function isValidPhone(input: string): boolean {
  return normalizePhone(input).length === 10;
}

export const PHONE_ERROR = 'Please enter a valid 10-digit mobile number.';

// Numbers submitted from this device before, so signed-out visitors don't have
// to retype. Deliberately NOT shown to signed-in users, and never written while
// signed in — on a shared device that would leak one person's number to another.
// Signed-in users get fetchAccountPhones() instead.
const PHONES_KEY = 'sonthillu_recent_phones';

export async function readLocalPhones(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(PHONES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((p: any) => typeof p === 'string' && p.trim()) : [];
  } catch { return []; }
}

export async function rememberLocalPhone(phone: string) {
  try {
    const prev = await readLocalPhones();
    const next = [phone, ...prev.filter(p => p !== phone)].slice(0, 3);
    await AsyncStorage.setItem(PHONES_KEY, JSON.stringify(next));
  } catch { /* storage unavailable — suggestions just won't persist */ }
}

// A signed-in user's own numbers: their profile number plus any they've used on
// past inquiries, most recent first.
export async function fetchAccountPhones(userId: string): Promise<string[]> {
  const [{ data: inqs }, { data: profile }] = await Promise.all([
    supabase.from('inquiries').select('phone').eq('user_id', userId)
      .not('phone', 'is', null).order('created_at', { ascending: false }).limit(20),
    supabase.from('profiles').select('phone').eq('id', userId).maybeSingle(),
  ]);
  const all = [(profile as any)?.phone, ...(inqs ?? []).map((r: any) => r.phone)]
    .map((p: any) => (p ?? '').trim())
    .filter(Boolean);
  return [...new Set(all)].slice(0, 3);
}

/**
 * Has this number already been verified (by anyone, at any time)?
 *
 * Deliberately global rather than per-device: the whole point of storing
 * verifications is that a returning visitor — new browser, new phone, signed
 * out — isn't charged another OTP. The RPC only returns a boolean, so this
 * can't be used to enumerate numbers.
 */
export async function isPhoneVerified(phone: string): Promise<boolean> {
  const normalized = normalizePhone(phone)
  if (normalized.length !== 10) return false
  try {
    const { data, error } = await supabase.rpc('is_phone_verified', { p_phone: normalized })
    if (error) throw error
    return data === true
  } catch {
    // Fail closed: if we can't tell, ask for the OTP. Wrongly skipping
    // verification is worse than wrongly asking for it.
    return false;
  }
}
