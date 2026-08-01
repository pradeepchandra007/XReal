const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
}

const isProd = Deno.env.get('PHONEPE_ENV') === 'production'

const AUTH_URL = isProd
  ? 'https://api.phonepe.com/apis/identity-manager/v1/oauth/token'
  : 'https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token'

const STATUS_BASE = isProd
  ? 'https://api.phonepe.com/apis/pg/checkout/v2/order'
  : 'https://api-preprod.phonepe.com/apis/pg-sandbox/checkout/v2/order'

async function getPhonePeToken(clientId: string, clientSecret: string, clientVersion: string): Promise<string> {
  const body = `client_id=${clientId}&client_secret=${clientSecret}&client_version=${clientVersion}&grant_type=client_credentials`
  const res = await fetch(AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'accept': 'application/json' },
    body,
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`PhonePe auth error: ${text}`)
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

    const { merchantOrderId, plan } = await req.json()
    if (!merchantOrderId) return resp({ error: 'merchantOrderId required' }, 400)

    const ppToken = await getPhonePeToken(PHONEPE_CLIENT_ID, PHONEPE_CLIENT_SECRET, PHONEPE_CLIENT_VERSION)

    const statusRes = await fetch(`${STATUS_BASE}/${merchantOrderId}/status`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `O-Bearer ${ppToken}`,
      },
    })

    const statusText = await statusRes.text()
    let statusData: any
    try { statusData = JSON.parse(statusText) } catch { return resp({ error: `PhonePe error: ${statusText}` }, 500) }

    // PhonePe v2 status response has a top-level `state` field (no `success` wrapper).
    // Error responses have a `code` field and no `state`.
    if (!statusData.state) {
      return resp({ verified: false, state: 'FAILED', message: statusData.message, code: statusData.code, raw: statusData })
    }

    const state: string = statusData.state

    if (state !== 'COMPLETED') {
      return resp({ verified: false, state, raw: statusData })
    }

    // Record payment
    await fetch(`${SUPABASE_URL}/rest/v1/payments`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_SERVICE_KEY,
        'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal,resolution=ignore-duplicates',
      },
      body: JSON.stringify({
        user_id:              userId,
        razorpay_order_id:    merchantOrderId,
        razorpay_payment_id:  statusData.data?.transactionId ?? merchantOrderId,
        razorpay_signature:   'phonepe',
        amount:               statusData.data?.amount ?? 0,
        status:               'paid',
      }),
    })

    // Credit extra listings
    if (plan) {
      const planRes = await fetch(
        `${SUPABASE_URL}/rest/v1/plans?id=eq.${plan}&select=listing_credits`,
        { headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}` } }
      )
      const planCredits: number = (await planRes.json())?.[0]?.listing_credits ?? 1
      if (planCredits > 1) {
        const profileRes = await fetch(
          `${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}&select=listing_credits`,
          { headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}` } }
        )
        const current: number = (await profileRes.json())?.[0]?.listing_credits ?? 0
        await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
          method: 'PATCH',
          headers: {
            'apikey': SUPABASE_SERVICE_KEY,
            'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=minimal',
          },
          body: JSON.stringify({ listing_credits: current + (planCredits - 1) }),
        })
      }
    }

    return resp({ verified: true, plan })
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
