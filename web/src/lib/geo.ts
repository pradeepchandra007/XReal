import { supabase } from './supabase'

export interface Coords { lat: number; lng: number }

const EARTH_RADIUS_KM = 6371

/** Great-circle distance between two points, in km. */
export function distanceKm(a: Coords, b: Coords): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h))
}

/**
 * Lat/lng bounds enclosing a radius. Used to pre-filter in SQL (indexed range
 * scan) before the exact circular distance check happens client-side — a plain
 * box query can't be circular, so it returns a few extra corner results that
 * distanceKm() then discards.
 */
export function boundingBox(centre: Coords, radiusKm: number) {
  const latDelta = radiusKm / 111.32
  // Longitude degrees shrink toward the poles; guard against cos → 0.
  const cos = Math.cos((centre.lat * Math.PI) / 180)
  const lngDelta = radiusKm / (111.32 * Math.max(Math.abs(cos), 0.01))
  return {
    minLat: centre.lat - latDelta,
    maxLat: centre.lat + latDelta,
    minLng: centre.lng - lngDelta,
    maxLng: centre.lng + lngDelta,
  }
}

// ─── Place name → coordinates ─────────────────────────────────────────────────

const CACHE_KEY = 'xreal_geocode_cache'
const memoryCache = new Map<string, Coords | null>()

function readCache(): Record<string, Coords | null> {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch { return {} }
}

function writeCache(key: string, value: Coords | null) {
  try {
    const cache = readCache()
    cache[key] = value
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch { /* storage unavailable — memory cache still applies this session */ }
}

// ─── Current location ─────────────────────────────────────────────────────────

let currentPositionPromise: Promise<Coords | null> | null = null

/**
 * The visitor's coordinates, or null if unavailable/denied. Cached for the
 * session so multiple components asking don't each trigger a prompt.
 */
export function getCurrentLocation(): Promise<Coords | null> {
  if (currentPositionPromise) return currentPositionPromise

  currentPositionPromise = new Promise<Coords | null>(resolve => {
    if (!navigator.geolocation) return resolve(null)
    navigator.geolocation.getCurrentPosition(
      pos => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),   // denied, unavailable, or timed out — degrade quietly
      { timeout: 8000, maximumAge: 5 * 60 * 1000 }
    )
  })
  return currentPositionPromise
}

const placeCache = new Map<string, string[]>()

/** Where the platform operates — used to keep geocoding local. */
export const REGION_CENTRE: Coords = { lat: 17.3850, lng: 78.4867 }   // Hyderabad
const REGION_RADIUS_KM = 80

/** Names that describe a route rather than a locality. */
const ROADLIKE = /\b(road|rd|highway|nh\d*|street|st|marg|flyover|bypass|junction|circle|to)\b/i

function titleCase(s: string) {
  return s.replace(/\w\S*/g, w => w[0].toUpperCase() + w.slice(1).toLowerCase())
}

/**
 * Locality lookup against our own `places` table, ordered by distance from the
 * given centre. Returns [] if the table is empty or has no match, so callers
 * can fall back to a remote geocoder.
 */
async function queryPlacesTable(key: string, centre: Coords, limit = 40) {
  const box = boundingBox(centre, REGION_RADIUS_KM)
  // RPC rather than a plain select: it does trigram matching so transliteration
  // variants still hit (typing "Kompally" finds OSM's "Kompalli").
  const { data, error } = await supabase.rpc('search_places', {
    p_query: key,
    p_min_lat: box.minLat, p_max_lat: box.maxLat,
    p_min_lng: box.minLng, p_max_lng: box.maxLng,
    p_limit: limit,
  })

  if (error || !data?.length) return []

  return (data as any[])
    .map(r => ({
      name: String(r.name).trim(),
      score: Number(r.score) || 0,
      coords: { lat: Number(r.latitude), lng: Number(r.longitude) },
    }))
    .map(x => ({ ...x, d: distanceKm(centre, x.coords) }))
    .filter(x => Number.isFinite(x.d) && x.d <= REGION_RADIUS_KM && !ROADLIKE.test(x.name))
    // Best match first, then closest — a fuzzy hit 2km away beats an exact one 60km away
    .sort((a, b) => (b.score - a.score) || (a.d - b.d))
}

async function suggestFromPlacesTable(key: string, centre: Coords): Promise<string[]> {
  const rows = await queryPlacesTable(key, centre)
  const seen = new Set<string>()
  const out: string[] = []
  for (const r of rows) {
    const k = r.name.toLowerCase().replace(/\s+/g, ' ')
    if (seen.has(k)) continue
    seen.add(k)
    out.push(titleCase(r.name))
    if (out.length === 3) break
  }
  return out
}

/**
 * Place-name suggestions for areas we have no listings in yet. Only called as a
 * fallback — with the nearby-search feature, suggesting "Kompally" is still
 * useful even with zero listings there, since picking it shows what's around it.
 *
 * Results are hard-bounded to the operating region: an unbounded India-wide
 * search returns same-named villages hundreds of km away ("Kom" → Manipur).
 */
export async function suggestPlaces(term: string, near?: Coords | null): Promise<string[]> {
  const key = term.trim().toLowerCase()
  if (key.length < 3) return []
  if (placeCache.has(key)) return placeCache.get(key)!

  const centre = near ?? REGION_CENTRE

  // 1. Our own gazetteer (see scripts/import-places.mjs). Instant, prefix-capable,
  //    no rate limits, and unaffected by an external service going down.
  const local = await suggestFromPlacesTable(key, centre)
  if (local.length) {
    placeCache.set(key, local)
    return local
  }

  try {
    // Photon, not Nominatim: Nominatim matches whole words only, so a partial
    // "kompall" returns nothing. Photon is built for type-ahead and takes a
    // lat/lon bias so local results rank first.
    const res = await fetch(
      `https://photon.komoot.io/api/?limit=15&lang=en&lat=${centre.lat}&lon=${centre.lng}` +
      `&q=${encodeURIComponent(term)}`
    )
    const json = await res.json()
    const features = Array.isArray(json?.features) ? json.features : []

    // Filtering by OSM class doesn't work: many Indian localities exist only as
    // a bus stop or similar node (Kompally is class "highway"/bus_stop), while
    // actual roads share the same class. Filter on the *name* instead.
    const scored = features
      .map((f: any) => {
        const [lon, lat] = f.geometry?.coordinates ?? []
        const p = f.properties ?? {}
        return {
          name: String(p.name || p.district || p.city || '').trim(),
          d: distanceKm(centre, { lat: Number(lat), lng: Number(lon) }),
        }
      })
      .filter((x: any) =>
        x.name &&
        Number.isFinite(x.d) &&
        x.d <= REGION_RADIUS_KM &&              // in our region
        x.name.toLowerCase().includes(key) &&   // actually matches what was typed
        !ROADLIKE.test(x.name)                  // "Bolarum to Kompally Road" is not a place
      )
      .sort((a: any, b: any) => a.d - b.d)

    // Collapse case/spacing variants ("kompally" vs "Kompally"), nearest wins
    const seen = new Set<string>()
    const unique: string[] = []
    for (const x of scored as Array<{ name: string; d: number }>) {
      const k = x.name.toLowerCase().replace(/\s+/g, ' ')
      if (seen.has(k)) continue
      seen.add(k)
      unique.push(titleCase(x.name))
      if (unique.length === 3) break
    }
    // Only cache hits — caching a miss would make a transient failure or
    // rate-limit stick for the rest of the session.
    if (unique.length) placeCache.set(key, unique)
    return unique
  } catch {
    return []
  }
}

/**
 * Resolve a typed place name ("Kompally") to coordinates.
 *
 * Tries our own listings first: if we already list somewhere matching the term,
 * its coordinates are the most relevant centre and cost nothing. Only falls
 * back to Photon for places we have no listings in yet — that API is free
 * but rate-limited to ~1 req/sec, so results are cached.
 */
export async function resolvePlace(term: string): Promise<Coords | null> {
  const key = term.trim().toLowerCase()
  if (!key) return null

  if (memoryCache.has(key)) return memoryCache.get(key) ?? null
  const cached = readCache()
  if (key in cached) {
    memoryCache.set(key, cached[key])
    return cached[key]
  }

  let coords: Coords | null = null

  // 1. Our own listings — average the coords of everything matching the term,
  //    which lands near the centre of that area rather than on one building.
  const { data } = await supabase
    .from('properties')
    .select('latitude, longitude')
    .or(`city.ilike.%${key}%,address.ilike.%${key}%,state.ilike.%${key}%`)
    .eq('status', 'active')
    .not('latitude', 'is', null)
    .not('longitude', 'is', null)
    .limit(20)

  const points = (data ?? [])
    .map((r: any) => ({ lat: Number(r.latitude), lng: Number(r.longitude) }))
    .filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng))

  if (points.length) {
    coords = {
      lat: points.reduce((s, p) => s + p.lat, 0) / points.length,
      lng: points.reduce((s, p) => s + p.lng, 0) / points.length,
    }
  } else {
    // 2. Our own gazetteer — covers places we don't list in yet, with no
    //    external call. Nearest match to the region centre wins.
    const fromTable = await queryPlacesTable(key, REGION_CENTRE)
    if (fromTable.length) coords = fromTable[0].coords
  }

  if (!coords) {
    // 3. Last resort: Photon (OSM-based, handles partial terms), biased to the
    //    region so a same-named village elsewhere in India can't win.
    try {
      const res = await fetch(
        `https://photon.komoot.io/api/?limit=10&lang=en&lat=${REGION_CENTRE.lat}&lon=${REGION_CENTRE.lng}` +
        `&q=${encodeURIComponent(term)}`
      )
      const json = await res.json()
      const features = Array.isArray(json?.features) ? json.features : []
      const inRegion = features
        .map((f: any) => {
          const [lon, lat] = f.geometry?.coordinates ?? []
          const p = f.properties ?? {}
          return {
            c: { lat: Number(lat), lng: Number(lon) },
            name: String(p.name || p.district || p.city || '').trim(),
          }
        })
        .filter((x: any) => Number.isFinite(x.c.lat) && Number.isFinite(x.c.lng))
        .map((x: any) => ({ ...x, d: distanceKm(REGION_CENTRE, x.c) }))
        // Same name-based filter as suggestPlaces: a road named after the
        // place would otherwise centre the search on the wrong spot.
        .filter((x: any) => x.d <= REGION_RADIUS_KM && x.name.toLowerCase().includes(key) && !ROADLIKE.test(x.name))
        .sort((a: any, b: any) => a.d - b.d)
      if (inRegion.length) coords = inRegion[0].c
    } catch { /* offline or unavailable — fall through to null */ }
  }

  memoryCache.set(key, coords)
  writeCache(key, coords)
  return coords
}
