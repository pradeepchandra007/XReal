/**
 * Exchange a Firebase phone-auth ID token for a recorded verification.
 *
 * The client does the OTP dance with Firebase and gets back an ID token. That
 * token is the *only* proof we accept — never a phone number the client claims
 * to have verified, which would make the whole thing decorative.
 *
 * Deploy:
 *   supabase secrets set FIREBASE_PROJECT_ID=your-project-id
 *   supabase functions deploy verify-firebase-phone --no-verify-jwt
 */

import { createRemoteJWKSet, jwtVerify } from 'https://deno.land/x/jose@v5.9.6/index.ts'

/**
 * Two counters, because they catch different abuse.
 *
 * Per-phone stops someone repeatedly texting one victim's number. Per-IP stops
 * a script cycling through many numbers from one machine. Neither alone is
 * enough.
 */
const OTP_PER_PHONE = 5          // sends per number...
const OTP_PHONE_WINDOW = 60 * 24 // ...per day
const OTP_PER_IP = 10            // sends per IP...
const OTP_IP_WINDOW = 60         // ...per hour

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, content-type, apikey, x-client-info, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
}

/**
 * Google's public keys for Firebase ID tokens. createRemoteJWKSet caches and
 * refreshes on rotation, so this isn't fetched per request.
 */
const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
)

/**
 * Caller's IP. Supabase sits behind a proxy, so the socket address is useless.
 * Spoofable in principle — this is a cost guard, not an auth boundary.
 */
function clientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for') ?? ''
  return fwd.split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'unknown'
}

/** Count one hit against a scope. Fails open — a limiter outage shouldn't
 *  take phone verification down with it. */
async function underLimit(
  scope: string, subject: string, limit: number, windowMinutes: number,
): Promise<boolean> {
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
  const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/rate_limit_hit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
        apikey: SERVICE_ROLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_scope: scope, p_subject: subject,
        p_limit: limit, p_window_minutes: windowMinutes,
      }),
    })
    if (!res.ok) { console.error('rate_limit_hit failed', res.status, await res.text()); return true }
    const rows = await res.json()
    const row = Array.isArray(rows) ? rows[0] : rows
    return !!row?.allowed
  } catch (e) {
    console.error('rate limit error', e)
    return true
  }
}

/** Match normalizePhone() on the clients: bare 10 digits, no country code. */
function normalize(input: string): string {
  const digits = (input ?? '').replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1)
  return digits.length > 10 ? digits.slice(-10) : digits
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  try {
    const PROJECT_ID = Deno.env.get('FIREBASE_PROJECT_ID')
    if (!PROJECT_ID) return json({ error: 'Phone verification is not configured.' }, 503)

    const body = await req.json()
    const { id_token, user_id, action, phone: requestedPhone } = body
    const ip = clientIp(req)

    /**
     * Pre-send gate. Firebase sends the SMS from the browser, so by the time a
     * token reaches us the money is already spent — the only place a limit can
     * actually save anything is before the send. The client calls this first
     * and only proceeds if allowed.
     *
     * A determined attacker can skip this call and hit Firebase directly, but
     * then they're up against Firebase's own reCAPTCHA and per-number quotas,
     * and your authorised-domains list. This stops the ordinary cases: a stuck
     * retry loop, someone leaning on the resend button, a cheap script.
     */
    if (action === 'request') {
      const phone = normalize(String(requestedPhone ?? ''))
      if (phone.length !== 10) return json({ allowed: false, error: 'Invalid number' }, 400)

      const [phoneOk, ipOk] = await Promise.all([
        underLimit('otp_phone', phone, OTP_PER_PHONE, OTP_PHONE_WINDOW),
        underLimit('otp_ip', ip, OTP_PER_IP, OTP_IP_WINDOW),
      ])

      if (!phoneOk) {
        console.warn(`otp rate limited phone=${phone}`)
        return json({ allowed: false, error: 'Too many attempts for this number today. Please try again tomorrow.' }, 429)
      }
      if (!ipOk) {
        console.warn(`otp rate limited ip=${ip}`)
        return json({ allowed: false, error: "Too many attempts. Please try again later." }, 429)
      }
      return json({ allowed: true })
    }

    if (!id_token) return json({ error: 'id_token required' }, 400)

    // Verification attempts are limited too — not for cost, but so a stolen or
    // forged token can't be brute-forced against us cheaply.
    if (!(await underLimit('otp_verify_ip', ip, 30, 60))) {
      return json({ verified: false, error: 'Too many attempts. Please try again later.' }, 429)
    }

    // Full verification: signature against Google's keys, plus issuer and
    // audience pinned to our project. Skipping aud/iss would let a token from
    // any other Firebase project verify any number.
    let payload: Record<string, unknown>
    try {
      const result = await jwtVerify(id_token, JWKS, {
        issuer: `https://securetoken.google.com/${PROJECT_ID}`,
        audience: PROJECT_ID,
      })
      payload = result.payload as Record<string, unknown>
    } catch (e) {
      console.warn('token rejected', String(e))
      return json({ verified: false, error: 'Could not verify that code. Please try again.' }, 401)
    }

    // The token must actually be from a phone sign-in. A Google/email token
    // for the same Firebase project would otherwise pass the checks above
    // while carrying no phone_number at all.
    const phoneNumber = typeof payload.phone_number === 'string' ? payload.phone_number : ''
    const phone = normalize(phoneNumber)
    if (phone.length !== 10) {
      return json({ verified: false, error: 'That sign-in has no phone number attached.' }, 400)
    }

    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
    const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    // Upsert: re-verifying an existing number bumps last_seen and the counter
    // rather than erroring on the primary key.
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/verified_phones?on_conflict=phone`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
          apikey: SERVICE_ROLE_KEY,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          phone,
          last_seen: new Date().toISOString(),
          user_id: typeof user_id === 'string' && /^[0-9a-f-]{36}$/i.test(user_id) ? user_id : null,
        }),
      },
    )

    if (!res.ok) {
      console.error('verified_phones upsert failed', res.status, await res.text())
      return json({ error: 'Could not record the verification.' }, 500)
    }

    return json({ verified: true, phone })
  } catch (e) {
    console.error(e)
    return json({ error: 'Something went wrong.' }, 500)
  }
})
