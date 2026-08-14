import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

/**
 * React Native counterpart of web/src/lib/geo.ts. Same layering and thresholds
 * so the two platforms resolve a place identically — the only real difference
 * is AsyncStorage (async) in place of localStorage (sync) for the cache.
 */

export interface Coords { lat: number; lng: number }

const EARTH_RADIUS_KM = 6371;

/** Great-circle distance between two points, in km. */
export function distanceKm(a: Coords, b: Coords): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/**
 * Lat/lng bounds enclosing a radius. Used to pre-filter in SQL (indexed range
 * scan); the exact circular check happens after, since a box can't be circular.
 */
export function boundingBox(centre: Coords, radiusKm: number) {
  const latDelta = radiusKm / 111.32;
  const cos = Math.cos((centre.lat * Math.PI) / 180);
  const lngDelta = radiusKm / (111.32 * Math.max(Math.abs(cos), 0.01));
  return {
    minLat: centre.lat - latDelta,
    maxLat: centre.lat + latDelta,
    minLng: centre.lng - lngDelta,
    maxLng: centre.lng + lngDelta,
  };
}

/** Where the platform operates — used to keep geocoding local. */
export const REGION_CENTRE: Coords = { lat: 17.3850, lng: 78.4867 };   // Hyderabad
const REGION_RADIUS_KM = 80;

/** Names that describe a route rather than a locality. */
const ROADLIKE = /\b(road|rd|highway|nh\d*|street|st|marg|flyover|bypass|junction|circle|to)\b/i;

function titleCase(s: string) {
  return s.replace(/\w\S*/g, w => w[0].toUpperCase() + w.slice(1).toLowerCase());
}

export type LookupSource = 'properties' | 'places' | 'photon' | 'none';

/**
 * Record which layer answered a lookup, for the admin's Search Lookups page.
 * Fire-and-forget: never awaited, errors swallowed, so it can't slow or break
 * a search.
 */
function logLookup(source: LookupSource, term: string) {
  try {
    void supabase.from('geo_lookup_logs').insert({ source, term }).then(() => {}, () => {});
  } catch { /* logging must never affect search */ }
}

/** Does this row literally contain what the user typed, vs merely score close? */
const isExact = (name: string, key: string) => name.toLowerCase().includes(key);

/** Dedupe by name (case/spacing insensitive), preserving order, capped. */
function takeUnique(names: string[], cap = 3): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of names) {
    const k = n.toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(titleCase(n));
    if (out.length === cap) break;
  }
  return out;
}

/** Locality lookup against our own `places` table, best match first. */
async function queryPlacesTable(key: string, centre: Coords, limit = 40) {
  const box = boundingBox(centre, REGION_RADIUS_KM);
  // RPC rather than a plain select: it does trigram matching so transliteration
  // variants still hit (typing "Kompally" finds OSM's "Kompalli").
  const { data, error } = await supabase.rpc('search_places', {
    p_query: key,
    p_min_lat: box.minLat, p_max_lat: box.maxLat,
    p_min_lng: box.minLng, p_max_lng: box.maxLng,
    p_limit: limit,
  });

  if (error || !data?.length) return [];

  return (data as any[])
    .map(r => ({
      name: String(r.name).trim(),
      score: Number(r.score) || 0,
      coords: { lat: Number(r.latitude), lng: Number(r.longitude) },
    }))
    .map(x => ({ ...x, d: distanceKm(centre, x.coords) }))
    // Slightly generous circle: the SQL bbox is a square, and a locality just
    // past the boundary still beats a fuzzy match from mid-city.
    .filter(x => Number.isFinite(x.d) && x.d <= REGION_RADIUS_KM * 1.5 && !ROADLIKE.test(x.name))
    .sort((a, b) => (b.score - a.score) || (a.d - b.d));
}

// ─── Current location ─────────────────────────────────────────────────────────

let cachedLocation: Coords | null | undefined;

/**
 * The device's coordinates, or null if unavailable/denied. Uses expo-location,
 * imported lazily so this module stays usable if permissions are never granted.
 */
export async function getCurrentLocation(): Promise<Coords | null> {
  if (cachedLocation !== undefined) return cachedLocation;
  try {
    const Location = await import('expo-location');
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== 'granted') { cachedLocation = null; return null; }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
    cachedLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    cachedLocation = null;
  }
  return cachedLocation;
}

// ─── Place name → coordinates ─────────────────────────────────────────────────

const GEO_CACHE_KEY = 'sonthillu_geocode_cache';
const memoryCache = new Map<string, Coords | null>();
const placeCache = new Map<string, string[]>();

async function readCache(): Promise<Record<string, Coords | null>> {
  try {
    const raw = await AsyncStorage.getItem(GEO_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

async function writeCache(key: string, value: Coords | null) {
  try {
    const cache = await readCache();
    cache[key] = value;
    await AsyncStorage.setItem(GEO_CACHE_KEY, JSON.stringify(cache));
  } catch { /* storage unavailable — memory cache still applies this session */ }
}

/**
 * Place-name suggestions. Checks our own gazetteer first, but still consults
 * Photon unless there are enough *literal* local matches — otherwise fuzzy
 * near-spellings ("Kompalle" for "Kompally") would hide the place the user
 * actually meant.
 */
export async function suggestPlaces(term: string, near?: Coords | null): Promise<string[]> {
  const key = term.trim().toLowerCase();
  if (key.length < 3) return [];
  if (placeCache.has(key)) return placeCache.get(key)!;

  const centre = near ?? REGION_CENTRE;

  const localRows = await queryPlacesTable(key, centre);
  const localExact = localRows.filter(r => isExact(r.name, key)).map(r => r.name);
  const localFuzzy = localRows.filter(r => !isExact(r.name, key)).map(r => r.name);

  if (localExact.length >= 3) {
    const out = takeUnique(localExact);
    placeCache.set(key, out);
    return out;
  }

  try {
    // Photon, not Nominatim: Nominatim matches whole words only, so a partial
    // "kompall" returns nothing. Photon is built for type-ahead.
    const res = await fetch(
      `https://photon.komoot.io/api/?limit=15&lang=en&lat=${centre.lat}&lon=${centre.lng}` +
      `&q=${encodeURIComponent(term)}`
    );
    const json = await res.json();
    const features = Array.isArray(json?.features) ? json.features : [];

    const remote = features
      .map((f: any) => {
        const [lon, lat] = f.geometry?.coordinates ?? [];
        const p = f.properties ?? {};
        return {
          name: String(p.name || p.district || p.city || '').trim(),
          d: distanceKm(centre, { lat: Number(lat), lng: Number(lon) }),
        };
      })
      .filter((x: any) =>
        x.name &&
        Number.isFinite(x.d) &&
        x.d <= REGION_RADIUS_KM &&
        x.name.toLowerCase().includes(key) &&
        !ROADLIKE.test(x.name)
      )
      .sort((a: any, b: any) => a.d - b.d)
      .map((x: any) => x.name);

    const unique = takeUnique([...localExact, ...remote, ...localFuzzy]);
    // Only cache hits — caching a miss would make a transient failure stick.
    if (unique.length) placeCache.set(key, unique);
    return unique;
  } catch {
    return takeUnique([...localExact, ...localFuzzy]);
  }
}

/**
 * Resolve a typed place name ("Kompally") to coordinates, trying our own
 * listings, then our gazetteer, then Photon.
 */
export async function resolvePlace(term: string): Promise<Coords | null> {
  const key = term.trim().toLowerCase();
  if (!key) return null;

  if (memoryCache.has(key)) return memoryCache.get(key) ?? null;
  const cached = await readCache();
  if (key in cached) {
    memoryCache.set(key, cached[key]);
    return cached[key];
  }

  let coords: Coords | null = null;
  let source: LookupSource = 'none';

  // 1. Our own listings — average the coords of everything matching the term,
  //    landing near the centre of that area rather than on one building.
  const { data } = await supabase
    .from('properties')
    .select('latitude, longitude')
    .or(`city.ilike.%${key}%,address.ilike.%${key}%,state.ilike.%${key}%`)
    .eq('status', 'active')
    .not('latitude', 'is', null)
    .not('longitude', 'is', null)
    .limit(20);

  const points = (data ?? [])
    .map((r: any) => ({ lat: Number(r.latitude), lng: Number(r.longitude) }))
    .filter((p: Coords) => Number.isFinite(p.lat) && Number.isFinite(p.lng));

  if (points.length) {
    coords = {
      lat: points.reduce((s: number, p: Coords) => s + p.lat, 0) / points.length,
      lng: points.reduce((s: number, p: Coords) => s + p.lng, 0) / points.length,
    };
    source = 'properties';
  }

  let fuzzyLocal: Coords | null = null;

  if (!coords) {
    // 2. Our own gazetteer. Only trust a *literal* name match — a fuzzy hit
    //    would silently centre the search on a different, similarly-named
    //    village and show the wrong properties.
    const fromTable = await queryPlacesTable(key, REGION_CENTRE);
    const exact = fromTable.find(r => isExact(r.name, key));
    if (exact) { coords = exact.coords; source = 'places'; }
    else if (fromTable.length) fuzzyLocal = fromTable[0].coords;
  }

  if (!coords) {
    // 3. Photon, bounded to the region so a same-named village elsewhere in
    //    India can't win.
    try {
      const res = await fetch(
        `https://photon.komoot.io/api/?limit=10&lang=en&lat=${REGION_CENTRE.lat}&lon=${REGION_CENTRE.lng}` +
        `&q=${encodeURIComponent(term)}`
      );
      const json = await res.json();
      const features = Array.isArray(json?.features) ? json.features : [];
      const inRegion = features
        .map((f: any) => {
          const [lon, lat] = f.geometry?.coordinates ?? [];
          const p = f.properties ?? {};
          return {
            c: { lat: Number(lat), lng: Number(lon) },
            name: String(p.name || p.district || p.city || '').trim(),
          };
        })
        .filter((x: any) => Number.isFinite(x.c.lat) && Number.isFinite(x.c.lng))
        .map((x: any) => ({ ...x, d: distanceKm(REGION_CENTRE, x.c) }))
        .filter((x: any) => x.d <= REGION_RADIUS_KM && x.name.toLowerCase().includes(key) && !ROADLIKE.test(x.name))
        .sort((a: any, b: any) => a.d - b.d);
      if (inRegion.length) { coords = inRegion[0].c; source = 'photon'; }
    } catch { /* offline or unavailable — fall through */ }
  }

  // 4. Nothing literal anywhere — a near-spelling from our own table beats
  //    giving up entirely.
  if (!coords && fuzzyLocal) { coords = fuzzyLocal; source = 'places'; }

  // Only logged on a real lookup — cached hits return earlier.
  logLookup(source, key);

  memoryCache.set(key, coords);
  await writeCache(key, coords);
  return coords;
}
