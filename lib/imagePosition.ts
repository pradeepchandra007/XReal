/**
 * Focal points for listing photos.
 *
 * Photos render with `object-fit: cover`, which centre-crops. These helpers
 * store and apply a chosen focal point instead, so the same part of a photo
 * shows on cards, heroes and the app.
 *
 * The stored value is a plain CSS `object-position` string ("50% 30%") so it
 * can be dropped straight into a style attribute with no parsing on the read
 * path — which is the path that runs on every card render.
 */

export const CENTER = '50% 50%'

/** Map of image URL to object-position. */
export type ImagePositions = Record<string, string>

/**
 * The object-position for one image. Accepts whatever came back from the
 * database, including null/undefined/malformed, and always yields something
 * usable — a card must never fail to render because of framing data.
 */
export function positionFor(positions: unknown, url: string | undefined): string {
  if (!url || !positions || typeof positions !== 'object') return CENTER
  const value = (positions as Record<string, unknown>)[url]
  return typeof value === 'string' && value.trim() ? value : CENTER
}

/** Parse "50% 30%" back into numbers, for seeding the drag UI. */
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

/** object-position percentages are only meaningful within 0–100. */
export function clamp(n: number): number {
  return Math.min(100, Math.max(0, n))
}

function round(n: number): number {
  // One decimal is finer than anyone can drag and keeps the stored JSON small.
  return Math.round(n * 10) / 10
}

/**
 * Convert a drag gesture into a new focal point.
 *
 * The subtlety: with `object-fit: cover` only the overflowing axis can move.
 * A photo wider than its frame slides horizontally but has no vertical slack,
 * so dragging up and down must do nothing rather than jump. `overflowX` and
 * `overflowY` are the hidden pixels on each axis; when one is 0 that axis is
 * pinned.
 *
 * Percentages are inverted relative to the drag: object-position 0% shows the
 * image's left edge, so dragging the image right (positive dx) reveals more of
 * the left side, which is a *lower* percentage.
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
 * Hidden pixels on each axis when `natural` is covered into `frame`.
 * Returns zeroes when dimensions aren't known yet.
 */
export function coverOverflow(
  naturalW: number,
  naturalH: number,
  frameW: number,
  frameH: number,
): { overflowX: number; overflowY: number } {
  if (!naturalW || !naturalH || !frameW || !frameH) {
    return { overflowX: 0, overflowY: 0 }
  }
  // cover scales by whichever axis needs the most magnification
  const scale = Math.max(frameW / naturalW, frameH / naturalH)
  const renderedW = naturalW * scale
  const renderedH = naturalH * scale
  return {
    // Sub-pixel overflow isn't draggable; treat it as pinned.
    overflowX: Math.max(0, renderedW - frameW) < 1 ? 0 : renderedW - frameW,
    overflowY: Math.max(0, renderedH - frameH) < 1 ? 0 : renderedH - frameH,
  }
}

/**
 * expo-image's `contentPosition` equivalent of a CSS object-position string.
 *
 * The web stores "50% 30%"; expo-image wants { left: '50%', top: '30%' }.
 * Percentage semantics match CSS, so the two render the same crop.
 */
export function contentPositionFor(
  positions: unknown,
  url: string | undefined,
): { left: string; top: string } {
  const { x, y } = parsePosition(positionFor(positions, url))
  return { left: `${x}%`, top: `${y}%` }
}
