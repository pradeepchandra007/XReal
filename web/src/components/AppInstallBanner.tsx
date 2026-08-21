import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { LogoMark } from './Logo'
import {
  detectPlatform, isStandalone, isPublished, openAppOrStore,
  type MobilePlatform,
} from '../lib/appLinks'

const DISMISS_KEY = 'sonthillu_app_banner_dismissed'

/**
 * Fixed bar promoting the native app, shown only on mobile browsers.
 *
 * Dismissal is scoped to the browsing session, not stored long-term: closing
 * it keeps it away while someone browses (including across reloads), and it
 * returns the next time they open the site. sessionStorage clears itself when
 * the tab closes, which is exactly that lifetime — no expiry logic needed.
 *
 * Sits at the bottom rather than the top: it doesn't reflow the page, doesn't
 * compete with the sticky header, and stays out of the way of search.
 */
function dismissedThisSession(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    // Storage unavailable — better to show the banner than to hide it forever
    return false
  }
}

export default function AppInstallBanner() {
  const [platform, setPlatform] = useState<MobilePlatform>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const p = detectPlatform()
    // Nothing to install on desktop, and nothing to promote if they're already
    // running the installed PWA.
    if (!p || isStandalone() || dismissedThisSession()) return
    setPlatform(p)
    // Small delay so it slides in after the page settles rather than competing
    // with first paint.
    const t = setTimeout(() => setVisible(true), 900)
    return () => clearTimeout(t)
  }, [])

  if (!platform) return null

  const dismiss = () => {
    setVisible(false)
    // Wrapped: Safari private mode throws on storage writes rather than
    // no-opping, and a failed write must not take the dismissal with it.
    try { sessionStorage.setItem(DISMISS_KEY, '1') } catch { /* private mode */ }
  }

  const live = isPublished(platform)

  return (
    <div
      className={`md:hidden fixed inset-x-0 bottom-0 z-50 transition-transform duration-300 ${
        visible ? 'translate-y-0' : 'translate-y-full'
      }`}
      role="complementary"
      aria-label="Get the Sonthillu app"
    >
      <div className="bg-white border-t border-border shadow-[0_-4px_20px_rgba(136,150,192,0.18)] px-4 py-4 flex items-center gap-3.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button
          onClick={dismiss}
          className="p-1 -ml-1.5 text-muted hover:text-body shrink-0"
          aria-label="Dismiss"
        >
          <X size={18} />
        </button>

        <LogoMark size={52} />

        <div className="min-w-0 flex-1">
          <p className="text-body text-base font-bold leading-tight">Sonthillu App</p>
          <p className="text-secondary text-[13px] leading-snug mt-0.5">
            {live ? 'Faster search, saved homes, instant alerts' : 'Coming soon to your phone'}
          </p>
        </div>

        <button
          onClick={() => openAppOrStore(platform, window.location.pathname)}
          className="shrink-0 bg-primary hover:bg-primaryDk text-white text-sm font-bold px-5 py-2.5 rounded-xl transition-colors shadow-sm"
        >
          {live ? 'Open' : 'Notify me'}
        </button>
      </div>
    </div>
  )
}
