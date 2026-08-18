/**
 * Downscale and re-encode listing photos in the browser before upload.
 *
 * Phone cameras produce 3–5 MB JPEGs at 4000px+. Nothing in the UI displays an
 * image wider than about 1200 CSS px, so the extra pixels cost upload time,
 * storage, egress and page-load speed while changing nothing on screen.
 *
 * Runs entirely client-side via canvas — no dependency, no server round trip.
 * On any failure the original File is returned unchanged: a listing that
 * uploads a large photo is a much better outcome than one that can't upload.
 */

/** Longest edge, in pixels, after resize. */
const MAX_EDGE = 1920
/** WebP quality. 0.82 is visually indistinguishable here at a fraction of JPEG size. */
const QUALITY = 0.82
/** Below this, re-encoding tends to add bytes rather than remove them. */
const SKIP_BELOW_BYTES = 200 * 1024

export interface ResizeResult {
  file: File
  /** True when the returned file is the untouched original. */
  skipped: boolean
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      // Revoking immediately would race the decode on some browsers, so do it
      // once the bitmap is definitely in hand.
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not decode image'))
    }
    img.src = url
  })
}

/** Scale factor that fits the image inside MAX_EDGE, never upscaling. */
export function scaleFor(width: number, height: number, maxEdge = MAX_EDGE): number {
  const longest = Math.max(width, height)
  return longest <= maxEdge ? 1 : maxEdge / longest
}

export async function resizeImage(file: File): Promise<ResizeResult> {
  // GIFs would lose animation, SVGs are already tiny and vector — leave both.
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') {
    return { file, skipped: true }
  }
  if (file.size < SKIP_BELOW_BYTES) return { file, skipped: true }

  try {
    const img = await loadImage(file)
    const scale = scaleFor(img.naturalWidth, img.naturalHeight)

    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)

    const ctx = canvas.getContext('2d')
    if (!ctx) return { file, skipped: true }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

    const blob = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, 'image/webp', QUALITY)
    )
    // Older Safari returns null for unsupported types rather than throwing.
    if (!blob) return { file, skipped: true }

    // A already-optimised upload can come out larger after re-encoding. Keep
    // whichever is actually smaller.
    if (blob.size >= file.size) return { file, skipped: true }

    const name = file.name.replace(/\.[^.]+$/, '') + '.webp'
    return {
      file: new File([blob], name, { type: 'image/webp', lastModified: Date.now() }),
      skipped: false,
    }
  } catch {
    return { file, skipped: true }
  }
}

/** Resize a batch, preserving order. */
export async function resizeAll(files: File[]): Promise<File[]> {
  const out = await Promise.all(files.map(f => resizeImage(f)))
  return out.map(r => r.file)
}
