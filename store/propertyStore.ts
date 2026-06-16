import { create } from 'zustand';
import { fetchProperties, fetchFeaturedProperties, fetchSavedProperties, toggleSavedProperty } from '@/lib/api';
import type { Property, SearchFilters } from '@/types';

interface PropertyState {
  properties: Property[];
  featured: Property[];
  saved: Property[];
  savedIds: Set<string>;
  filters: SearchFilters;
  loading: boolean;
  error: string | null;

  loadProperties: (filters?: SearchFilters) => Promise<void>;
  loadFeatured: () => Promise<void>;
  loadSaved: (userId: string) => Promise<void>;
  toggleSaved: (userId: string, propertyId: string) => Promise<void>;
  setFilters: (filters: SearchFilters) => void;
  clearFilters: () => void;
}

export const usePropertyStore = create<PropertyState>((set, get) => ({
  properties: [],
  featured: [],
  saved: [],
  savedIds: new Set(),
  filters: {},
  loading: false,
  error: null,

  loadProperties: async (filters) => {
    const activeFilters = filters ?? get().filters;
    set({ loading: true, error: null });
    try {
      const data = await fetchProperties(activeFilters);
      set({ properties: data, filters: activeFilters });
    } catch (e: any) {
      set({ error: e.message });
    } finally {
      set({ loading: false });
    }
  },

  loadFeatured: async () => {
    try {
      const data = await fetchFeaturedProperties();
      set({ featured: data });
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
    // Optimistic update
    if (isSaved) ids.delete(propertyId);
    else ids.add(propertyId);
    set({ savedIds: ids });
    try {
      await toggleSavedProperty(userId, propertyId, !isSaved);
    } catch {
      // Revert
      if (isSaved) ids.add(propertyId);
      else ids.delete(propertyId);
      set({ savedIds: new Set(ids) });
    }
  },

  setFilters: (filters) => set({ filters }),
  clearFilters: () => set({ filters: {} }),
}));
