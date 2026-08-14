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
- If the search returns nothing, say so plainly and suggest loosening one specific filter (a wider budget, a nearby area, resale as well as brand new).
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
          items: { type: 'string', enum: ['apartment', 'house', 'villa', 'land', 'commercial'] },
          description: 'Property types to include.',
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

/** What the model sees: enough to talk about, without the image URLs. */
function forModel(rows: Array<Record<string, unknown>>) {
  return rows.map(r => ({
    id: r.id, title: r.title, type: r.type, listing_type: r.listing_type,
    price: r.price, price_unit: r.price_unit, size: r.size, bhk: r.bhk,
    condition: r.property_condition, city: r.city, address: r.address,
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
        return json({ text, properties: cards, inquiry_created: inquiryCreated })
      }

      convo.push({ role: 'assistant', content: reply.content })

      const results = []
      for (const use of toolUses) {
        if (use.name === 'search_properties') {
          const input = (use.input ?? {}) as Record<string, unknown>
          const { rows, error } = await searchProperties(input)
          if (error) console.error('search error', error)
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
      inquiry_created: inquiryCreated,
    })
  } catch (e) {
    console.error(e)
    return json({ error: 'Something went wrong.' }, 500)
  }
})
