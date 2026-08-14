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
- You may explain how the site works: saving listings, brand new vs resale, contacting the assigned agent.
- You do NOT know about schools, traffic, commute times, builders, or neighbourhood quality. If asked, say you can't speak to that and offer to connect them with an agent instead.
- Never discuss loans, legal questions, or investment advice. Point those to a professional.
- If someone wants to visit a property or speak to someone, tell them to open the listing and use Send an Inquiry — an agent will call them back.`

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
      },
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

    const { messages } = await req.json()
    if (!Array.isArray(messages) || !messages.length) return json({ error: 'messages required' }, 400)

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
        return json({ text, properties: cards })
      }

      convo.push({ role: 'assistant', content: reply.content })

      const results = []
      for (const use of toolUses) {
        if (use.name !== 'search_properties') {
          results.push({ type: 'tool_result', tool_use_id: use.id, content: 'Unknown tool', is_error: true })
          continue
        }
        const { rows, error } = await searchProperties(use.input ?? {})
        if (error) console.error('search error', error)
        // Dedupe by id — two searches in one turn often overlap
        const seen = new Set(cards.map(c => c.id))
        cards = [...cards, ...rows.filter(r => !seen.has(r.id))]
        results.push({
          type: 'tool_result',
          tool_use_id: use.id,
          content: JSON.stringify({ count: rows.length, results: forModel(rows) }),
        })
      }
      convo.push({ role: 'user', content: results })
    }

    return json({ text: "I couldn't narrow that down — could you tell me the area and your budget?", properties: cards })
  } catch (e) {
    console.error(e)
    return json({ error: 'Something went wrong.' }, 500)
  }
})
