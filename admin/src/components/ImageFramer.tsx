import { useCallback, useEffect, useRef, useState } from 'react'
import { Move, Check, RotateCcw } from 'lucide-react'
import {
  CENTER, coverOverflow, dragToPosition, formatPosition, parsePosition,
} from '../lib/imagePosition'

interface Props {
  url: string
  /** Current stored value, e.g. "50% 30%". */
  value: string
  /** Fired when the user commits a new framing. */
  onChange: (next: string) => void | Promise<void>
  saving?: boolean
  className?: string
}

/**
 * Facebook-cover-style repositioning: drag the photo inside a fixed frame to
 * choose which part stays visible when it's cropped.
 *
 * Only the axis that actually overflows can move — a photo the same shape as
 * the frame has no slack and stays put, which is why the hint text is derived
 * from the measured overflow rather than assumed.
 */
export default function ImageFramer({ url, value, onChange, saving, className = '' }: Props) {
  const frameRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)

  const [pos, setPos] = useState(() => parsePosition(value))
  const [dragging, setDragging] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [overflow, setOverflow] = useState({ overflowX: 0, overflowY: 0 })

  // Drag origin, held in a ref so the move handler isn't re-created per pixel
  const origin = useRef<{ px: number; py: number; x: number; y: number } | null>(null)

  // Reset when the photo or the stored value changes underneath us
  useEffect(() => {
    setPos(parsePosition(value))
    setDirty(false)
  }, [url, value])

  const measure = useCallback(() => {
    const frame = frameRef.current
    const img = imgRef.current
    if (!frame || !img) return
    setOverflow(coverOverflow(
      img.naturalWidth, img.naturalHeight,
      frame.clientWidth, frame.clientHeight,
    ))
  }, [])

  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure, url])

  // Listeners live on window so the drag survives the cursor leaving the frame
  useEffect(() => {
    if (!dragging) return

    const onMove = (e: PointerEvent) => {
      const o = origin.current
      if (!o) return
      const next = dragToPosition(
        { x: o.x, y: o.y },
        e.clientX - o.px,
        e.clientY - o.py,
        overflow.overflowX,
        overflow.overflowY,
      )
      setPos(next)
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
  }, [dragging, overflow.overflowX, overflow.overflowY])

  const canDragX = overflow.overflowX > 0
  const canDragY = overflow.overflowY > 0
  const canDrag = canDragX || canDragY

  const start = (e: React.PointerEvent) => {
    if (!canDrag) return
    e.preventDefault()
    origin.current = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y }
    setDragging(true)
  }

  // Keyboard nudge — dragging is mouse-only otherwise, and this panel is
  // used with a trackpad where fine adjustment is fiddly.
  const nudge = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2
    let { x, y } = pos
    if (e.key === 'ArrowLeft'  && canDragX) x = Math.max(0, x - step)
    else if (e.key === 'ArrowRight' && canDragX) x = Math.min(100, x + step)
    else if (e.key === 'ArrowUp'    && canDragY) y = Math.max(0, y - step)
    else if (e.key === 'ArrowDown'  && canDragY) y = Math.min(100, y + step)
    else return
    e.preventDefault()
    setPos({ x, y })
    setDirty(true)
  }

  const commit = () => onChange(formatPosition(pos.x, pos.y))
  const reset = () => { setPos({ x: 50, y: 50 }); setDirty(formatPosition(50, 50) !== value) }

  return (
    <div className={className}>
      <div
        ref={frameRef}
        onPointerDown={start}
        onKeyDown={nudge}
        tabIndex={canDrag ? 0 : -1}
        role="group"
        aria-label="Drag to reposition the photo"
        // 16:9 deliberately, not a fixed height: it's within a couple of
        // percent of both the web detail hero (~1.72:1) and the card's main
        // tile (~1.76:1). A frame of a different shape would let you drag
        // along an axis that has no slack on the real site, so the framing
        // you picked here would silently do nothing there.
        className={`relative aspect-[16/9] w-full overflow-hidden select-none touch-none outline-none ${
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
          style={{ objectPosition: formatPosition(pos.x, pos.y) }}
        />

        {/* Rule-of-thirds guides, only while dragging */}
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
            <Move size={11} />
            Drag to reposition
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 px-2.5 py-2 bg-gray-50 border-b border-gray-100">
        <p className="text-[10px] text-gray-400 flex-1">
          {!canDrag
            ? 'This photo already matches the frame — nothing to reposition.'
            : canDragX && canDragY
              ? 'Drag the photo, or use arrow keys. Shift for bigger steps.'
              : canDragX
                ? 'Drag left and right, or use ← →.'
                : 'Drag up and down, or use ↑ ↓.'}
        </p>

        {dirty && (
          <>
            <button
              type="button"
              onClick={reset}
              disabled={saving}
              className="flex items-center gap-1 text-[11px] font-medium text-gray-500 hover:text-gray-800 px-2 py-1 rounded-md hover:bg-gray-100 disabled:opacity-50"
            >
              <RotateCcw size={11} /> Centre
            </button>
            <button
              type="button"
              onClick={commit}
              disabled={saving}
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

export { CENTER }
