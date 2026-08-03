import { create } from 'zustand';
import { fetchProperties, fetchFeaturedProperties, fetchSavedProperties, toggleSavedProperty } from '@/lib/api';
import type { Property, SearchFilters } from '@/types';

interface PropertyState {
  properties: Property[];
  total: number;
  page: number;
  hasMore: boolean;
  loadingMore: boolean;
  featured: Property[];
  featuredPersonalized: boolean;
  saved: Property[];
  savedIds: Set<string>;
  filters: SearchFilters;
  loading: boolean;
  error: string | null;

  loadProperties: (filters?: SearchFilters) => Promise<void>;
  loadMore: () => Promise<void>;
  loadFeatured: (userId?: string) => Promise<void>;
  loadSaved: (userId: string) => Promise<void>;
  toggleSaved: (userId: string, propertyId: string) => Promise<void>;
  setFilters: (filters: SearchFilters) => void;
  clearFilters: () => void;
}

export const usePropertyStore = create<PropertyState>((set, get) => ({
  properties: [],
  total: 0,
  page: 0,
  hasMore: true,
  loadingMore: false,
  featured: [],
  featuredPersonalized: false,
  saved: [],
  savedIds: new Set(),
  filters: {},
  loading: false,
  error: null,

  loadProperties: async (filters) => {
    const activeFilters = filters ?? get().filters;
    set({ loading: true, error: null, page: 0, properties: [], hasMore: true });
    try {
      const { items, total } = await fetchProperties(activeFilters, 0);
      set({ properties: items, total, filters: activeFilters, page: 0, hasMore: items.length < total });
    } catch (e: any) {
      set({ error: e.message });
    } finally {
      set({ loading: false });
    }
  },

  loadMore: async () => {
    const { loading, loadingMore, hasMore, filters, page, properties } = get();
    if (loading || loadingMore || !hasMore) return;
    const nextPage = page + 1;
    set({ loadingMore: true });
    try {
      const { items, total } = await fetchProperties(filters, nextPage);
      const merged = [...properties, ...items];
      set({ properties: merged, total, page: nextPage, hasMore: merged.length < total });
    } catch (e: any) {
      set({ error: e.message });
    } finally {
      set({ loadingMore: false });
    }
  },

  loadFeatured: async (userId) => {
    try {
      const { items, personalized } = await fetchFeaturedProperties(userId);
      set({ featured: items, featuredPersonalized: personalized });
    } catch {}
  },

  loadSaved: async (userId) => {
    try {
      const data = await fetchSavedProperties(userId);
      set({ saved: data, savedIds: new Set(data.map((p) => p.id)) });
    } catch {}
  },

  toggleSaved: async (userId, propertyId) => {
    const ids = new Set(get().savedIds);
    const isSaved = ids.has(propertyId);

    // Optimistic update — update both the ID set AND the saved list immediately
    if (isSaved) {
      ids.delete(propertyId);
      set({ savedIds: ids, saved: get().saved.filter(p => p.id !== propertyId) });
    } else {
      ids.add(propertyId);
      set({ savedIds: ids });
    }

    try {
      await toggleSavedProperty(userId, propertyId, !isSaved);
      await get().loadSaved(userId); // sync with DB after write
    } catch {
      // Revert on failure
      if (isSaved) ids.add(propertyId);
      else ids.delete(propertyId);
      set({ savedIds: new Set(ids) });
      await get().loadSaved(userId);
    }
  },

  setFilters: (filters) => set({ filters }),
  clearFilters: () => set({ filters: {} }),
}));
