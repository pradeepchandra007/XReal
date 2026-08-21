import { useEffect, useRef, useState } from 'react'
import { Share2, Check, Link2, Mail, MessageCircle, Send } from 'lucide-react'
import WhatsAppIcon from './WhatsAppIcon'

interface Props {
  url: string
  title: string
  /** Longer text used by the native sheet and messaging apps. */
  text: string
  className?: string
}

/**
 * Share control with our own menu as the fallback.
 *
 * `navigator.share` is only defined in a secure context, and an IP-address
 * deployment over plain HTTP isn't one — localhost is specially exempted,
 * which is why this looks fine in dev and degrades in production. Rather than
 * dropping to a window.prompt there, we render a menu of direct share links,
 * which work on any origin.
 */
export default function ShareMenu({ url, title, text, className = '' }: Props) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  /**
   * Copy, with a fallback for insecure origins.
   *
   * navigator.clipboard is gated the same way as navigator.share, so plain
   * HTTP needs the deprecated execCommand path. It's ugly but it's the only
   * thing that works there, and it degrades to selecting the text.
   */
  const copy = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url)
      } else {
        const ta = document.createElement('textarea')
        ta.value = url
        // Keep it off-screen but still selectable — display:none can't be copied
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      setCopied(true)
      setTimeout(() => { setCopied(false); setOpen(false) }, 1200)
    } catch {
      setOpen(false)
    }
  }

  const openShare = async () => {
    // Native sheet when the browser offers one — it's better than anything we
    // can build, and it's what people expect on a phone.
    if (navigator.share && window.isSecureContext) {
      try {
        await navigator.share({ title, text, url })
        return
      } catch (err) {
        // Dismissing rejects with AbortError. That's a decision, not a failure.
        if ((err as Error)?.name === 'AbortError') return
      }
    }
    setOpen(o => !o)
  }

  const enc = encodeURIComponent
  const links = [
    { label: 'WhatsApp', href: `https://wa.me/?text=${enc(text)}`, icon: <WhatsAppIcon size={15} /> },
    { label: 'Telegram', href: `https://t.me/share/url?url=${enc(url)}&text=${enc(title)}`, icon: <Send size={15} /> },
    { label: 'Email', href: `mailto:?subject=${enc(title)}&body=${enc(text)}`, icon: <Mail size={15} /> },
    { label: 'SMS', href: `sms:?&body=${enc(text)}`, icon: <MessageCircle size={15} /> },
  ]

  return (
    <div ref={wrapRef} className="relative">
      <button
        onClick={openShare}
        title="Share this listing"
        aria-label="Share this listing"
        aria-expanded={open}
        className={`p-3 rounded-xl border transition-colors ${
          copied || open
            ? 'bg-primary/10 border-primary text-primary'
            : 'border-border text-secondary hover:text-body'
        } ${className}`}
      >
        {copied ? <Check size={20} /> : <Share2 size={20} />}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-52 bg-white border border-border rounded-xl shadow-lg overflow-hidden z-50">
          {links.map(l => (
            <a
              key={l.label}
              href={l.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-body hover:bg-surface2 transition-colors"
            >
              <span className="text-secondary">{l.icon}</span>
              {l.label}
            </a>
          ))}
          <button
            onClick={copy}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-body hover:bg-surface2 border-t border-border transition-colors"
          >
            <span className="text-secondary">{copied ? <Check size={15} /> : <Link2 size={15} />}</span>
            {copied ? 'Link copied' : 'Copy link'}
          </button>
        </div>
      )}
    </div>
  )
}
