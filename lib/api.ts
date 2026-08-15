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
    agentPhone: row.agent_phone ?? row.agentPhone,
    propertyCondition: row.property_condition ?? row.propertyCondition,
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
    // Boosted listings first, newest within the same priority
    .order('priority', { ascending: false })
    .order('created_at', { ascending: false })
    .range(from, to);

  // Terms are OR'd — searching "kompally" and "gandipet" means either, not both.
  const terms = filters.queries?.length
    ? filters.queries
    : filters.query ? [filters.query] : [];
  if (terms.length) {
    query = query.or(
      terms
        .map(t => `title.ilike.%${t}%,address.ilike.%${t}%,city.ilike.%${t}%,state.ilike.%${t}%`)
        .join(',')
    );
  }
  if (filters.listingType) query = query.eq('listing_type', filters.listingType);
  if (filters.condition) query = query.eq('property_condition', filters.condition);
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

// Most frequent non-empty value in a list — used to infer a preferred
// city/type from a user's saved + recently viewed properties.
function mostCommon(values: (string | undefined | null)[]): string | null {
  const counts = new Map<string, number>();
  for (const v of values) {
    if (!v) continue;
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [v, c] of counts) {
    if (c > bestCount) { best = v; bestCount = c; }
  }
  return best;
}

export async function fetchFeaturedProperties(userId?: string): Promise<{ items: Property[]; personalized: boolean }> {
  let cityFilter: string | null = null;
  let typeFilter: string | null = null;

  if (userId) {
    // Tier 1: infer from saved + recently viewed properties
    const [{ data: saved }, { data: viewed }] = await Promise.all([
      supabase.from('saved_properties').select('property:properties(city,type)').eq('user_id', userId),
      supabase.from('property_views').select('property:properties(city,type)').eq('user_id', userId)
        .order('viewed_at', { ascending: false }).limit(15),
    ]);
    const history = [...(saved ?? []), ...(viewed ?? [])]
      .map((r: any) => r.property).filter(Boolean);

    if (history.length > 0) {
      cityFilter = mostCommon(history.map((p: any) => p.city));
      typeFilter = mostCommon(history.map((p: any) => p.type));
    } else {
      // Tier 2: fall back to the user's saved home city
      const { data: profile } = await supabase.from('profiles').select('city').eq('id', userId).maybeSingle();
      if (profile?.city) cityFilter = profile.city;
    }
  }

  const fetchWith = async (
    opts: { city?: string | null; type?: string | null; featuredOnly?: boolean },
    exclude: string[],
    limit: number,
  ) => {
    if (limit <= 0) return [] as any[];
    let q = supabase.from('properties').select('*').eq('status', 'active');
    if (opts.featuredOnly) q = q.eq('featured', true);
    if (opts.type) q = q.eq('type', opts.type);
    if (opts.city) q = q.eq('city', opts.city);
    if (exclude.length) q = q.not('id', 'in', `(${exclude.join(',')})`);
    const { data } = await q
      .order('priority', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(limit);
    return data ?? [];
  };

  const results: any[] = [];
  const seen = new Set<string>();
  const add = (batch: any[]) => {
    for (const p of batch) {
      if (seen.has(p.id) || results.length >= 6) continue;
      seen.add(p.id);
      results.push(p);
    }
  };

  // A blend rather than a waterfall: a couple matched to this user's history,
  // a couple from the curated `featured` pool, a couple of the newest. Any
  // bucket that under-delivers is made up by the backfill below.
  const personalizedBatch = await fetchWith({ city: cityFilter, type: typeFilter }, [], 2);
  add(personalizedBatch);
  add(await fetchWith({ featuredOnly: true }, [...seen], 2));
  add(await fetchWith({}, [...seen], 2));

  // Backfill, narrowest to broadest, if any bucket came up short
  for (const opts of [
    { city: cityFilter, type: typeFilter },
    { city: cityFilter },
    { featuredOnly: true },
    {},
  ]) {
    if (results.length >= 6) break;
    add(await fetchWith(opts, [...seen], 6 - results.length));
  }

  const firstAttemptHits = personalizedBatch.length;

  return {
    items: results.map(mapProperty),
    // Only claim personalization when the narrowest query actually matched
    personalized: !!(cityFilter || typeFilter) && firstAttemptHits > 0,
  };
}

// ─── Search Suggestions ────────────────────────────────────────────────────────

export interface SuggestionItem {
  type: 'city' | 'property';
  label: string;
  sub?: string;
}

/**
 * Typed variant of fetchSuggestions — keeps cities and individual listings
 * apart so the dropdown can group them (locations are usually what someone
 * means when searching, so they lead).
 */
export async function fetchSuggestionItems(query: string): Promise<SuggestionItem[]> {
  if (!query || query.length < 2) return [];
  const q = query.toLowerCase();

  const { data, error } = await supabase
    .from('properties')
    .select('id, title, city, address, type')
    .eq('status', 'active')
    .or(`title.ilike.%${q}%,city.ilike.%${q}%,address.ilike.%${q}%`)
    .limit(10);

  if (error || !data) return [];

  const seen = new Set<string>();
  const cities: SuggestionItem[] = [];
  const properties: SuggestionItem[] = [];

  for (const row of data as any[]) {
    // City match
    if (row.city?.toLowerCase().includes(q) && !seen.has(row.city.toLowerCase())) {
      seen.add(row.city.toLowerCase());
      cities.push({ type: 'city', label: row.city });
    }
    // Area from the address — pick the comma-separated part that actually
    // matches, not blindly the first (which is usually the street).
    if (row.address?.toLowerCase().includes(q)) {
      const segments = String(row.address).split(',').map(s => s.trim()).filter(Boolean);
      const area = segments.find(s => s.toLowerCase().includes(q));
      if (area && !seen.has(area.toLowerCase())) {
        seen.add(area.toLowerCase());
        cities.push({ type: 'city', label: area, sub: row.city });
      }
    }
    if (row.title?.toLowerCase().includes(q) && !seen.has(row.title.toLowerCase())) {
      seen.add(row.title.toLowerCase());
      properties.push({ type: 'property', label: row.title, sub: row.city });
    }
  }

  return [...cities, ...properties];
}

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
