/**
 * Firebase, used for one thing only: proving someone controls a phone number.
 *
 * We're not using Firebase as an auth system — Supabase Auth remains the only
 * identity store. The Firebase user created during phone sign-in is discarded
 * immediately; all we keep is the ID token, which our Edge Function validates
 * to record the number as verified.
 *
 * Loaded lazily so the SDK isn't in the main bundle: most visitors never
 * submit an inquiry, and the ones who do can wait 200ms.
 */

import type { ConfirmationResult } from 'firebase/auth'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string,
}

/**
 * Master switch for the OTP step.
 *
 * Off means inquiries submit exactly as they did before verification existed —
 * the modal never opens and nothing is billed. Everything else (verified_phones,
 * is_phone_verified, the Edge Function, rate limits) stays in place, so turning
 * it back on is one env var.
 *
 * Set VITE_REQUIRE_PHONE_VERIFICATION=true to re-enable.
 */
const VERIFICATION_REQUIRED = import.meta.env.VITE_REQUIRE_PHONE_VERIFICATION === 'true'

/** Whether phone verification is switched on. Empty config = feature off too. */
export const FIREBASE_ENABLED =
  VERIFICATION_REQUIRED && !!config.apiKey && !!config.projectId

let authPromise: Promise<any> | null = null

/**
 * Skips reCAPTCHA entirely. Firebase only honours this for numbers listed under
 * Authentication → Phone → "Phone numbers for testing", so it cannot be used to
 * bypass verification for a real number — but it does isolate whether a failure
 * is reCAPTCHA or something else.
 *
 * Set VITE_FIREBASE_TEST_MODE=true in web/.env.local. Never set it in the
 * deployed build: with it on, real numbers fail rather than silently passing,
 * but there's no reason to ship a testing switch.
 */
const TEST_MODE = import.meta.env.VITE_FIREBASE_TEST_MODE === 'true'

async function getAuth() {
  if (!authPromise) {
    authPromise = (async () => {
      const { initializeApp, getApps } = await import('firebase/app')
      const { getAuth } = await import('firebase/auth')
      const app = getApps().length ? getApps()[0] : initializeApp(config)
      const auth = getAuth(app)
      if (TEST_MODE) {
        auth.settings.appVerificationDisabledForTesting = true
        console.warn('[phone-verify] TEST MODE: reCAPTCHA disabled, test numbers only')
      }
      return auth
    })()
  }
  return authPromise
}

/**
 * Ask our backend whether this number may be sent an OTP right now.
 *
 * Must be called before sendOtp(): Firebase bills the moment the SMS goes out
 * from the browser, so a limit applied afterwards protects nothing.
 */
export async function canSendOtp(phone10Digits: string): Promise<{ allowed: boolean; error?: string }> {
  try {
    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/verify-firebase-phone`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request', phone: phone10Digits }),
      },
    )
    const data = await res.json()
    return { allowed: !!data.allowed, error: data.error }
  } catch {
    // Fail open: a backend blip shouldn't stop a legitimate inquiry. Firebase's
    // own quotas and reCAPTCHA are still in front of the send.
    return { allowed: true }
  }
}

/**
 * Send an OTP. Returns a confirmation handle whose `.confirm(code)` completes
 * the verification.
 *
 * `containerId` must point at an element in the DOM — Firebase mounts an
 * invisible reCAPTCHA there. Invisible still means it can *become* visible: if
 * Google is suspicious it shows a challenge, which is the point.
 */
/**
 * In-flight send, deduped by number.
 *
 * React StrictMode unmounts and remounts components in development, so a
 * component-level ref does NOT prevent a second call — the remounted instance
 * gets a fresh ref. Two concurrent verifiers then fight over reCAPTCHA's global
 * state and the token that finally gets submitted is stale, which surfaces as
 * auth/invalid-app-credential. Module scope survives remounts, so the guard
 * belongs here.
 */
let pendingSend: { key: string; promise: Promise<ConfirmationResult> } | null = null

export async function sendOtp(phone10Digits: string, containerId: string): Promise<ConfirmationResult> {
  if (pendingSend?.key === phone10Digits) return pendingSend.promise
  const promise = doSendOtp(phone10Digits, containerId)
  pendingSend = { key: phone10Digits, promise }
  // Cleared either way: a failed attempt must be retryable
  promise.finally(() => { if (pendingSend?.promise === promise) pendingSend = null })
  return promise
}

async function doSendOtp(phone10Digits: string, containerId: string): Promise<ConfirmationResult> {
  const auth = await getAuth()
  const { RecaptchaVerifier, signInWithPhoneNumber } = await import('firebase/auth')

  const holder = document.getElementById(containerId)
  if (!holder) throw new Error(`reCAPTCHA container #${containerId} is not in the DOM`)

  // Fresh child element per attempt, so reCAPTCHA always renders into a clean
  // node. Old slots are left in place rather than removed: reCAPTCHA keeps
  // references to its nodes and throws "Cannot read properties of null" from
  // its own async callbacks if we delete them out from under it.
  const slot = document.createElement('div')
  holder.appendChild(slot)

  const verifier = new RecaptchaVerifier(auth, slot, { size: 'invisible' })
  ;(window as any).__sonthilluRecaptcha = verifier

  return signInWithPhoneNumber(auth, `+91${phone10Digits}`, verifier)
}

/**
 * Complete verification and record it server-side.
 *
 * The ID token goes to our Edge Function rather than us trusting the client's
 * word — the function checks Google's signature and reads the phone number out
 * of the token itself.
 */
export async function confirmOtp(
  confirmation: ConfirmationResult,
  code: string,
  userId?: string | null,
): Promise<{ verified: boolean; error?: string }> {
  const cred = await confirmation.confirm(code)
  const idToken = await cred.user.getIdToken()

  const res = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/verify-firebase-phone`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_token: idToken, user_id: userId ?? null }),
    },
  )
  const data = await res.json()

  // The Firebase session has done its job. Signing out keeps Firebase from
  // holding an identity we never use and won't manage.
  try {
    const auth = await getAuth()
    const { signOut } = await import('firebase/auth')
    await signOut(auth)
  } catch { /* not important enough to fail the verification over */ }

  return { verified: !!data.verified, error: data.error }
}
