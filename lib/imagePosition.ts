/**
 * Framing for listing photos: a focal point plus a zoom level.
 *
 * Photos render with `object-fit: cover`, which centre-crops. A focal point
 * alone only shuffles the overflow that `cover` already creates — when a photo
 * and its frame are similar shapes there's barely any, so a full-range drag
 * moves the image a few pixels. Zoom fixes that by manufacturing overflow.
 *
 * ── How it renders ───────────────────────────────────────────────────────────
 *
 *   object-fit: cover
 *   object-position: X% Y%
 *   transform: scale(Z)
 *   transform-origin: X% Y%
 *
 * Pinning transform-origin to the same point as object-position is what makes
 * this work as one control. Zooming happens about the focal point, so the part
 * you picked stays put as you zoom, and on an axis with no cover overflow the
 * origin shift alone still pans the image once Z > 1.
 *
 * Worth the algebra to see why the frame is always covered. For frame W×H and
 * content rendered at Rw×Rh by `cover` (so Rw ≥ W and Rh ≥ H):
 *
 *   content left edge, after the transform = (X/100) · (W − Z·Rw)
 *
 * Z·Rw ≥ W, so that is ≤ 0 for any X in 0–100 — the left edge never pulls in
 * past the frame. At X = 100 it equals W − Z·Rw, putting the right edge exactly
 * on the frame's. So X sweeps left-aligned → right-aligned and the total travel
 * is Z·Rw − W. With Z = 1 that's the plain cover overflow; with Rw = W (a
 * pinned axis) it's (Z−1)·W, which is why zooming makes a pinned axis draggable.
 *
 * That closed form is why nothing needs measuring at render time — consumers
 * emit four CSS properties and the browser does the rest.
 *
 * ── Stored shape ─────────────────────────────────────────────────────────────
 *
 *   { "<image url>": { "x": 50, "y": 100, "z": 1.6 } }
 *
 * Values written before zoom existed are plain CSS strings ("50% 100%"), and
 * are still read as z = 1. No backfill needed.
 */

export const CENTER = '50% 50%'

/** Zoom below 1 would leave gaps; above 3 is unusably soft on a 1920px photo. */
export const MIN_ZOOM = 1
export const MAX_ZOOM = 3

export interface Framing {
  /** Horizontal focal point, 0–100. */
  x: number
  /** Vertical focal point, 0–100. */
  y: number
  /** Zoom factor, 1–3. */
  z: number
}

export const DEFAULT_FRAMING: Framing = { x: 50, y: 50, z: 1 }

export function clamp(n: number, lo = 0, hi = 100): number {
  return Math.min(hi, Math.max(lo, n))
}

function round(n: number, dp = 1): number {
  // Finer than anyone can drag, and keeps the stored JSON small.
  const f = 10 ** dp
  return Math.round(n * f) / f
}

/** Parse a legacy "50% 30%" string. */
export function parsePosition(value: string | undefined): { x: number; y: number } {
  if (!value) return { x: 50, y: 50 }
  const [rawX, rawY] = value.trim().split(/\s+/)
  const x = Number.parseFloat(rawX)
  const y = Number.parseFloat(rawY)
  return {
    x: Number.isFinite(x) ? clamp(x) : 50,
    y: Number.isFinite(y) ? clamp(y) : 50,
  }
}

export function formatPosition(x: number, y: number): string {
  return `${round(clamp(x))}% ${round(clamp(y))}%`
}

/**
 * The framing for one image. Tolerates every shape the column can hold —
 * absent, legacy string, current object, or something malformed — because a
 * listing card must never fail to render over framing data.
 */
export function framingFor(positions: unknown, url: string | undefined): Framing {
  if (!url || !positions || typeof positions !== 'object') return DEFAULT_FRAMING
  const raw = (positions as Record<string, unknown>)[url]

  if (typeof raw === 'string') {
    const { x, y } = parsePosition(raw)
    return { x, y, z: 1 }
  }
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>
    const x = Number(o.x)
    const y = Number(o.y)
    const z = Number(o.z)
    return {
      x: Number.isFinite(x) ? clamp(x) : 50,
      y: Number.isFinite(y) ? clamp(y) : 50,
      z: Number.isFinite(z) ? clamp(z, MIN_ZOOM, MAX_ZOOM) : 1,
    }
  }
  return DEFAULT_FRAMING
}

/** The value to persist. Rounded so the JSON stays small and diffs stay stable. */
export function toStored(f: Framing): Framing {
  return { x: round(clamp(f.x)), y: round(clamp(f.y)), z: round(clamp(f.z, MIN_ZOOM, MAX_ZOOM), 2) }
}

export function isDefault(f: Framing): boolean {
  return f.x === 50 && f.y === 50 && f.z === 1
}

/**
 * CSS for a framed image. Spread onto the style prop of an `object-cover`
 * image whose parent clips overflow.
 *
 * `transform` is omitted at zoom 1 so the common case doesn't create a
 * compositing layer on every card in a grid.
 */
export function frameStyle(
  positions: unknown,
  url: string | undefined,
): { objectPosition: string; transform?: string; transformOrigin?: string } {
  const f = framingFor(positions, url)
  const objectPosition = formatPosition(f.x, f.y)
  if (f.z === 1) return { objectPosition }
  return {
    objectPosition,
    transform: `scale(${f.z})`,
    transformOrigin: objectPosition,
  }
}

/** Legacy helper — the object-position string on its own. */
export function positionFor(positions: unknown, url: string | undefined): string {
  const f = framingFor(positions, url)
  return formatPosition(f.x, f.y)
}

/**
 * Total pan range in pixels on each axis, given the natural image size, the
 * frame it's covering, and the zoom. This is Z·R − F from the derivation above.
 *
 * Returns zeroes when dimensions aren't known yet, which reads as "pinned" and
 * keeps the drag handler from dividing by zero.
 */
export function coverOverflow(
  naturalW: number,
  naturalH: number,
  frameW: number,
  frameH: number,
  zoom = 1,
): { overflowX: number; overflowY: number } {
  if (!naturalW || !naturalH || !frameW || !frameH) {
    return { overflowX: 0, overflowY: 0 }
  }
  // `cover` scales by whichever axis needs the most magnification
  const base = Math.max(frameW / naturalW, frameH / naturalH)
  const scale = base * clamp(zoom, MIN_ZOOM, MAX_ZOOM)
  const travelX = naturalW * scale - frameW
  const travelY = naturalH * scale - frameH
  return {
    // Sub-pixel travel isn't draggable; treat it as pinned.
    overflowX: travelX < 1 ? 0 : travelX,
    overflowY: travelY < 1 ? 0 : travelY,
  }
}

/**
 * Convert a drag gesture into a new focal point.
 *
 * Percentages are inverted relative to the drag: 0% shows the image's left
 * edge, so dragging the image right (positive dx) reveals more of the left
 * side, which is a *lower* percentage.
 */
export function dragToPosition(
  start: { x: number; y: number },
  dx: number,
  dy: number,
  overflowX: number,
  overflowY: number,
): { x: number; y: number } {
  const x = overflowX > 0 ? clamp(start.x - (dx / overflowX) * 100) : start.x
  const y = overflowY > 0 ? clamp(start.y - (dy / overflowY) * 100) : start.y
  return { x, y }
}

/**
 * The React Native equivalent. expo-image's `contentPosition` is the
 * object-position analogue; the zoom rides on a style transform, and the
 * caller must clip it with an `overflow: 'hidden'` wrapper.
 *
 * transformOrigin is a real RN style prop on modern React Native, so the
 * "zoom about the focal point" behaviour matches the web exactly.
 */
export function nativeFrameStyle(positions: unknown, url: string | undefined): {
  contentPosition: { left: string; top: string }
  imageStyle: { transform?: { scale: number }[]; transformOrigin?: string }
} {
  const f = framingFor(positions, url)
  const contentPosition = { left: `${f.x}%`, top: `${f.y}%` }
  if (f.z === 1) return { contentPosition, imageStyle: {} }
  return {
    contentPosition,
    imageStyle: {
      transform: [{ scale: f.z }],
      transformOrigin: `${f.x}% ${f.y}%`,
    },
  }
}

/** Kept for call sites that only need the focal point. */
export function contentPositionFor(
  positions: unknown,
  url: string | undefined,
): { left: string; top: string } {
  const f = framingFor(positions, url)
  return { left: `${f.x}%`, top: `${f.y}%` }
}
