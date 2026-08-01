const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
}

const isProd = Deno.env.get('PHONEPE_ENV') === 'production'

const AUTH_URL = isProd
  ? 'https://api.phonepe.com/apis/identity-manager/v1/oauth/token'
  : 'https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token'

const PAY_URL = isProd
  ? 'https://api.phonepe.com/apis/pg/checkout/v2/pay'
  : 'https://api-preprod.phonepe.com/apis/pg-sandbox/checkout/v2/pay'

async function getPhonePeToken(clientId: string, clientSecret: string, clientVersion: string): Promise<string> {
  const body = `client_id=${clientId}&client_secret=${clientSecret}&client_version=${clientVersion}&grant_type=client_credentials`
  const res = await fetch(AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'accept': 'application/json' },
    body,
  })
  const text = await res.text()
  if (!res.ok) throw new Error(JSON.stringify({ url: AUTH_URL, sentClientId: clientId, phonepeResponse: text }))
  return JSON.parse(text).access_token
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  try {
    const PHONEPE_CLIENT_ID      = Deno.env.get('PHONEPE_CLIENT_ID')!
    const PHONEPE_CLIENT_SECRET  = Deno.env.get('PHONEPE_CLIENT_SECRET')!
    const PHONEPE_CLIENT_VERSION = Deno.env.get('PHONEPE_CLIENT_VERSION') ?? '1'
    const SUPABASE_URL           = Deno.env.get('SUPABASE_URL')!
    const SUPABASE_SERVICE_KEY   = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return resp({ error: 'Unauthorized' }, 401)

    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': authHeader },
    })
    const userData = await userRes.json()
    if (!userRes.ok || !userData.id) return resp({ error: 'Invalid token' }, 401)
    const userId = userData.id

    const body = req.headers.get('content-length') !== '0'
      ? await req.json().catch(() => ({}))
      : {}
    const plan: string | undefined  = body.plan
    const redirectBase: string       = body.redirectBase ?? Deno.env.get('APP_BASE_URL') ?? 'https://xreal.vercel.app'
    const source: string | undefined = body.source

    // 1. First listing is always free
    const countRes = await fetch(
      `${SUPABASE_URL}/rest/v1/properties?user_id=eq.${userId}&select=id`,
      { headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}` } }
    )
    const rows = await countRes.json()
    if (Array.isArray(rows) && rows.length === 0) return resp({ free: true })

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

    // 4. Look up plan
    const planRes = await fetch(
      `${SUPABASE_URL}/rest/v1/plans?id=eq.${plan}&active=eq.true&select=*`,
      { headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}` } }
    )
    const planData = (await planRes.json())?.[0]
    if (!planData) return resp({ error: 'Invalid or inactive plan' }, 400)
    const amount: number = planData.price_paise

    // 5. Get PhonePe token
    const ppToken = await getPhonePeToken(PHONEPE_CLIENT_ID, PHONEPE_CLIENT_SECRET, PHONEPE_CLIENT_VERSION)

    // 6. Create order
    const merchantOrderId = `xreal_${userId.slice(0, 8)}_${Date.now()}`
    // App: redirect to static HTML on the web server (proper Content-Type, always renders).
    // Web: redirect to the React callback page.
    const redirectUrl = source === 'app'
      ? `${redirectBase}/payment-success.html`
      : `${redirectBase}/payment-callback`

    const payRes = await fetch(PAY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `O-Bearer ${ppToken}` },
      body: JSON.stringify({
        merchantOrderId,
        amount,
        expireAfter: 1200,
        paymentFlow: {
          type: 'PG_CHECKOUT',
          merchantUrls: { redirectUrl },
        },
      }),
    })

    const payText = await payRes.text()
    let payData: any
    try { payData = JSON.parse(payText) } catch { return resp({ error: `PhonePe error: ${payText}` }, 500) }

    if (!payRes.ok) {
      return resp({ error: payData.message ?? 'PhonePe error', code: payData.code }, 500)
    }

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
