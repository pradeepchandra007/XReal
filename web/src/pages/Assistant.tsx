import { useState, useRef, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Send, Sparkles, RotateCcw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import PropertyCard from '../components/PropertyCard'
import type { Property } from '../types'

interface Msg {
  role: 'user' | 'assistant'
  text: string
  /** Listings the assistant looked at for this reply, rendered as cards */
  properties?: Property[]
  /** Ways out of a dead end, sent verbatim when clicked */
  suggestions?: string[]
  error?: boolean
}

const OPENERS = [
  '3 BHK in Kokapet under ₹2 crore',
  'Brand new commercial space for lease',
  'What land do you have near Kompally?',
  'Show me villas in Hyderabad',
]

const GREETING: Msg = {
  role: 'assistant',
  text: "Hi! Tell me what you're looking for — area, budget, type of property — and I'll pull up what we have.",
}

export default function Assistant() {
  const [messages, setMessages] = useState<Msg[]>([GREETING])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const { user } = useAuth()
  const [params] = useSearchParams()

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, busy])

  // A question typed into the home page's Ask AI box arrives as ?q= and is sent
  // straight away, so the handover feels like one continuous action.
  const handedOver = useRef(false)
  useEffect(() => {
    const q = params.get('q')?.trim()
    if (!q || handedOver.current) return
    handedOver.current = true
    send(q)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  const send = async (text: string) => {
    const question = text.trim()
    if (!question || busy) return

    const next = [...messages, { role: 'user' as const, text: question }]
    setMessages(next)
    setInput('')
    setBusy(true)

    try {
      // Only role/text goes up — the cards are a client-side rendering concern
      // and re-sending them would waste tokens on every turn.
      const { data, error } = await supabase.functions.invoke('ai-assistant', {
        body: {
          messages: next
            .filter(m => m.text && !m.error)
            .map(m => ({ role: m.role, content: m.text })),
          // Attribution only — lets a lead created here show up under the
          // signed-in user's inquiries.
          user_id: user?.id ?? null,
        },
      })

      if (error || data?.error) {
        // supabase-js reports any non-2xx as `error` with the body unread, so
        // the real message (429 limit, 503 not configured) is on the response.
        let text = data?.error as string | undefined
        let status: number | undefined

        if (!text && error) {
          const ctx = (error as any).context
          status = ctx?.status
          try { text = JSON.parse(await ctx?.text?.() ?? '{}').error } catch { /* not JSON */ }
          // Surfaced in the console so a misconfigured deploy is diagnosable
          // without guessing — the visitor still sees friendly copy.
          console.error('[ai-assistant]', status ?? '', error)
        }

        if (!text) {
          text = status === 404
            ? 'The assistant isn\'t switched on yet. Please try again later.'
            : "I couldn't reach the assistant. Please try again in a moment."
        }

        setMessages([...next, { role: 'assistant', text, error: true }])
      } else {
        setMessages([...next, {
          role: 'assistant',
          text: data.text || 'Here\'s what I found.',
          properties: (data.properties ?? []) as Property[],
          suggestions: (data.suggestions ?? []) as string[],
        }])
      }
    } catch {
      setMessages([...next, {
        role: 'assistant',
        text: "I couldn't reach the assistant. Please try again in a moment.",
        error: true,
      }])
    } finally {
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 pt-5 pb-32">
      <div className="flex items-center justify-between gap-4 mb-4">
        <div>
          <h1 className="text-2xl font-bold text-body flex items-center gap-2">
            <Sparkles size={20} className="text-primary" />
            AI Search
          </h1>
          <p className="text-secondary text-xs mt-0.5">
            Ask in your own words — it searches live listings, so nothing here is made up.
          </p>
        </div>
        {messages.length > 1 && (
          <button
            onClick={() => setMessages([GREETING])}
            className="flex items-center gap-1.5 text-xs text-secondary hover:text-body shrink-0"
          >
            <RotateCcw size={13} /> New chat
          </button>
        )}
      </div>

      <div className="space-y-4">
        {messages.map((m, i) => (
          <div key={i}>
            <div className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-primary text-white rounded-br-sm'
                    : m.error
                      ? 'bg-amber-50 text-amber-800 border border-amber-200 rounded-bl-sm'
                      : 'bg-white text-body border border-border rounded-bl-sm'
                }`}
              >
                {m.text}
              </div>
            </div>

            {/* Offered when a search came back empty — one tap re-asks with a
                looser filter instead of making the user rephrase. */}
            {!!m.suggestions?.length && i === messages.length - 1 && !busy && (
              <div className="flex flex-wrap gap-2 mt-2.5">
                {m.suggestions.map(sg => (
                  <button
                    key={sg}
                    onClick={() => send(sg)}
                    className="text-xs bg-white border border-primary/30 text-primaryDk hover:bg-primary/5 rounded-full px-3 py-1.5 font-medium transition-colors"
                  >
                    {sg}
                  </button>
                ))}
              </div>
            )}

            {/* Real listings, same card as everywhere else — so saving and
                navigation behave identically inside the chat. */}
            {!!m.properties?.length && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-3">
                {m.properties.map(p => <PropertyCard key={p.id} property={p} />)}
              </div>
            )}
          </div>
        ))}

        {busy && (
          <div className="flex justify-start">
            <div className="bg-white border border-border rounded-2xl rounded-bl-sm px-4 py-3 flex gap-1.5">
              {[0, 1, 2].map(i => (
                <div
                  key={i}
                  className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce"
                  style={{ animationDelay: `${i * 0.15}s` }}
                />
              ))}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Openers, only before the first question */}
      {messages.length === 1 && (
        <div className="flex flex-wrap gap-2 mt-5">
          {OPENERS.map(o => (
            <button
              key={o}
              onClick={() => send(o)}
              className="text-xs bg-white border border-border hover:border-primary/40 hover:text-body text-secondary rounded-full px-3 py-1.5 transition-colors"
            >
              {o}
            </button>
          ))}
        </div>
      )}

      {/* Composer — fixed so the conversation scrolls under it */}
      <div className="fixed bottom-0 inset-x-0 bg-gradient-to-t from-bg via-bg to-transparent pt-6 pb-4 md:pb-6">
        <form
          onSubmit={e => { e.preventDefault(); send(input) }}
          className="max-w-4xl mx-auto px-4 flex gap-2"
        >
          <input
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="What are you looking for?"
            className="flex-1"
            autoComplete="off"
          />
          <button
            type="submit"
            disabled={!input.trim() || busy}
            className="bg-primary hover:bg-primaryDk disabled:opacity-40 text-white px-5 rounded-lg font-semibold transition-colors shrink-0 flex items-center gap-2"
          >
            <Send size={16} />
          </button>
        </form>
      </div>
    </div>
  )
}
