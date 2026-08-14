/**
 * The external tier of place lookup.
 *
 * Most searches never reach here — `resolvePlace`/`suggestPlaces` check our own
 * listings and the local `places` gazetteer first. This is the fallback for
 * areas we don't cover yet.
 *
 * Photon by default: it's OSM-backed, free, and its results are ODbL so we can
 * keep what we store in `places`. It is a community demo server with no SLA
 * that reserves the right to throttle heavy users — acceptable here only
 * because this tier is reached rarely and failure degrades to a local match.
 * Switch to Stadia via the env flag if that stops being true.
 */

const STADIA_KEY = (import.meta.env.VITE_STADIA_API_KEY as string | undefined) ?? ''

/**
 * Geocoding is switched independently of tiles.
 *
 * Tiles are requested by every visitor on every map view, so those belong on a
 * paid service. Lookups are different: our own tables answer most of them, the
 * fallback path degrades to a fuzzy local match, and Photon's OSM results are
 * ODbL — which means we may keep the coordinates we store in `places`. Stadia
 * only permits persistent storage on its Standard tier and above.
 *
 * Set VITE_GEOCODER=stadia to route lookups through Stadia as well.
 */
const GEOCODER = (import.meta.env.VITE_GEOCODER as string | undefined) ?? 'photon'
const USE_STADIA_GEOCODING = GEOCODER === 'stadia' && !!STADIA_KEY

/** Which provider answers external lookups — surfaced in the admin's usage page. */
export const EXTERNAL_SOURCE: 'stadia' | 'photon' = USE_STADIA_GEOCODING ? 'stadia' : 'photon'

export interface RemotePlace {
  name: string
  coords: { lat: number; lng: number }
}

/**
 * Free-text place search, biased towards `centre`.
 *
 * Both providers return GeoJSON with `[lon, lat]` coordinates, so the callers
 * see one shape either way. Errors bubble up — callers already treat a failed
 * external lookup as "no results" rather than an error state.
 */
export async function externalSearch(
  term: string,
  centre: { lat: number; lng: number },
  limit = 15,
): Promise<RemotePlace[]> {
  const url = USE_STADIA_GEOCODING
    // v2 autocomplete costs 1 credit per request (v1 costs 20) and is built for
    // type-ahead. boundary.country keeps same-named places abroad out.
    ? `https://api.stadiamaps.com/geocoding/v2/autocomplete?api_key=${STADIA_KEY}` +
      `&text=${encodeURIComponent(term)}&size=${limit}&lang=en&boundary.country=IND` +
      `&focus.point.lat=${centre.lat}&focus.point.lon=${centre.lng}`
    : `https://photon.komoot.io/api/?limit=${limit}&lang=en` +
      `&lat=${centre.lat}&lon=${centre.lng}&q=${encodeURIComponent(term)}`

  const res = await fetch(url)
  if (!res.ok) return []
  const json = await res.json()
  const features = Array.isArray(json?.features) ? json.features : []

  return features
    .map((f: any) => {
      const [lon, lat] = f.geometry?.coordinates ?? []
      const p = f.properties ?? {}
      // Stadia (Pelias) puts the locality in `name`; Photon may only have
      // `district`/`city` for a node with no name of its own.
      const name = String(p.name || p.locality || p.district || p.city || p.county || '').trim()
      return { name, coords: { lat: Number(lat), lng: Number(lon) } }
    })
    .filter((x: RemotePlace) =>
      x.name && Number.isFinite(x.coords.lat) && Number.isFinite(x.coords.lng)
    )
}
