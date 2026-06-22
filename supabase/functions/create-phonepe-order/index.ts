const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
}

const isProd = Deno.env.get('PHONEPE_ENV') === 'production'

// UAT uses pg-sandbox path; production uses identity-manager path
function authUrl(clientId: string, clientVersion: string, clientSecret: string) {
  if (isProd) {
    return `https://api.phonepe.com/apis/identity-manager/v1/oauth/token?client_id=${clientId}&client_version=${clientVersion}&client_secret=${clientSecret}&grant_type=client_credentials`
  }
  return `https://api-preprod.phonepe.com/apis/identity-manager/v1/oauth/token?client_id=${clientId}&client_version=${clientVersion}&client_secret=${clientSecret}&grant_type=client_credentials`
}

const PHONEPE_PAY_URL = isProd
  ? 'https://api.phonepe.com/apis/pg/checkout/v2/pay'
  : 'https://api-preprod.phonepe.com/apis/pgsandbox/checkout/v2/pay'

async function getPhonePeToken(clientId: string, clientSecret: string, clientVersion: string): Promise<string> {
  const res = await fetch(authUrl(clientId, clientVersion, clientSecret), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'accept': 'application/json' },
  })
  if (!res.ok) throw new Error(`PhonePe auth error: ${await res.text()}`)
  const data = await res.json()
  return data.access_token
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  try {
    const PHONEPE_CLIENT_ID      = Deno.env.get('PHONEPE_CLIENT_ID')!
    const PHONEPE_CLIENT_SECRET  = Deno.env.get('PHONEPE_CLIENT_SECRET')!
    const PHONEPE_CLIENT_VERSION = Deno.env.get('PHONEPE_CLIENT_VERSION')!
    const SUPABASE_URL           = Deno.env.get('SUPABASE_URL')!
    const SUPABASE_SERVICE_KEY   = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return resp({ error: 'Unauthorized' }, 401)

    // Verify user JWT
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': authHeader },
    })
    const userData = await userRes.json()
    if (!userRes.ok || !userData.id) return resp({ error: 'Invalid token' }, 401)
    const userId = userData.id

    const body = req.headers.get('content-length') !== '0'
      ? await req.json().catch(() => ({}))
      : {}
    const plan: string | undefined         = body.plan
    const redirectBase: string             = body.redirectBase ?? 'https://xreal.vercel.app'
    const source: string | undefined       = body.source // 'app' | undefined

    // 1. First listing is always free
    const countRes = await fetch(
      `${SUPABASE_URL}/rest/v1/properties?user_id=eq.${userId}&select=id`,
      { headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}` } }
    )
    const rows = await countRes.json()
    const listingCount = Array.isArray(rows) ? rows.length : 0
    if (listingCount === 0) return resp({ free: true })

    // 2. Check listing credits
    const profileRes = await fetch(
      `${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}&select=listing_credits`,
      { headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}` } }
    )
    const profiles = await profileRes.json()
    const credits: number = profiles?.[0]?.listing_credits ?? 0

    if (credits > 0) {
      await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
        method: 'PATCH',
        headers: {
          'apikey': SUPABASE_SERVICE_KEY,
          'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal',
        },
        body: JSON.stringify({ listing_credits: credits - 1 }),
      })
      return resp({ free: true, credits_remaining: credits - 1 })
    }

    // 3. No credits — ask frontend to show plan picker
    if (!plan) return resp({ needs_payment: true })

    // 4. Look up plan from DB
    const planRes = await fetch(
      `${SUPABASE_URL}/rest/v1/plans?id=eq.${plan}&active=eq.true&select=*`,
      { headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}` } }
    )
    const planRows = await planRes.json()
    const planData = planRows?.[0]
    if (!planData) return resp({ error: 'Invalid or inactive plan' }, 400)
    const amount = planData.price_paise

    // 5. Get PhonePe auth token
    const ppToken = await getPhonePeToken(PHONEPE_CLIENT_ID, PHONEPE_CLIENT_SECRET, PHONEPE_CLIENT_VERSION)

    // 6. Create PhonePe payment order
    const merchantOrderId = `xreal_${userId.slice(0, 8)}_${Date.now()}`
    const callbackUrl = source === 'app'
      ? `${redirectBase}/payment-callback?source=app`
      : `${redirectBase}/payment-callback`

    const payRes = await fetch(PHONEPE_PAY_URL, {
      method: 'POST',
      headers: {
        'Authorization': `O-Bearer ${ppToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        merchantOrderId,
        amount,
        expireAfter: 1200,
        paymentFlow: {
          type: 'PG_CHECKOUT',
          merchantUrls: { redirectUrl: callbackUrl },
        },
      }),
    })

    if (!payRes.ok) {
      const err = await payRes.text()
      return resp({ error: `PhonePe error: ${err}` }, 500)
    }

    const payData = await payRes.json()

    return resp({
      free: false,
      merchantOrderId,
      redirectUrl: payData.redirectUrl,
      amount,
      plan,
    })
  } catch (e: any) {
    return resp({ error: e.message }, 500)
  }
})

function resp(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors },
  })
}
