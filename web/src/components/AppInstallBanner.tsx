import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { LogoMark } from './Logo'
import {
  detectPlatform, isStandalone, isPublished, openAppOrStore,
  type MobilePlatform,
} from '../lib/appLinks'

const DISMISS_KEY = 'sonthillu_app_banner_dismissed_at'
/** How long a dismissal sticks. Long enough not to nag, short enough to retry. */
const DISMISS_DAYS = 14

function recentlyDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY))
    if (!at) return false
    return Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000
  } catch {
    return false
  }
}

/**
 * Fixed bar promoting the native app, shown only on mobile browsers.
 *
 * Sits at the bottom rather than the top: it doesn't reflow the page, doesn't
 * compete with the sticky header, and stays out of the way of search.
 */
export default function AppInstallBanner() {
  const [platform, setPlatform] = useState<MobilePlatform>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const p = detectPlatform()
    // Nothing to install on desktop, and nothing to promote if they're already
    // running the installed PWA.
    if (!p || isStandalone() || recentlyDismissed()) return
    setPlatform(p)
    // Small delay so it slides in after the page settles rather than competing
    // with first paint.
    const t = setTimeout(() => setVisible(true), 900)
    return () => clearTimeout(t)
  }, [])

  if (!platform) return null

  const dismiss = () => {
    setVisible(false)
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())) } catch { /* private mode */ }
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
      <div className="bg-white border-t border-border shadow-[0_-4px_16px_rgba(136,150,192,0.15)] px-3 py-2.5 flex items-center gap-3 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        <button
          onClick={dismiss}
          className="p-1 -ml-1 text-muted hover:text-body shrink-0"
          aria-label="Dismiss"
        >
          <X size={16} />
        </button>

        <LogoMark size={38} />

        <div className="min-w-0 flex-1">
          <p className="text-body text-sm font-bold leading-tight">Sonthillu App</p>
          <p className="text-muted text-xs truncate">
            {live ? 'Faster search, saved homes, instant alerts' : 'Coming soon to your phone'}
          </p>
        </div>

        <button
          onClick={() => openAppOrStore(platform, window.location.pathname)}
          className="shrink-0 bg-primary hover:bg-primaryDk text-white text-sm font-bold px-4 py-2 rounded-lg transition-colors"
        >
          {live ? 'Open' : 'Notify me'}
        </button>
      </div>
    </div>
  )
}
