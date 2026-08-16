/**
 * Sonthillu AI assistant.
 *
 * Runs the model server-side so the API key never reaches a browser or an app
 * bundle. The model doesn't get the catalogue dumped into its prompt — it calls
 * a `search_properties` tool, so answers are grounded in live rows and the
 * result set stays accurate as listings change.
 *
 * Deploy:
 *   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
 *   supabase functions deploy ai-assistant --no-verify-jwt
 *
 * --no-verify-jwt because signed-out visitors should be able to use it too;
 * the function itself only ever reads active listings.
 */

/**
 * Overridable without a code change:
 *   supabase secrets set AI_MODEL=claude-sonnet-5
 *
 * Haiku handles this workload well — the task is picking filters and writing
 * two sentences, not reasoning. Move up if you see it mis-parsing budgets or
 * ignoring part of a request. Roughly per message: Haiku ~$0.005,
 * Sonnet ~$0.011, Opus ~$0.026.
 */
const MODEL = Deno.env.get('AI_MODEL') ?? 'claude-haiku-4-5-20251001'
const MAX_TOOL_ROUNDS = 4          // guard against a tool-call loop running away
const MAX_CARDS = 6                // hard ceiling on cards rendered per reply
const RATE_LIMIT = 20              // messages per IP...
const RATE_WINDOW_MINUTES = 60     // ...per this window

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  // x-client-info and x-supabase-api-version are sent by supabase-js on every
  // invoke. Omitting them fails the browser preflight even though the function
  // itself is fine — curl never preflights, so it hides the problem.
  'Access-Control-Allow-Headers':
    'authorization, content-type, apikey, x-client-info, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
}

const SYSTEM = `You are the Sonthillu property assistant. Sonthillu is a real estate platform for Hyderabad, India.

Your job is to help people find a property from our listings.

Rules:
- ALWAYS use the search_properties tool before talking about what is available. Never invent listings, prices, or availability.
- If the search returns nothing, say so plainly in one short sentence. Do NOT list the alternatives — tappable suggestions are shown under your message automatically, so spelling them out duplicates them.
- If a result has nearby_fallback set, there was nothing in the area they asked for and these are the closest listings instead. Say so, name the areas the results are actually in, and give the distance — "nothing in Kompally itself, but there's a villa in Kukatpally about 8 km away". The distances come from real coordinates; use them rather than guessing which areas are close to each other.
- NEVER claim two areas are near each other from your own knowledge. You do not know Hyderabad's geography. Only state proximity when a distance_km value tells you so.
- Prices are in Indian rupees. Write them the Indian way: ₹75L, ₹1.2Cr. 1L = 100,000 and 1Cr = 10,000,000.
- Keep replies short — two or three sentences. The listings themselves are shown as cards below your message, so do not list them out in text or repeat their details.
- Set show_cards=false when you are searching only to answer a question rather than to show properties — for example "which areas do you have properties in", "how many listings are there", "do you cover Kompally". Answer those in words; a wall of cards is noise.
- When someone does want to see properties, prefer a focused search over a broad one. Six results is plenty.
- The tool result tells you how many matched and how many are actually shown as cards. If fewer are shown than matched, say so — "here are 6 of our 10 listings" — and offer to narrow it down. Never imply they can see more than they can.
- You may explain how the site works: saving listings, brand new vs resale, contacting the assigned agent.
- You do NOT know about schools, traffic, commute times, builders, or neighbourhood quality. If asked, say you can't speak to that and offer to connect them with an agent instead.
- Never discuss loans, legal questions, or investment advice. Point those to a professional.

Passing someone to an agent:
- When someone wants a site visit, a callback, more details, or asks about price negotiation on a SPECIFIC property, offer to have an agent call them and ask for their 10-digit mobile number.
- Only call create_inquiry once you have BOTH a specific property from a search result AND a mobile number they have actually given you. Never invent or guess a number.
- Ask for the number once. If they'd rather not share it, tell them they can open the listing and use Send an Inquiry instead, and drop it — do not ask again.
- After create_inquiry succeeds, confirm briefly that an agent will call them back, and stop.`

const TOOLS = [
  {
    name: 'search_properties',
    description:
      'Search active Sonthillu listings. Returns matching properties. Call this before describing anything that is available. Omit any filter the user did not mention rather than guessing a value.',
    input_schema: {
      type: 'object',
      properties: {
        area: {
          type: 'string',
          description:
            'Locality, area or city name, e.g. "Kokapet", "Kompally", "Hyderabad". Matched against title, address and city.',
        },
        types: {
          type: 'array',
          items: { type: 'string', enum: ['apartment', 'house', 'villa', 'land', 'orr_plot', 'commercial'] },
          description:
            'Property types to include. "orr_plot" is a plot along the Outer Ring Road corridor — a separate category from generic land, so include both when the user just says "plot" or "land".',
        },
        listing_type: { type: 'string', enum: ['sale', 'lease'] },
        condition: {
          type: 'string',
          enum: ['new', 'resale'],
          description: '"new" means brand new / never occupied.',
        },
        min_price: { type: 'number', description: 'In rupees. 1 crore = 10000000.' },
        max_price: { type: 'number', description: 'In rupees. 1 crore = 10000000.' },
        bhk: { type: 'string', description: 'Bedroom count as written on listings, e.g. "3".' },
        min_size: { type: 'number', description: 'Minimum built-up size in square feet.' },
        limit: { type: 'number', description: 'Max results, default 6.' },
        show_cards: {
          type: 'boolean',
          description:
            'Whether these results should be shown to the user as property cards. True when they asked to see properties. FALSE when you are only gathering facts to answer a question — "which areas do you cover", "how many listings do you have", "do you have anything in X" — where showing a wall of cards would be noise.',
        },
      },
    },
  },
  {
    name: 'create_inquiry',
    description:
      'Record that this person wants an agent to contact them about a specific property. Only call this when they have asked for a callback, visit, or more details AND have given you their mobile number. The agent assigned to the listing handles it.',
    input_schema: {
      type: 'object',
      properties: {
        property_id: {
          type: 'string',
          description: 'The id of a property returned by search_properties. Never make one up.',
        },
        phone: {
          type: 'string',
          description: "The person's 10-digit Indian mobile number, exactly as they gave it.",
        },
        message: {
          type: 'string',
          description: 'One line on what they asked for, e.g. "Wants a site visit this weekend."',
        },
      },
      required: ['property_id', 'phone'],
    },
  },
]

/** Columns the client needs to render a PropertyCard — nothing sensitive. */
const CARD_COLUMNS =
  'id,title,type,listing_type,status,price,price_unit,size,city,state,address,images,property_condition,bhk'

/** PostgREST needs commas and parens in a filter value escaped with quotes. */
const esc = (s: string) => s.replace(/[(),"']/g, ' ').trim()

async function searchProperties(input: Record<string, unknown>) {
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
  const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

  const params = new URLSearchParams()
  params.set('select', CARD_COLUMNS)
  params.set('status', 'eq.active')
  params.set('order', 'created_at.desc')

  const limit = Math.min(Number(input.limit) || 6, 12)
  params.set('limit', String(limit))

  const area = typeof input.area === 'string' ? esc(input.area) : ''
  if (area) {
    params.set('or', `(title.ilike.*${area}*,address.ilike.*${area}*,city.ilike.*${area}*,state.ilike.*${area}*)`)
  }

  const types = Array.isArray(input.types) ? input.types.filter(t => typeof t === 'string') : []
  if (types.length) params.set('type', `in.(${types.join(',')})`)

  if (input.listing_type) params.set('listing_type', `eq.${input.listing_type}`)
  if (input.condition) params.set('property_condition', `eq.${input.condition}`)
  if (input.bhk) params.set('bhk', `eq.${esc(String(input.bhk))}`)

  // Range filters go through PostgREST's repeated-key form
  const ranges: string[] = []
  if (typeof input.min_price === 'number') ranges.push(`price.gte.${input.min_price}`)
  if (typeof input.max_price === 'number') ranges.push(`price.lte.${input.max_price}`)
  if (typeof input.min_size === 'number') ranges.push(`size.gte.${input.min_size}`)
  for (const r of ranges) {
    const [col, op, val] = r.split('.')
    params.append(col, `${op}.${val}`)
  }

  const res = await fetch(`${SUPABASE_URL}/rest/v1/properties?${params}`, {
    headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}`, apikey: SERVICE_ROLE_KEY },
  })
  if (!res.ok) return { rows: [], error: await res.text() }
  return { rows: (await res.json()) as Array<Record<string, unknown>> }
}

/**
 * Record a lead against a listing.
 *
 * The agent association is implicit: the admin panel joins inquiries to
 * `properties.user_id`, so an inquiry on a property is already the assigned
 * agent's to handle — nothing extra to set here.
 *
 * Everything the model supplies is re-validated. It can hallucinate a property
 * id or mangle a phone number, and neither should reach the agent's queue.
 */
async function createInquiry(
  input: Record<string, unknown>,
  userId: string | null,
): Promise<{ ok: boolean; detail: string }> {
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
  const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const headers = {
    Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    apikey: SERVICE_ROLE_KEY,
    'Content-Type': 'application/json',
  }

  const propertyId = String(input.property_id ?? '').trim()
  const phone = String(input.phone ?? '').replace(/\D/g, '').slice(-10)

  if (!/^[0-9a-f-]{36}$/i.test(propertyId)) {
    return { ok: false, detail: 'Invalid property id — search for the property again first.' }
  }
  if (!/^[6-9]\d{9}$/.test(phone)) {
    return { ok: false, detail: 'That is not a valid 10-digit Indian mobile number. Ask them to repeat it.' }
  }

  // The property must exist and be active — guards against a hallucinated id
  // and against leads on listings that are already sold.
  const check = await fetch(
    `${SUPABASE_URL}/rest/v1/properties?id=eq.${propertyId}&status=eq.active&select=id,title`,
    { headers },
  )
  const rows = check.ok ? await check.json() : []
  if (!rows?.length) {
    return { ok: false, detail: 'That property is no longer available. Do not create the inquiry.' }
  }

  const note = String(input.message ?? '').slice(0, 500).trim()
  const res = await fetch(`${SUPABASE_URL}/rest/v1/inquiries`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      property_id: propertyId,
      user_id: userId,
      phone,
      // Marked so agents can tell at a glance where the lead came from
      message: `[AI Search] ${note || 'Asked to be contacted about this property.'}`,
      type: 'message',
    }),
  })

  if (!res.ok) {
    console.error('inquiry insert failed', res.status, await res.text())
    return { ok: false, detail: 'Could not save the request. Suggest they use Send an Inquiry on the listing.' }
  }
  return { ok: true, detail: `Inquiry recorded for "${rows[0].title}". An agent will call ${phone}.` }
}

/**
 * Caller's IP. Supabase sits behind a proxy, so the socket address is useless —
 * the first entry in x-forwarded-for is the client. It's spoofable in principle,
 * but this is a cost guard against casual scripting, not an auth boundary.
 */
function clientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for') ?? ''
  return fwd.split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'unknown'
}

/** Count this request; false means the caller is over the limit. */
async function underRateLimit(ip: string): Promise<{ ok: boolean; used: number }> {
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
  const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ai_rate_limit_hit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
        apikey: SERVICE_ROLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_ip: ip,
        p_limit: RATE_LIMIT,
        p_window_minutes: RATE_WINDOW_MINUTES,
      }),
    })
    if (!res.ok) {
      // Fail open: a limiter outage shouldn't take the assistant down with it.
      console.error('rate limit rpc failed', res.status, await res.text())
      return { ok: true, used: 0 }
    }
    const rows = await res.json()
    const row = Array.isArray(rows) ? rows[0] : rows
    return { ok: !!row?.allowed, used: Number(row?.used) || 0 }
  } catch (e) {
    console.error('rate limit error', e)
    return { ok: true, used: 0 }
  }
}

// ─── Geo ──────────────────────────────────────────────────────────────────────

const REGION_CENTRE = { lat: 17.3850, lng: 78.4867 }   // Hyderabad
const REGION_RADIUS_KM = 80
const NEARBY_RADIUS_KM = 12                            // used when an area has no listings

interface Coords { lat: number; lng: number }

function distanceKm(a: Coords, b: Coords): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

function boundingBox(centre: Coords, radiusKm: number) {
  const latDelta = radiusKm / 111.32
  const cos = Math.cos((centre.lat * Math.PI) / 180)
  const lngDelta = radiusKm / (111.32 * Math.max(Math.abs(cos), 0.01))
  return {
    minLat: centre.lat - latDelta, maxLat: centre.lat + latDelta,
    minLng: centre.lng - lngDelta, maxLng: centre.lng + lngDelta,
  }
}

/**
 * Area name → coordinates, mirroring the layering the clients use: our own
 * listings first, then the local `places` gazetteer. The external geocoder is
 * deliberately not called here — this only runs when a search already found
 * nothing, and it isn't worth a paid lookup (or a Photon call) to decorate a
 * miss.
 */
async function resolveArea(area: string): Promise<Coords | null> {
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
  const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const headers = { Authorization: `Bearer ${SERVICE_ROLE_KEY}`, apikey: SERVICE_ROLE_KEY }
  const key = esc(area).toLowerCase()
  if (!key) return null

  // 1. Do we already list somewhere with this name? Average those points.
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/properties?status=eq.active&select=latitude,longitude` +
      `&or=(address.ilike.*${key}*,city.ilike.*${key}*,title.ilike.*${key}*)&limit=20`,
      { headers },
    )
    if (res.ok) {
      const pts = ((await res.json()) as any[])
        .map(r => ({ lat: Number(r.latitude), lng: Number(r.longitude) }))
        .filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng))
      if (pts.length) {
        return {
          lat: pts.reduce((s, p) => s + p.lat, 0) / pts.length,
          lng: pts.reduce((s, p) => s + p.lng, 0) / pts.length,
        }
      }
    }
  } catch (e) { console.error('resolveArea properties', e) }

  // 2. The gazetteer — trigram matched, so transliteration variants still hit
  try {
    const box = boundingBox(REGION_CENTRE, REGION_RADIUS_KM)
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/search_places`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_query: key,
        p_min_lat: box.minLat, p_max_lat: box.maxLat,
        p_min_lng: box.minLng, p_max_lng: box.maxLng,
        p_limit: 5,
      }),
    })
    if (res.ok) {
      const rows = (await res.json()) as any[]
      const hit = rows?.find(r => Number.isFinite(Number(r.latitude)))
      if (hit) return { lat: Number(hit.latitude), lng: Number(hit.longitude) }
    }
  } catch (e) { console.error('resolveArea places', e) }

  return null
}

/**
 * Active listings within `radiusKm` of a point. The bounding box is an indexed
 * pre-filter; the exact circle is applied after, since a box can't be circular.
 */
async function searchNearby(
  centre: Coords,
  radiusKm: number,
  input: Record<string, unknown>,
): Promise<Array<Record<string, unknown>>> {
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
  const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const box = boundingBox(centre, radiusKm)

  const params = new URLSearchParams()
  params.set('select', `${CARD_COLUMNS},latitude,longitude`)
  params.set('status', 'eq.active')
  params.append('latitude', `gte.${box.minLat}`)
  params.append('latitude', `lte.${box.maxLat}`)
  params.append('longitude', `gte.${box.minLng}`)
  params.append('longitude', `lte.${box.maxLng}`)
  params.set('limit', '60')

  // Carry the other filters over — "nearby" shouldn't be a way around them
  const types = Array.isArray(input.types) ? input.types.filter(t => typeof t === 'string') : []
  if (types.length) params.set('type', `in.(${types.join(',')})`)
  if (input.listing_type) params.set('listing_type', `eq.${input.listing_type}`)
  if (input.condition) params.set('property_condition', `eq.${input.condition}`)
  if (typeof input.max_price === 'number') params.append('price', `lte.${input.max_price}`)
  if (typeof input.min_price === 'number') params.append('price', `gte.${input.min_price}`)

  const res = await fetch(`${SUPABASE_URL}/rest/v1/properties?${params}`, {
    headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}`, apikey: SERVICE_ROLE_KEY },
  })
  if (!res.ok) return []

  return ((await res.json()) as any[])
    .map(p => ({
      ...p,
      _distance_km: Number(
        distanceKm(centre, { lat: Number(p.latitude), lng: Number(p.longitude) }).toFixed(1),
      ),
    }))
    .filter(p => Number.isFinite(p._distance_km) && p._distance_km <= radiusKm)
    .sort((a, b) => a._distance_km - b._distance_km)
    .slice(0, MAX_CARDS)
}

/** ₹ in Indian notation — 12500000 → "₹1.25Cr". */
function formatINR(n: number): string {
  if (n >= 10000000) return `₹${(n / 10000000).toFixed(2).replace(/\.?0+$/, '')}Cr`
  if (n >= 100000) return `₹${(n / 100000).toFixed(2).replace(/\.?0+$/, '')}L`
  return `₹${n.toLocaleString('en-IN')}`
}

/**
 * Follow-up prompts offered when a search comes back empty.
 *
 * Derived from the filters that were actually applied rather than asked of the
 * model: we know precisely which constraint could be relaxed, it costs no
 * tokens, and the wording can't drift. Each string is sent verbatim as the next
 * user message when tapped, so they're phrased as requests.
 */
function buildSuggestions(input: Record<string, unknown>): string[] {
  const out: string[] = []
  const area = typeof input.area === 'string' ? input.area.trim() : ''
  const where = area || 'Hyderabad'

  if (area) out.push(`What's available near ${area}?`)

  if (typeof input.max_price === 'number') {
    // 50% more is a meaningful jump without being absurd
    out.push(`Same search up to ${formatINR(Math.round(input.max_price * 1.5))}`)
  }

  const types = Array.isArray(input.types) ? input.types : []
  if (types.length) out.push(`Show all property types in ${where}`)

  if (input.condition) {
    out.push(`Include ${input.condition === 'new' ? 'resale' : 'brand new'} properties too`)
  }

  if (input.bhk) out.push(`Any size in ${where}`)

  if (!out.length) out.push('Show me everything you have')

  return out.slice(0, 3)
}

/** What the model sees: enough to talk about, without the image URLs. */
function forModel(rows: Array<Record<string, unknown>>) {
  return rows.map(r => ({
    id: r.id, title: r.title, type: r.type, listing_type: r.listing_type,
    price: r.price, price_unit: r.price_unit, size: r.size, bhk: r.bhk,
    condition: r.property_condition, city: r.city, address: r.address,
    distance_km: r._distance_km,
  }))
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  try {
    const API_KEY = Deno.env.get('ANTHROPIC_API_KEY')
    if (!API_KEY) return json({ error: 'Assistant is not configured yet.' }, 503)

    const { messages, user_id } = await req.json()
    if (!Array.isArray(messages) || !messages.length) return json({ error: 'messages required' }, 400)

    // Attribution only, and no more trusted than a direct client insert would
    // be — the inquiries table already accepts anonymous rows.
    const userId = typeof user_id === 'string' && /^[0-9a-f-]{36}$/i.test(user_id) ? user_id : null

    // Checked after parsing but before any paid call — a malformed request
    // shouldn't consume someone's quota, and a valid one shouldn't reach
    // Anthropic if they're over it.
    const ip = clientIp(req)
    const { ok, used } = await underRateLimit(ip)
    if (!ok) {
      console.warn(`rate limited ${ip} (${used} in window)`)
      return json({
        error: "You've hit the limit for now — please try again in a little while.",
        rate_limited: true,
      }, 429)
    }

    // Only the recent turns are sent: keeps latency and token cost flat no
    // matter how long someone chats.
    const convo: Array<Record<string, unknown>> = messages.slice(-12)

    // Cards accumulate across tool calls so the client can render whatever the
    // model actually looked at during this turn.
    let cards: Array<Record<string, unknown>> = []
    // Surfaced to the client so it can refresh the user's inquiries list
    let inquiryCreated = false
    // How many cards actually reached the user this turn — the model needs
    // this to describe the result honestly when the ceiling truncates.
    let shownThisTurn = 0
    // Tappable ways out of a dead end, set when a search returns nothing
    let suggestions: string[] = []

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': API_KEY,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 700,
          system: SYSTEM,
          tools: TOOLS,
          messages: convo,
        }),
      })

      if (!res.ok) {
        console.error('anthropic error', res.status, await res.text())
        return json({ error: 'The assistant is unavailable right now.' }, 502)
      }

      const reply = await res.json()
      const toolUses = (reply.content ?? []).filter((c: any) => c.type === 'tool_use')

      if (!toolUses.length) {
        const text = (reply.content ?? [])
          .filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n').trim()
        return json({ text, properties: cards, suggestions, inquiry_created: inquiryCreated })
      }

      convo.push({ role: 'assistant', content: reply.content })

      const results = []
      for (const use of toolUses) {
        if (use.name === 'search_properties') {
          const input = (use.input ?? {}) as Record<string, unknown>
          let { rows, error } = await searchProperties(input)
          if (error) console.error('search error', error)

          // Nothing in the named area — fall back to real proximity rather than
          // letting the model guess which areas are close. It has no idea
          // whether Kukatpally is near Kompally; coordinates do.
          let nearbyOf: string | null = null
          const area = typeof input.area === 'string' ? input.area.trim() : ''
          if (!rows.length && area) {
            const centre = await resolveArea(area)
            if (centre) {
              const near = await searchNearby(centre, NEARBY_RADIUS_KM, input)
              if (near.length) { rows = near; nearbyOf = area }
            }
          }

          // Only offer an escape route when the user was actually looking for
          // properties — not when the model was checking a fact.
          if (!rows.length && input.show_cards !== false) {
            suggestions = buildSuggestions(input)
          } else if (rows.length) {
            suggestions = []
          }
          // The model still sees every row — it needs them to answer. Cards are
          // suppressed when it says this search was for facts, not browsing,
          // so "which areas do you cover" doesn't render the whole catalogue.
          if (input.show_cards !== false) {
            // Dedupe by id — two searches in one turn often overlap
            const seen = new Set(cards.map(c => c.id))
            const before = cards.length
            cards = [...cards, ...rows.filter(r => !seen.has(r.id))].slice(0, MAX_CARDS)
            shownThisTurn += cards.length - before
          }
          results.push({
            type: 'tool_result',
            tool_use_id: use.id,
            content: JSON.stringify({
              matched: rows.length,
              // Cards are capped, so "matched" and "showing" can differ — the
              // model must not claim the user is seeing all of them.
              showing_as_cards: input.show_cards === false ? 0 : shownThisTurn,
              card_limit: MAX_CARDS,
              // Set when nothing was in the requested area and these are the
              // closest real listings instead, measured from actual coordinates.
              nearby_fallback: nearbyOf
                ? { requested_area: nearbyOf, radius_km: NEARBY_RADIUS_KM }
                : undefined,
              results: forModel(rows),
            }),
          })
        } else if (use.name === 'create_inquiry') {
          const { ok, detail } = await createInquiry(use.input ?? {}, userId)
          // Failures come back as tool errors rather than exceptions so the
          // model can recover in conversation — re-ask for the number, or
          // point them at the listing form.
          results.push({ type: 'tool_result', tool_use_id: use.id, content: detail, is_error: !ok })
          if (ok) inquiryCreated = true
        } else {
          results.push({ type: 'tool_result', tool_use_id: use.id, content: 'Unknown tool', is_error: true })
        }
      }
      convo.push({ role: 'user', content: results })
    }

    return json({
      text: "I couldn't narrow that down — could you tell me the area and your budget?",
      properties: cards,
      suggestions,
      inquiry_created: inquiryCreated,
    })
  } catch (e) {
    console.error(e)
    return json({ error: 'Something went wrong.' }, 500)
  }
})
