import { supabase } from './supabase';
import type { Property, Agent, Inquiry, SearchFilters } from '@/types';

// Supabase returns snake_case — map to camelCase for our TypeScript types
function mapProperty(row: any): Property {
  return {
    ...row,
    priceUnit: row.price_unit ?? row.priceUnit,
    listingType: row.listing_type ?? row.listingType,
    parkingSpaces: row.parking_spaces ?? row.parkingSpaces,
    yearBuilt: row.year_built ?? row.yearBuilt,
    contactPhone: row.contact_phone ?? row.contactPhone,
    userId: row.user_id ?? row.userId,
    createdAt: row.created_at ?? row.createdAt,
    updatedAt: row.updated_at ?? row.updatedAt,
  };
}

// ─── Properties ────────────────────────────────────────────────────────────────

const APP_PAGE_SIZE = 15

export async function fetchProperties(
  filters: SearchFilters = {},
  page = 0
): Promise<{ items: Property[]; total: number }> {
  const from = page * APP_PAGE_SIZE
  const to   = from + APP_PAGE_SIZE - 1

  let query = supabase
    .from('properties')
    .select('*', { count: 'exact' })
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .range(from, to);

  if (filters.query) {
    query = query.or(
      `title.ilike.%${filters.query}%,address.ilike.%${filters.query}%,city.ilike.%${filters.query}%`
    );
  }
  if (filters.listingType) query = query.eq('listing_type', filters.listingType);
  if (filters.type?.length) query = query.in('type', filters.type);
  if (filters.minPrice != null) query = query.gte('price', filters.minPrice);
  if (filters.maxPrice != null) query = query.lte('price', filters.maxPrice);
  if (filters.minSize != null) query = query.gte('size', filters.minSize);
  if (filters.maxSize != null) query = query.lte('size', filters.maxSize);
  if (filters.city) query = query.ilike('city', `%${filters.city}%`);
  if (filters.state) query = query.eq('state', filters.state);

  const { data, count, error } = await query;
  if (error) throw error;
  return { items: (data ?? []).map(mapProperty), total: count ?? 0 };
}

export async function fetchPropertyById(id: string): Promise<Property> {
  const { data, error } = await supabase
    .from('properties')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  return mapProperty(data);
}

export async function fetchFeaturedProperties(): Promise<Property[]> {
  const { data, error } = await supabase
    .from('properties')
    .select('*')
    .eq('status', 'active')
    .eq('featured', true)
    .limit(6);
  if (error) throw error;
  return (data ?? []).map(mapProperty);
}

// ─── Search Suggestions ────────────────────────────────────────────────────────

export async function fetchSuggestions(query: string): Promise<string[]> {
  if (!query || query.length < 2) return [];

  const { data, error } = await supabase
    .from('properties')
    .select('title, city, address')
    .eq('status', 'active')
    .or(`title.ilike.%${query}%,city.ilike.%${query}%,address.ilike.%${query}%`)
    .limit(8);

  if (error || !data) return [];

  const seen = new Set<string>();
  const suggestions: string[] = [];

  for (const row of data) {
    for (const val of [row.city, row.title, row.address]) {
      if (val && val.toLowerCase().includes(query.toLowerCase()) && !seen.has(val)) {
        seen.add(val);
        suggestions.push(val);
      }
    }
  }

  return suggestions.slice(0, 6);
}

// ─── Saved Properties ──────────────────────────────────────────────────────────

export async function toggleSavedProperty(userId: string, propertyId: string, saved: boolean) {
  if (saved) {
    const { error } = await supabase
      .from('saved_properties')
      .insert({ user_id: userId, property_id: propertyId });
    if (error) { console.error('save INSERT error:', JSON.stringify(error)); throw error; }
  } else {
    const { error } = await supabase
      .from('saved_properties')
      .delete()
      .eq('user_id', userId)
      .eq('property_id', propertyId);
    if (error) { console.error('save DELETE error:', JSON.stringify(error)); throw error; }
  }
}

export async function fetchSavedProperties(userId: string): Promise<Property[]> {
  const { data, error } = await supabase
    .from('saved_properties')
    .select('property:properties(*)')
    .eq('user_id', userId);
  if (error) throw error;
  return (data?.map((row: any) => mapProperty(row.property)) ?? []);
}

// ─── Inquiries ─────────────────────────────────────────────────────────────────

export async function submitInquiry(
  inquiry: { propertyId: string; userId: string | null; message: string; phone?: string; type?: string }
): Promise<void> {
  const { error } = await supabase.from('inquiries').insert({
    property_id: inquiry.propertyId,
    user_id: inquiry.userId ?? null,
    message: inquiry.message,
    phone: inquiry.phone ?? null,
    type: inquiry.type ?? 'message',
  });
  if (error) throw error;
}

export async function fetchMyInquiries(userId: string): Promise<Inquiry[]> {
  const { data, error } = await supabase
    .from('inquiries')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Inquiry[];
}
