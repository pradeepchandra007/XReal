/**
 * Everything that has to change on launch day lives here.
 *
 * While the store IDs are empty the banner and any "Get the app" link point at
 * the /app coming-soon page instead — nothing else needs editing.
 */

/** Numeric App Store ID (the digits in apps.apple.com/app/id123456789). */
export const IOS_APP_ID = ''

/** Android application id — must match `android.package` in app.json. */
export const ANDROID_PACKAGE = 'com.sonthillu.app'

/** Whether the Play listing is live. Set true once published. */
export const ANDROID_PUBLISHED = false

/** Custom URL scheme registered by the app (`scheme` in app.json). */
export const APP_SCHEME = 'sonthillu'

/** Where people land while the apps aren't published yet. */
export const COMING_SOON_PATH = '/app'

export type MobilePlatform = 'ios' | 'android' | null

/** Which mobile OS we're on, or null on desktop. */
export function detectPlatform(): MobilePlatform {
  if (typeof navigator === 'undefined') return null
  const ua = navigator.userAgent
  if (/android/i.test(ua)) return 'android'
  // iPadOS 13+ reports as Macintosh, so check for touch as well
  if (/iPad|iPhone|iPod/.test(ua)) return 'ios'
  if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return 'ios'
  return null
}

/** True when the site is already running as an installed PWA. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    // iOS Safari's non-standard flag
    (window.navigator as any).standalone === true
  )
}

/**
 * Store listing for a platform, or the coming-soon page when that store
 * doesn't have the app yet.
 */
export function storeUrl(platform: MobilePlatform): string {
  if (platform === 'ios' && IOS_APP_ID) {
    return `https://apps.apple.com/in/app/id${IOS_APP_ID}`
  }
  if (platform === 'android' && ANDROID_PUBLISHED) {
    return `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`
  }
  return COMING_SOON_PATH
}

/** Is either store actually live? Controls "Download" vs "Notify me" wording. */
export function isPublished(platform: MobilePlatform): boolean {
  return platform === 'ios' ? !!IOS_APP_ID : platform === 'android' ? ANDROID_PUBLISHED : false
}

/**
 * Try to hand off to the installed app, falling back to the store.
 *
 * There's no reliable way to ask whether an app is installed, so this is the
 * standard trick: navigate to the custom scheme, then check a moment later
 * whether we're still here. If the app opened, the browser was backgrounded
 * and the timer either never fires or fires while hidden — so the fallback is
 * skipped. If nothing handled the scheme, we're still visible and go to the
 * store.
 */
export function openAppOrStore(platform: MobilePlatform, path = '') {
  const target = storeUrl(platform)

  // No app to hand off to yet — go straight to the fallback page.
  if (!isPublished(platform)) {
    window.location.href = target
    return
  }

  const start = Date.now()
  const fallback = () => {
    // A long gap means the device was busy switching apps, not that the
    // scheme failed; bailing avoids opening the store behind the app.
    if (document.hidden || Date.now() - start > 2000) return
    window.location.href = target
  }

  setTimeout(fallback, 1200)
  window.location.href = `${APP_SCHEME}://${path.replace(/^\//, '')}`
}
