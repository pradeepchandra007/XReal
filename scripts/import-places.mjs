#!/usr/bin/env node
/**
 * Populates public.places from OpenStreetMap so search autocomplete runs
 * against our own database instead of an external geocoder.
 *
 * Uses the Overpass API rather than a raw .osm.pbf extract — Overpass returns
 * ready-to-use JSON, so there's no 150MB download and no PBF parser to install.
 *
 * Usage:
 *   SUPABASE_URL=https://xxxx.supabase.co \
 *   SUPABASE_SERVICE_ROLE_KEY=eyJ... \
 *   node scripts/import-places.mjs
 *
 * Re-running is safe: rows upsert on OSM node id.
 */

const SUPABASE_URL = process.env.SUPABASE_URL
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY

/**
 * Area to import, as a bounding box: south,west,north,east.
 *
 * Default is ~80km around Hyderabad, matching REGION_RADIUS_KM in
 * web/src/lib/geo.ts — importing places the search would filter out anyway is
 * wasted work. A bbox is also dramatically cheaper for Overpass than resolving
 * a whole state boundary, which routinely times out (504).
 *
 * Override for a different/wider area, e.g. all of Telangana:
 *   OSM_BBOX=15.8,77.2,19.9,81.4 node scripts/import-places.mjs
 */
const BBOX = process.env.OSM_BBOX ?? '16.66,76.83,18.10,80.15'

// OSM place types worth suggesting. Deliberately excludes 'isolated_dwelling',
// 'farm', 'island' etc. which aren't useful for property search.
const PLACE_KINDS = [
  'city', 'town', 'village', 'suburb', 'neighbourhood', 'quarter',
  'hamlet', 'locality', 'borough', 'city_block',
]

// Indian localities are frequently mapped as a residential landuse area rather
// than a place=* tag. Including named ones fills gaps like Kompally, at the
// cost of picking up some gated communities — which are useful to search anyway.
const EXTRA_SELECTORS = ['["landuse"="residential"]["name"]']

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.osm.jp/api/interpreter',
]

// Keep this a plain token: parentheses/spaces can trip mod_security rules.
// Also do NOT send an `Accept` header — Overpass serves `text/json`, and
// Apache's content negotiation answers a strict `application/json` with a 406.
const USER_AGENT = 'XReal-places-import/1.0'

const sleep = ms => new Promise(r => setTimeout(r, ms))

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.')
  process.exit(1)
}

function buildQuery(bbox) {
  // `nwr` = nodes, ways AND relations. Many Indian suburbs are mapped as an
  // area (way/relation) rather than a single point, so a node-only query
  // silently misses them. `out center` gives areas a centroid to store.
  //
  // Single line: some Overpass instances are fussy about leading whitespace.
  const clauses = [
    `nwr["place"~"^(${PLACE_KINDS.join('|')})$"]["name"](${bbox});`,
    ...EXTRA_SELECTORS.map(sel => `nwr${sel}(${bbox});`),
  ]
  return `[out:json][timeout:180];(${clauses.join('')});out center;`
}

async function fetchRegion(bbox) {
  const body = 'data=' + encodeURIComponent(buildQuery(bbox))

  for (let attempt = 1; attempt <= 3; attempt++) {
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        process.stdout.write(`Querying ${new URL(endpoint).host} (try ${attempt})… `)
        // GET on the first pass, POST on later ones — some instances/proxies
        // reject one or the other.
        const res = attempt === 1
          ? await fetch(`${endpoint}?${body}`, { headers: { 'User-Agent': USER_AGENT } })
          : await fetch(endpoint, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'User-Agent': USER_AGENT,
              },
              body,
            })

        if (!res.ok) {
          const detail = (await res.text()).replace(/\s+/g, ' ').slice(0, 300)
          console.log(`HTTP ${res.status}${detail ? ` — ${detail}` : ''}`)
          // 429/504 mean "busy, come back later" rather than "bad query"
          if (res.status === 429 || res.status === 504) await sleep(3000)
          continue
        }

        const json = await res.json()
        const elements = json.elements ?? []
        console.log(`${elements.length} nodes`)
        return elements
      } catch (err) {
        console.log(`failed (${err.message})`)
      }
    }
    if (attempt < 3) {
      console.log(`All mirrors busy — waiting ${attempt * 10}s before retrying…`)
      await sleep(attempt * 10_000)
    }
  }
  throw new Error('All Overpass endpoints failed')
}

function toRows(elements) {
  const seen = new Set()
  const rows = []
  for (const el of elements) {
    const name = el.tags?.name?.trim()
    // Nodes carry lat/lon directly; ways and relations get a `center` from
    // `out center`.
    const lat = el.lat ?? el.center?.lat
    const lon = el.lon ?? el.center?.lon
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue

    // Collapse duplicates that share a name and sit within ~1km of each other
    const key = `${name.toLowerCase()}|${lat.toFixed(2)}|${lon.toFixed(2)}`
    if (seen.has(key)) continue
    seen.add(key)

    rows.push({
      // OSM ids are only unique *within* a type, so namespace by type to stop
      // a way and a node colliding on the same primary key.
      id: (el.type === 'way' ? 2e12 : el.type === 'relation' ? 4e12 : 0) + el.id,
      name,
      kind: el.tags.place ?? (el.tags.landuse === 'residential' ? 'residential' : null),
      district: el.tags['addr:district'] ?? null,
      state: el.tags['addr:state'] ?? null,
      latitude: lat,
      longitude: lon,
    })
  }
  return rows
}

async function upsert(rows) {
  const BATCH = 500
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH)
    const res = await fetch(`${SUPABASE_URL}/rest/v1/places?on_conflict=id`, {
      method: 'POST',
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(chunk),
    })
    if (!res.ok) {
      console.error(`\nUpsert failed (HTTP ${res.status}):`, await res.text())
      process.exit(1)
    }
    process.stdout.write(`\r  upserted ${Math.min(i + BATCH, rows.length)}/${rows.length}`)
  }
  console.log()
}

console.log(`Importing places within bbox ${BBOX} (south,west,north,east)`)
const all = toRows(await fetchRegion(BBOX))

console.log(`\n${all.length} unique places to import.`)
const byKind = all.reduce((acc, r) => ({ ...acc, [r.kind]: (acc[r.kind] ?? 0) + 1 }), {})
console.log('By type:', byKind)

await upsert(all)
console.log('Done. Search autocomplete will now use the local places table.')
