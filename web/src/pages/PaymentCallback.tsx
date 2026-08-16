import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle, XCircle, Loader } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Status = 'loading' | 'success' | 'failed' | 'error'

export default function PaymentCallback() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [status, setStatus] = useState<Status>('loading')
  const [message, setMessage] = useState('')
  const isApp = searchParams.get('source') === 'app'

  useEffect(() => {
    verify()
  }, [])

  const verify = async () => {
    try {
      // Get saved payment data from sessionStorage
      const raw = sessionStorage.getItem('sonthillu_pending_payment')
      if (!raw) {
        // App flow or direct navigation — just show neutral message
        if (isApp) {
          setStatus('success')
          setMessage('Payment complete. You can return to the app.')
          return
        }
        setStatus('error')
        setMessage('No pending payment found. Please try posting your listing again.')
        return
      }

      const pending = JSON.parse(raw)
      const { form, images, amenities, merchantOrderId, plan, lat, lng } = pending

      // Get fresh auth session
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData?.session?.access_token
      if (!token) {
        setStatus('error')
        setMessage('Session expired. Please sign in again.')
        return
      }

      // Verify payment with edge function
      const verifyRes = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/check-phonepe-order`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ merchantOrderId, plan }),
        }
      )
      const verifyData = await verifyRes.json()

      if (!verifyData.verified) {
        const state = verifyData.state ?? 'FAILED'
        if (state === 'PENDING') {
          setStatus('loading')
          setMessage('Payment is still processing. Please wait a moment…')
          // Retry once after 3s
          setTimeout(verify, 3000)
          return
        }
        setStatus('failed')
        setMessage('Payment was not completed. Please try again.')
        return
      }

      // Insert listing
      const user = sessionData.session!.user
      const phone = form.contact_phone?.trim() ?? ''

      const [{ error: insertError }] = await Promise.all([
        supabase.from('properties').insert({
          title: form.title?.trim(),
          description: form.description?.trim(),
          type: form.type,
          listing_type: form.listing_type,
          bhk: !['land', 'commercial', 'orr_plot'].includes(form.type) ? (form.bhk || null) : null,
          property_condition: form.property_condition || 'new',
          price: Number(form.price),
          price_unit: form.price_unit,
          size: Number(form.size) || 0,
          address: form.address?.trim(),
          city: form.city?.trim(),
          state: form.state?.trim(),
          zip: form.zip?.trim(),
          images,
          features: amenities,
          contact_phone: phone,
          status: 'pending',
          latitude: lat || null,
          longitude: lng || null,
          user_id: user.id,
        }),
        supabase.from('profiles').update({ phone }).eq('id', user.id),
      ])

      sessionStorage.removeItem('sonthillu_pending_payment')

      if (insertError) {
        setStatus('error')
        setMessage(`Listing could not be saved: ${insertError.message}. Please contact support.`)
        return
      }

      // Show credits remaining if multi-credit plan
      const planCredits = pending.planCredits ?? 1
      const extra = planCredits > 1 ? ` You have ${planCredits - 1} listing credits remaining.` : ''
      setMessage(`Listing submitted for review.${extra}`)
      setStatus('success')

      // Auto-redirect after 3s
      setTimeout(() => navigate('/my-listings'), 3000)
    } catch (e: any) {
      setStatus('error')
      setMessage(e.message || 'Something went wrong. Please contact support.')
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-white px-4">
      <div className="max-w-md w-full text-center py-16">
        {status === 'loading' && (
          <>
            <div className="flex justify-center mb-6">
              <Loader size={48} className="text-primary animate-spin" />
            </div>
            <h1 className="text-2xl font-bold text-body mb-2">Verifying payment…</h1>
            <p className="text-secondary text-sm">{message || 'Please do not close this page.'}</p>
          </>
        )}

        {status === 'success' && (
          <>
            <div className="flex justify-center mb-6">
              <CheckCircle size={56} className="text-green-500" />
            </div>
            <h1 className="text-2xl font-bold text-body mb-2">
              {isApp ? 'Payment Complete' : 'Payment Successful!'}
            </h1>
            <p className="text-secondary text-sm mb-6">
              {isApp
                ? 'You can close this browser and return to the app.'
                : message || 'Redirecting to your listings…'}
            </p>
            {!isApp && (
              <button
                onClick={() => navigate('/my-listings')}
                className="bg-primary hover:bg-primaryDk text-white px-6 py-2.5 rounded-xl font-semibold transition-colors text-sm"
              >
                View My Listings
              </button>
            )}
          </>
        )}

        {(status === 'failed' || status === 'error') && (
          <>
            <div className="flex justify-center mb-6">
              <XCircle size={56} className="text-red-400" />
            </div>
            <h1 className="text-2xl font-bold text-body mb-2">
              {status === 'failed' ? 'Payment Not Completed' : 'Something Went Wrong'}
            </h1>
            <p className="text-secondary text-sm mb-6">{message}</p>
            {/* TODO: restore post listing — temporarily disabled
            <button
              onClick={() => navigate('/post-listing')}
              className="bg-primary hover:bg-primaryDk text-white px-6 py-2.5 rounded-xl font-semibold transition-colors text-sm"
            >
              Try Again
            </button>
            */}
          </>
        )}
      </div>
    </div>
  )
}
