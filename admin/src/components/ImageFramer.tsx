import { useCallback, useEffect, useRef, useState } from 'react'
import { Move, Check, RotateCcw, ZoomIn } from 'lucide-react'
import {
  CENTER, MAX_ZOOM, MIN_ZOOM, clamp, coverOverflow, dragToPosition,
  formatPosition, framingFor, isDefault, toStored,
} from '../lib/imagePosition'
import type { Framing } from '../lib/imagePosition'

interface Props {
  url: string
  /** Whatever is stored for this image — object, legacy string, or nothing. */
  stored: unknown
  /** Fired when the user commits a new framing. */
  onChange: (next: Framing) => void | Promise<void>
  saving?: boolean
  className?: string
}

/**
 * Facebook-cover-style repositioning: drag the photo to choose its focal
 * point, zoom to crop in.
 *
 * Zoom is what makes dragging feel like anything. Without it, panning is
 * limited to the overflow `object-fit: cover` happens to produce, which is
 * near zero when a photo is a similar shape to its frame.
 */
export default function ImageFramer({ url, stored, onChange, saving, className = '' }: Props) {
  const frameRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)

  const [f, setF] = useState<Framing>(() => framingFor({ [url]: stored }, url))
  const [dragging, setDragging] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [natural, setNatural] = useState({ w: 0, h: 0 })
  const [frame, setFrame] = useState({ w: 0, h: 0 })

  // Drag origin, in a ref so the move handler isn't rebuilt every pixel
  const origin = useRef<{ px: number; py: number; x: number; y: number } | null>(null)

  // Reset when the photo or the stored value changes underneath us
  useEffect(() => {
    setF(framingFor({ [url]: stored }, url))
    setDirty(false)
  }, [url, stored])

  const measure = useCallback(() => {
    const el = frameRef.current
    const img = imgRef.current
    if (!el || !img) return
    setFrame({ w: el.clientWidth, h: el.clientHeight })
    setNatural({ w: img.naturalWidth, h: img.naturalHeight })
  }, [])

  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure, url])

  // Pan range depends on zoom, so it has to be recomputed as the slider moves
  const { overflowX, overflowY } = coverOverflow(natural.w, natural.h, frame.w, frame.h, f.z)

  // Listeners on window so the drag survives the cursor leaving the frame
  useEffect(() => {
    if (!dragging) return

    const onMove = (e: PointerEvent) => {
      const o = origin.current
      if (!o) return
      const next = dragToPosition(
        { x: o.x, y: o.y }, e.clientX - o.px, e.clientY - o.py, overflowX, overflowY,
      )
      setF(prev => ({ ...prev, ...next }))
      setDirty(true)
    }
    const onUp = () => { setDragging(false); origin.current = null }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [dragging, overflowX, overflowY])

  const canDragX = overflowX > 0
  const canDragY = overflowY > 0
  const canDrag = canDragX || canDragY

  const start = (e: React.PointerEvent) => {
    if (!canDrag) return
    e.preventDefault()
    origin.current = { px: e.clientX, py: e.clientY, x: f.x, y: f.y }
    setDragging(true)
  }

  const setZoom = (z: number) => {
    setF(prev => ({ ...prev, z: clamp(z, MIN_ZOOM, MAX_ZOOM) }))
    setDirty(true)
  }

  // Trackpad/wheel zoom, the gesture people reach for first on an image editor
  const onWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) < 4) return
    e.preventDefault()
    setZoom(f.z - e.deltaY * 0.002)
  }

  const nudge = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2
    let { x, y } = f
    if (e.key === 'ArrowLeft'  && canDragX) x = clamp(x - step)
    else if (e.key === 'ArrowRight' && canDragX) x = clamp(x + step)
    else if (e.key === 'ArrowUp'    && canDragY) y = clamp(y - step)
    else if (e.key === 'ArrowDown'  && canDragY) y = clamp(y + step)
    else if (e.key === '+' || e.key === '=') return setZoom(f.z + 0.1)
    else if (e.key === '-' || e.key === '_') return setZoom(f.z - 0.1)
    else return
    e.preventDefault()
    setF(prev => ({ ...prev, x, y }))
    setDirty(true)
  }

  const commit = () => onChange(toStored(f))
  const reset = () => { setF({ x: 50, y: 50, z: 1 }); setDirty(true) }

  const objectPosition = formatPosition(f.x, f.y)

  return (
    <div className={className}>
      <div
        ref={frameRef}
        onPointerDown={start}
        onKeyDown={nudge}
        onWheel={onWheel}
        tabIndex={0}
        role="group"
        aria-label="Drag to reposition the photo"
        // 16:9 matches the web detail hero (~1.72:1) and the card's main tile
        // (~1.76:1) closely enough that what you set here is what ships.
        className={`relative aspect-[16/9] w-full overflow-hidden select-none touch-none outline-none bg-gray-900 ${
          canDrag ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
        } focus-visible:ring-2 focus-visible:ring-[#3ECF8E] focus-visible:ring-inset`}
      >
        <img
          ref={imgRef}
          src={url}
          alt=""
          onLoad={measure}
          draggable={false}
          className="w-full h-full object-cover pointer-events-none"
          style={{
            objectPosition,
            // Anchoring the scale to the focal point keeps the part you chose
            // still while zooming — and is what lets a pinned axis pan at all.
            ...(f.z === 1 ? {} : { transform: `scale(${f.z})`, transformOrigin: objectPosition }),
          }}
        />

        {dragging && (
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/40" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/40" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/40" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/40" />
          </div>
        )}

        {canDrag && !dragging && (
          <span className="absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/55 text-white text-[11px] font-medium px-2.5 py-1 rounded-full pointer-events-none">
            <Move size={11} /> Drag to reposition
          </span>
        )}
      </div>

      <div className="flex items-center gap-3 px-2.5 py-2 bg-gray-50 border-b border-gray-100">
        <div className="flex items-center gap-1.5 shrink-0">
          <ZoomIn size={12} className="text-gray-400" />
          <input
            type="range"
            min={MIN_ZOOM} max={MAX_ZOOM} step={0.05}
            value={f.z}
            onChange={e => setZoom(Number(e.target.value))}
            aria-label="Zoom"
            className="w-28 accent-[#3ECF8E] cursor-pointer"
          />
          <span className="text-[10px] text-gray-500 tabular-nums w-8">{f.z.toFixed(2)}×</span>
        </div>

        <p className="text-[10px] text-gray-400 flex-1">
          {!canDrag
            ? 'Zoom in to pan this photo — at 1× it already fits the frame.'
            : 'Drag the photo, or use arrow keys. + and − zoom.'}
        </p>

        {dirty && (
          <>
            <button
              type="button" onClick={reset} disabled={saving}
              className="flex items-center gap-1 text-[11px] font-medium text-gray-500 hover:text-gray-800 px-2 py-1 rounded-md hover:bg-gray-100 disabled:opacity-50"
            >
              <RotateCcw size={11} /> Reset
            </button>
            <button
              type="button" onClick={commit} disabled={saving}
              className="flex items-center gap-1 text-[11px] font-semibold text-white bg-[#3ECF8E] hover:bg-[#37b87e] px-2.5 py-1 rounded-md disabled:opacity-60"
            >
              <Check size={11} /> {saving ? 'Saving…' : 'Save framing'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

export { CENTER, isDefault }
