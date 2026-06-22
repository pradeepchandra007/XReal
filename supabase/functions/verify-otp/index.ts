const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  try {
    const MSG91_AUTH_KEY   = Deno.env.get('MSG91_AUTH_KEY')!
    const SUPABASE_URL     = Deno.env.get('SUPABASE_URL')!
    const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return resp({ error: 'Unauthorized' }, 401)
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { 'apikey': SUPABASE_SERVICE_KEY, 'Authorization': authHeader },
    })
    if (!userRes.ok) return resp({ error: 'Unauthorized' }, 401)

    const { phone, otp } = await req.json()
    if (!phone || !otp) return resp({ error: 'Phone and OTP are required' }, 400)

    const digits = phone.replace(/\D/g, '')
    const mobile = digits.startsWith('91') && digits.length === 12 ? digits : `91${digits.slice(-10)}`

    const res = await fetch(
      `https://control.msg91.com/api/v5/otp/verify?mobile=${mobile}&otp=${otp}`,
      {
        headers: {
          'authkey': MSG91_AUTH_KEY,
          'Accept': 'application/json',
        },
      }
    )

    const data = await res.json()
    if (data.type === 'success') return resp({ verified: true })
    return resp({ verified: false, error: data.message ?? 'Invalid OTP' })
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
