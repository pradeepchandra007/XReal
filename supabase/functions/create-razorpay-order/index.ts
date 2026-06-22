const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  try {
    const RAZORPAY_KEY_ID      = Deno.env.get('RAZORPAY_KEY_ID')!
    const RAZORPAY_KEY_SECRET  = Deno.env.get('RAZORPAY_KEY_SECRET')!
    const SUPABASE_URL         = Deno.env.get('SUPABASE_URL')!
    const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return resp({ error: 'Unauthorized' }, 401)

    // Verify user
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': authHeader },
    })
    const userData = await userRes.json()
    if (!userRes.ok || !userData.id) return resp({ error: 'Invalid token' }, 401)
    const userId = userData.id

    const body = req.headers.get('content-length') !== '0'
      ? await req.json().catch(() => ({}))
      : {}
    const plan: 'single' | 'pro' | undefined = body.plan

    // 1. First listing is always free
    const countRes = await fetch(
      `${SUPABASE_URL}/rest/v1/properties?user_id=eq.${userId}&select=id`,
      {
        headers: {
          'apikey': SUPABASE_SERVICE_KEY,
          'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
        },
      }
    )
    const rows = await countRes.json()
    const listingCount = Array.isArray(rows) ? rows.length : 0
    if (listingCount === 0) return resp({ free: true })

    // 2. Check listing credits
    const profileRes = await fetch(
      `${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}&select=listing_credits`,
      {
        headers: {
          'apikey': SUPABASE_SERVICE_KEY,
          'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
        },
      }
    )
    const profiles = await profileRes.json()
    const credits: number = profiles?.[0]?.listing_credits ?? 0

    if (credits > 0) {
      // Deduct 1 credit
      await fetch(
        `${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`,
        {
          method: 'PATCH',
          headers: {
            'apikey': SUPABASE_SERVICE_KEY,
            'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=minimal',
          },
          body: JSON.stringify({ listing_credits: credits - 1 }),
        }
      )
      return resp({ free: true, credits_remaining: credits - 1 })
    }

    // 3. No credits — if no plan chosen yet, ask frontend to show plan picker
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

    // 5. Create Razorpay order
    const credentials = btoa(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`)
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${credentials}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount,
        currency: 'INR',
        receipt: `lst_${userId.slice(0, 8)}_${Date.now().toString().slice(-8)}`,
        notes: { user_id: userId, plan },
      }),
    })

    if (!rzpRes.ok) {
      const err = await rzpRes.text()
      return resp({ error: `Razorpay error: ${err}` }, 500)
    }

    const order = await rzpRes.json()

    await fetch(`${SUPABASE_URL}/rest/v1/payments`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_SERVICE_KEY,
        'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal',
      },
      body: JSON.stringify({
        user_id: userId,
        razorpay_order_id: order.id,
        amount,
        status: 'pending',
      }),
    })

    return resp({
      free: false,
      order_id: order.id,
      amount,
      currency: 'INR',
      key_id: RAZORPAY_KEY_ID,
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
