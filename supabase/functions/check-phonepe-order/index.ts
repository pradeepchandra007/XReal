const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
}

const isProd = Deno.env.get('PHONEPE_ENV') === 'production'

function authUrl(clientId: string, clientVersion: string, clientSecret: string) {
  if (isProd) {
    return `https://api.phonepe.com/apis/identity-manager/v1/oauth/token?client_id=${clientId}&client_version=${clientVersion}&client_secret=${clientSecret}&grant_type=client_credentials`
  }
  return `https://api-preprod.phonepe.com/apis/identity-manager/v1/oauth/token?client_id=${clientId}&client_version=${clientVersion}&client_secret=${clientSecret}&grant_type=client_credentials`
}

const PHONEPE_STATUS_BASE = isProd
  ? 'https://api.phonepe.com/apis/pg/checkout/v2/order'
  : 'https://api-preprod.phonepe.com/apis/pgsandbox/checkout/v2/order'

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

    const { merchantOrderId, plan } = await req.json()
    if (!merchantOrderId) return resp({ error: 'merchantOrderId required' }, 400)

    // Get PhonePe token
    const ppToken = await getPhonePeToken(PHONEPE_CLIENT_ID, PHONEPE_CLIENT_SECRET, PHONEPE_CLIENT_VERSION)

    // Check order status
    const merchantId = Deno.env.get('PHONEPE_MERCHANT_ID') ?? ''
    const statusRes = await fetch(`${PHONEPE_STATUS_BASE}/${merchantOrderId}/status`, {
      headers: {
        'Authorization': `O-Bearer ${ppToken}`,
        'Content-Type': 'application/json',
        'X-MERCHANT-ID': merchantId,
      },
    })
    if (!statusRes.ok) {
      return resp({ error: `PhonePe status check failed: ${await statusRes.text()}` }, 500)
    }
    const statusData = await statusRes.json()
    const state: string = statusData.state // 'COMPLETED' | 'PENDING' | 'FAILED'

    if (state !== 'COMPLETED') {
      return resp({ verified: false, state })
    }

    // Record payment in DB (reuse existing payments table columns)
    await fetch(`${SUPABASE_URL}/rest/v1/payments`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_SERVICE_KEY,
        'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal,resolution=ignore-duplicates',
      },
      body: JSON.stringify({
        user_id:            userId,
        razorpay_order_id:  merchantOrderId,
        razorpay_payment_id: statusData.paymentDetails?.[0]?.transactionId ?? merchantOrderId,
        razorpay_signature: 'phonepe',
        amount:             statusData.amount ?? 0,
        status:             'paid',
      }),
    })

    // If plan has multiple credits, add (credits - 1) to profile
    if (plan) {
      const planRes = await fetch(
        `${SUPABASE_URL}/rest/v1/plans?id=eq.${plan}&select=listing_credits`,
        { headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}` } }
      )
      const planRows = await planRes.json()
      const planCredits: number = planRows?.[0]?.listing_credits ?? 1

      if (planCredits > 1) {
        const profileRes = await fetch(
          `${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}&select=listing_credits`,
          { headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}` } }
        )
        const profiles = await profileRes.json()
        const current: number = profiles?.[0]?.listing_credits ?? 0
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
