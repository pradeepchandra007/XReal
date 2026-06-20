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
    agentId: row.agent_id ?? row.agentId,
    createdAt: row.created_at ?? row.createdAt,
    updatedAt: row.updated_at ?? row.updatedAt,
    agent: row.agent ? {
      ...row.agent,
      userId: row.agent.user_id ?? row.agent.userId,
      licenseNumber: row.agent.license_number ?? row.agent.licenseNumber,
      createdAt: row.agent.created_at ?? row.agent.createdAt,
    } : undefined,
  };
}

// ─── Properties ────────────────────────────────────────────────────────────────

export async function fetchProperties(filters: SearchFilters = {}): Promise<Property[]> {
  let query = supabase
    .from('properties')
    .select(`*, agent:agents(*)`)
    .eq('status', 'active')
    .order('created_at', { ascending: false });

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

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map(mapProperty);
}

export async function fetchPropertyById(id: string): Promise<Property> {
  const { data, error } = await supabase
    .from('properties')
    .select(`*, agent:agents(*)`)
    .eq('id', id)
    .single();
  if (error) throw error;
  return mapProperty(data);
}

export async function fetchFeaturedProperties(): Promise<Property[]> {
  const { data, error } = await supabase
    .from('properties')
    .select(`*, agent:agents(*)`)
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

// ─── Agents ────────────────────────────────────────────────────────────────────

export async function fetchAgentById(id: string): Promise<Agent> {
  const { data, error } = await supabase
    .from('agents')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as Agent;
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
    .select(`property:properties(*, agent:agents(*))`)
    .eq('user_id', userId);
  if (error) throw error;
  return (data?.map((row: any) => row.property) ?? []) as Property[];
}

// ─── Inquiries ─────────────────────────────────────────────────────────────────

export async function submitInquiry(
  inquiry: Omit<Inquiry, 'id' | 'status' | 'createdAt'> & { userId: string | null }
): Promise<void> {
  // Ensure profile row exists before inserting (FK references profiles)
  if (inquiry.userId) {
    await supabase.from('profiles').upsert(
      { id: inquiry.userId },
      { onConflict: 'id', ignoreDuplicates: true }
    );
  }

  const payload = {
    property_id: inquiry.propertyId,
    user_id: inquiry.userId ?? null,
    agent_id: inquiry.agentId,
    message: inquiry.message,
    phone: inquiry.phone,
    type: inquiry.type ?? 'message',
  };
  console.log('submitInquiry payload:', JSON.stringify(payload));
  const { data, error } = await supabase.from('inquiries').insert(payload).select();
  console.log('submitInquiry result — data:', JSON.stringify(data), 'error:', JSON.stringify(error));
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
