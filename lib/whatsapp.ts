import { Linking } from 'react-native';
import { supabase } from './supabase';
import { DEFAULT_AGENT_PHONE, normalizePhone } from './phone';
import type { Property } from '@/types';

/**
 * "Register interest" via WhatsApp.
 *
 * A wa.me link — no Business API, no template approval, no OTP. The message
 * arrives from the person's real number, which is the verification: you can't
 * fake a WhatsApp sender. That's why this replaced the inquiry form.
 */

function formatPrice(price: number, unit: string): string {
  const n = Number(price);
  const base = n >= 10000000 ? `₹${(n / 10000000).toFixed(2).replace(/\.?0+$/, '')}Cr`
             : n >= 100000   ? `₹${(n / 100000).toFixed(2).replace(/\.?0+$/, '')}L`
             : `₹${n.toLocaleString('en-IN')}`;
  if (unit === 'sqft') return `${base}/sqft`;
  if (unit === 'month') return `${base}/mo`;
  return base;
}

/** The number the chat opens with: the assigned agent, or the main desk. */
export function whatsappNumber(property: Property): string {
  const agent = normalizePhone(property.agentPhone ?? '');
  return agent.length === 10 ? `91${agent}` : `91${normalizePhone(DEFAULT_AGENT_PHONE)}`;
}

/**
 * Pre-filled message. Carries what the agent needs to answer without asking:
 * which listing, the asking price, and a link they can open.
 */
export function whatsappMessage(property: Property): string {
  const url = `https://sonthillu.com/property/${property.id}`;
  return [
    `Hi, I'm interested in this property on Sonthillu:`,
    ``,
    `*${property.title}*`,
    `${formatPrice(property.price, property.priceUnit)} · ${property.city}`,
    url,
  ].join('\n');
}

/**
 * Record the intent, then open WhatsApp.
 *
 * Logged as type 'whatsapp' rather than 'message': a tap means the chat was
 * opened, NOT that anything was sent. Mixing these with real inquiries would
 * quietly inflate the numbers agents work from.
 */
export async function openWhatsApp(property: Property, userId?: string | null) {
  const url = `https://wa.me/${whatsappNumber(property)}?text=${encodeURIComponent(whatsappMessage(property))}`;

  // Opened first — the lead matters more than the log line.
  Linking.openURL(url).catch(() => {});

  // supabase-js resolves rather than throws on a database error, so the bare
  // catch below never saw constraint violations — they vanished silently.
  const { error } = await supabase.from('inquiries').insert({
    property_id: property.id,
    user_id: userId ?? null,
    message: '[WhatsApp] Opened chat from the listing page.',
    type: 'whatsapp',
  });
  if (error) console.error('[whatsapp] inquiry log failed:', error.code, error.message);
}
