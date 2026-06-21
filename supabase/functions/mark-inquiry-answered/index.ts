Deno.serve(async (req) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, content-type',
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
    const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    // Verify caller is authenticated
    const authHeader = req.headers.get('Authorization') ?? ''
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: authHeader, apikey: SERVICE_ROLE_KEY },
    })
    if (!userRes.ok) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    const { id: userId } = await userRes.json()

    const { inquiry_id } = await req.json()
    if (!inquiry_id) throw new Error('inquiry_id required')

    // Fetch the inquiry to verify caller owns the property
    const inqRes = await fetch(
      `${SUPABASE_URL}/rest/v1/inquiries?id=eq.${inquiry_id}&select=id,property_id`,
      { headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}`, apikey: SERVICE_ROLE_KEY } }
    )
    const inqRows = await inqRes.json()
    if (!inqRows?.length) throw new Error('Inquiry not found')

    const propertyId = inqRows[0].property_id

    // Verify caller owns this property
    const propRes = await fetch(
      `${SUPABASE_URL}/rest/v1/properties?id=eq.${propertyId}&user_id=eq.${userId}&select=id`,
      { headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}`, apikey: SERVICE_ROLE_KEY } }
    )
    const propRows = await propRes.json()
    if (!propRows?.length) {
      return new Response(JSON.stringify({ error: 'Not your property' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Update status using service role
    const updateRes = await fetch(
      `${SUPABASE_URL}/rest/v1/inquiries?id=eq.${inquiry_id}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
          apikey: SERVICE_ROLE_KEY,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({ status: 'answered' }),
      }
    )
    if (!updateRes.ok) throw new Error(`Update failed: ${await updateRes.text()}`)

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
    })
  }
})
