const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  try {
    const MSG91_AUTH_KEY   = Deno.env.get('MSG91_AUTH_KEY')!
    const MSG91_TEMPLATE_ID = Deno.env.get('MSG91_TEMPLATE_ID')!
    const SUPABASE_URL     = Deno.env.get('SUPABASE_URL')!
    const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    // Verify caller is authenticated
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return resp({ error: 'Unauthorized' }, 401)
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': authHeader },
    })
    if (!userRes.ok) return resp({ error: 'Unauthorized' }, 401)

    const { phone } = await req.json()
    if (!phone) return resp({ error: 'Phone number is required' }, 400)

    // Normalize: strip non-digits, prepend 91 if needed
    const digits = phone.replace(/\D/g, '')
    const mobile = digits.startsWith('91') && digits.length === 12 ? digits : `91${digits.slice(-10)}`
    if (mobile.length !== 12) return resp({ error: 'Invalid phone number' }, 400)

    const res = await fetch('https://control.msg91.com/api/v5/otp', {
      method: 'POST',
      headers: {
        'authkey': MSG91_AUTH_KEY,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        template_id: MSG91_TEMPLATE_ID,
        mobile,
        otp_length: 6,
        otp_expiry: 5,
      }),
    })

    const data = await res.json()
    if (data.type === 'error') return resp({ error: data.message ?? 'Failed to send OTP' }, 400)

    return resp({ sent: true, mobile })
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
