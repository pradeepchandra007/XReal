import { useState } from 'react'
import { Bell, Check, Search, Bookmark, MapPin } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { LogoMark } from '../components/Logo'
import {
  detectPlatform, isPublished, storeUrl, ANDROID_PUBLISHED, IOS_APP_ID,
} from '../lib/appLinks'

const FEATURES = [
  { icon: Search,   title: 'Search that knows Hyderabad',  body: 'Type an area — Kompally, Gandipet, Kokapet — and get what\'s there plus what\'s nearby.' },
  { icon: MapPin,   title: 'Properties around you',        body: 'See listings within 5, 10 or 25 km of anywhere you search.' },
  { icon: Bookmark, title: 'Saved homes, everywhere',      body: 'Save on your phone, pick it up on the web. Same account, same list.' },
]

/**
 * Landing page for people who tapped the install banner before the apps are
 * published. Once a store goes live, `storeUrl()` starts returning the real
 * listing and the banner stops routing here entirely — this page then just
 * serves as a direct download link.
 */
export default function GetApp() {
  const platform = detectPlatform()
  const live = isPublished(platform)
  const anyLive = !!IOS_APP_ID || ANDROID_PUBLISHED

  const [phone, setPhone] = useState('')
  const [state, setState] = useState<'idle' | 'saving' | 'done' | 'error'>('idle')

  const valid = /^[6-9]\d{9}$/.test(phone.replace(/\D/g, ''))

  const notifyMe = async () => {
    if (!valid) return
    setState('saving')
    // Reuses contact_messages rather than adding a table — these are leads and
    // the admin already reads that inbox.
    const { error } = await supabase.from('contact_messages').insert({
      name: 'App waitlist',
      phone: phone.replace(/\D/g, ''),
      subject: 'Notify me when the app launches',
      message: `Requested app launch notification from ${platform ?? 'desktop'}.`,
    })
    setState(error ? 'error' : 'done')
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-12">
      <div className="text-center">
        <div className="flex justify-center mb-5">
          <LogoMark size={72} />
        </div>
        <h1 className="text-3xl font-black text-body mb-2">
          {anyLive ? 'Get the Sonthillu app' : 'The Sonthillu app is on its way'}
        </h1>
        <p className="text-secondary">
          {anyLive
            ? 'Hyderabad property search, built for your phone.'
            : 'We\'re putting the finishing touches on it. Leave your number and we\'ll text you the moment it\'s live.'}
        </p>
      </div>

      {/* Store buttons — only rendered for stores that actually have the app */}
      {anyLive && (
        <div className="flex flex-wrap justify-center gap-3 mt-7">
          {IOS_APP_ID && (
            <a
              href={storeUrl('ios')}
              className="bg-body text-white font-semibold px-6 py-3 rounded-xl hover:opacity-90 transition-opacity"
            >
              Download on the App Store
            </a>
          )}
          {ANDROID_PUBLISHED && (
            <a
              href={storeUrl('android')}
              className="bg-body text-white font-semibold px-6 py-3 rounded-xl hover:opacity-90 transition-opacity"
            >
              Get it on Google Play
            </a>
          )}
        </div>
      )}

      {/* Waitlist — hidden once the visitor's own platform is served */}
      {!live && (
        <div className="mt-8 bg-white border border-border rounded-2xl p-6">
          {state === 'done' ? (
            <div className="flex items-center gap-3 text-primaryDk">
              <div className="w-9 h-9 rounded-full bg-primary/15 flex items-center justify-center shrink-0">
                <Check size={18} className="text-primary" />
              </div>
              <p className="text-sm font-semibold">
                You're on the list. We'll text you the download link on launch day.
              </p>
            </div>
          ) : (
            <>
              <label className="flex items-center gap-2 text-sm font-semibold text-body mb-3">
                <Bell size={15} className="text-primary" />
                Tell me when it launches
              </label>
              <div className="flex gap-2">
                <input
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="flex-1"
                />
                <button
                  onClick={notifyMe}
                  disabled={!valid || state === 'saving'}
                  className="bg-primary hover:bg-primaryDk disabled:opacity-40 disabled:hover:bg-primary text-white font-semibold px-5 rounded-lg transition-colors shrink-0"
                >
                  {state === 'saving' ? 'Saving…' : 'Notify me'}
                </button>
              </div>
              {phone && !valid && (
                <p className="text-xs text-amber-600 mt-2">Enter a valid 10-digit Indian mobile number.</p>
              )}
              {state === 'error' && (
                <p className="text-xs text-red-500 mt-2">Couldn't save that — please try again.</p>
              )}
            </>
          )}
        </div>
      )}

      <div className="mt-10 grid gap-4">
        {FEATURES.map(({ icon: Icon, title, body }) => (
          <div key={title} className="flex gap-4 bg-white border border-border rounded-2xl p-5">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Icon size={18} className="text-primary" />
            </div>
            <div>
              <p className="font-bold text-body text-sm">{title}</p>
              <p className="text-secondary text-sm mt-0.5">{body}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
