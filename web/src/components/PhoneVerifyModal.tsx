import { useState, useRef, useEffect } from 'react'
import { X, ShieldCheck } from 'lucide-react'
import { sendOtp, confirmOtp, canSendOtp } from '../lib/firebase'
import { normalizePhone } from '../lib/phone'

interface Props {
  phone: string
  userId?: string | null
  onVerified: () => void
  onCancel: () => void
}

const RESEND_SECONDS = 30

/**
 * One-time phone verification via Firebase.
 *
 * Only shown for numbers we haven't seen verified before — see
 * isPhoneVerified(). Each OTP costs real money, so the caller is expected to
 * check first rather than opening this unconditionally.
 */
export default function PhoneVerifyModal({ phone, userId, onVerified, onCancel }: Props) {
  const [code, setCode] = useState('')
  const [stage, setStage] = useState<'sending' | 'entry' | 'checking'>('sending')
  const [error, setError] = useState('')
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS)
  // The send failed — don't claim a code is on its way
  const [failed, setFailed] = useState(false)
  const confirmationRef = useRef<any>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const normalized = normalizePhone(phone)

  const send = async () => {
    setStage('sending')
    setError('')
    setFailed(false)

    // Checked before the send, not after — Firebase charges as soon as the SMS
    // leaves, so this is the only point where a limit saves anything.
    const gate = await canSendOtp(normalized)
    if (!gate.allowed) {
      setError(gate.error ?? 'Too many attempts. Please try again later.')
      setStage('entry')
      return
    }

    try {
      confirmationRef.current = await sendOtp(normalized, 'recaptcha-holder')
      setStage('entry')
      setSecondsLeft(RESEND_SECONDS)
      setTimeout(() => inputRef.current?.focus(), 50)
    } catch (e: any) {
      const code = String(e?.code ?? '')
      // Logged in full because Firebase's setup failures are indistinguishable
      // from user error in the UI, and the code is what identifies them.
      console.error('[phone-verify]', code, e?.message, e)

      // Firebase's own messages are developer-facing ("auth/invalid-app-credential")
      const friendly =
        code.includes('too-many-requests') ? 'Too many attempts. Please try again in a little while.'
        : code.includes('invalid-phone-number') ? 'That number doesn\'t look right. Please check and try again.'
        : code.includes('quota-exceeded') ? 'Verification is temporarily unavailable. Please try again tomorrow.'
        // These are all setup problems on our side — unauthorised domain, SMS
        // region policy, provider disabled. Nothing the visitor can act on, so
        // don't imply they got something wrong.
        : code.includes('unauthorized-domain') || code.includes('invalid-app-credential')
          || code.includes('operation-not-allowed') || code.includes('billing-not-enabled')
          ? 'Verification isn\'t available right now. Please try again later.'
          : "Couldn't send the code. Please try again."

      setError(friendly)
      setFailed(true)
      setStage('entry')
    }
  }

  // StrictMode runs effects twice in development. Without this guard the
  // second run collides with the first attempt's reCAPTCHA and Firebase throws
  // auth/internal-error — a dev-only failure that looks like a config problem.
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    send()
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (stage !== 'entry' || secondsLeft <= 0) return
    const t = setTimeout(() => setSecondsLeft(s => s - 1), 1000)
    return () => clearTimeout(t)
  }, [stage, secondsLeft])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (code.length < 6 || !confirmationRef.current) return
    setStage('checking')
    setError('')
    try {
      const { verified, error: err } = await confirmOtp(confirmationRef.current, code, userId)
      if (verified) { onVerified(); return }
      setError(err ?? 'That code doesn\'t look right.')
      setStage('entry')
    } catch {
      setError('That code doesn\'t look right.')
      setStage('entry')
    }
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4" onClick={onCancel}>
      <div
        className="bg-white rounded-2xl w-full max-w-sm p-6 relative"
        onClick={e => e.stopPropagation()}
      >
        <button onClick={onCancel} className="absolute top-4 right-4 text-muted hover:text-body" aria-label="Cancel">
          <X size={18} />
        </button>

        <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center mb-4">
          <ShieldCheck size={20} className="text-primary" />
        </div>

        <h3 className="text-body font-bold text-lg">Verify your number</h3>
        <p className="text-secondary text-sm mt-1">
          {failed ? (
            <>We couldn't send a code to <span className="font-semibold text-body">+91 {normalized}</span>.</>
          ) : stage === 'sending' ? (
            <>Sending a 6-digit code to <span className="font-semibold text-body">+91 {normalized}</span>…</>
          ) : (
            <>
              We've sent a 6-digit code to <span className="font-semibold text-body">+91 {normalized}</span>.
              This is a one-time check — we won't ask again for this number.
            </>
          )}
        </p>

        <form onSubmit={submit} className="mt-5">
          <input
            ref={inputRef}
            value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            disabled={stage !== 'entry'}
            className="w-full text-center text-2xl tracking-[0.4em] font-bold"
          />

          {error && <p className="text-red-500 text-xs mt-2">{error}</p>}

          <button
            type="submit"
            disabled={code.length < 6 || stage !== 'entry'}
            className="w-full mt-4 bg-primary hover:bg-primaryDk disabled:opacity-40 text-white font-semibold py-2.5 rounded-lg transition-colors"
          >
            {stage === 'checking' ? 'Verifying…' : stage === 'sending' ? 'Sending…' : 'Verify'}
          </button>
        </form>

        <div className="mt-3 text-center">
          {secondsLeft > 0 && stage === 'entry' ? (
            <span className="text-muted text-xs">Resend code in {secondsLeft}s</span>
          ) : (
            <button onClick={send} disabled={stage === 'sending'} className="text-primary text-xs font-medium hover:underline">
              Resend code
            </button>
          )}
        </div>

        {/* Firebase mounts its invisible reCAPTCHA here. It must exist in the
            DOM before sendOtp() runs, and must not be unmounted between
            attempts, so it lives inside the modal for the modal's lifetime. */}
        <div id="recaptcha-holder" />
      </div>
    </div>
  )
}
