import { useEffect, useState } from 'react'
import { Mail, Phone, MapPin, Send } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { isValidPhone, PHONE_ERROR, readLocalPhones, rememberLocalPhone, fetchAccountPhones } from '../lib/phone'
import { useAuth } from '../context/AuthContext'

export default function Contact() {
  const { user } = useAuth()
  const [form, setForm] = useState({ name: '', phone: '', subject: '', message: '' })
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [recentPhones, setRecentPhones] = useState<string[]>([])

  // Signed-in users see only their own account's numbers; signed-out visitors
  // see this device's history. Never mixed — on a shared device that would show
  // one person their predecessor's number.
  useEffect(() => {
    let cancelled = false
    if (!user) { setRecentPhones(readLocalPhones().slice(0, 3)); return }
    fetchAccountPhones(user.id).then(phones => { if (!cancelled) setRecentPhones(phones) })
    return () => { cancelled = true }
  }, [user])

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim() || !form.phone.trim() || !form.message.trim()) {
      setError('Please fill in all required fields.')
      return
    }
    if (!isValidPhone(form.phone)) {
      setError(PHONE_ERROR)
      return
    }
    setSending(true)
    setError('')
    const phone = form.phone.trim()
    const { error: err } = await supabase.from('contact_messages').insert({
      name: form.name.trim(),
      phone,
      subject: form.subject.trim(),
      message: form.message.trim(),
    })
    setSending(false)
    if (err) { setError('Something went wrong. Please try calling us directly.'); return }
    if (!user) rememberLocalPhone(phone)
    setRecentPhones(prev => [phone, ...prev.filter(p => p !== phone)].slice(0, 3))
    setSent(true)
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-12">
      <div className="text-center mb-12">
        <h1 className="text-3xl font-bold text-body mb-2">Contact Us</h1>
        <p className="text-secondary">Have a question or need help? We'd love to hear from you.</p>
      </div>

      <div className="grid md:grid-cols-2 gap-10">
        {/* Info */}
        <div className="space-y-6">
          <div>
            <h2 className="text-lg font-semibold text-body mb-4">Get in touch</h2>
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                  <Mail size={16} className="text-primary" />
                </div>
                <div>
                  <div className="text-sm font-medium text-body">Email</div>
                  <a href="mailto:support@sonthillu.com" className="text-sm text-primary hover:underline">support@sonthillu.com</a>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                  <Phone size={16} className="text-primary" />
                </div>
                <div>
                  <div className="text-sm font-medium text-body">Phone</div>
                  <a href="tel:+919642798955" className="text-sm text-secondary hover:text-primary">+91 96427 98955</a>
                  <div className="text-xs text-muted mt-0.5">Mon–Sat, 9am–6pm IST</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                  <MapPin size={16} className="text-primary" />
                </div>
                <div>
                  <div className="text-sm font-medium text-body">Office</div>
                  <div className="text-sm text-secondary">Hyderabad, Telangana, India</div>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-primary/5 border border-primary/20 p-5">
            <div className="font-semibold text-body mb-1">Support hours</div>
            <div className="text-sm text-secondary space-y-1">
              <div className="flex justify-between"><span>Monday – Friday</span><span>9:00 AM – 6:00 PM IST</span></div>
              <div className="flex justify-between"><span>Saturday</span><span>10:00 AM – 4:00 PM IST</span></div>
              <div className="flex justify-between"><span>Sunday</span><span>Closed</span></div>
            </div>
          </div>
        </div>

        {/* Form */}
        <div>
          {sent ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 bg-primary/5 rounded-2xl border border-primary/20">
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                <Send size={24} className="text-primary" />
              </div>
              <h3 className="text-lg font-bold text-body mb-2">Message sent!</h3>
              <p className="text-secondary text-sm">Thanks for reaching out. We'll get back to you within 1–2 business days.</p>
              <button onClick={() => { setSent(false); setForm({ name: '', phone: '', subject: '', message: '' }) }}
                className="mt-5 text-sm text-primary hover:underline">Send another message</button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-body mb-1.5">Name <span className="text-red-500">*</span></label>
                  <input value={form.name} onChange={e => set('name', e.target.value)}
                    placeholder="Your name"
                    className="w-full px-3 py-2.5 rounded-xl border border-border bg-white text-body text-sm focus:outline-none focus:border-primary transition-colors" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-body mb-1.5">Mobile Number <span className="text-red-500">*</span></label>
                  <input type="tel" inputMode="numeric" maxLength={15} value={form.phone} onChange={e => set('phone', e.target.value)}
                    placeholder="98765 43210"
                    className="w-full px-3 py-2.5 rounded-xl border border-border bg-white text-body text-sm focus:outline-none focus:border-primary transition-colors" />
                  {recentPhones.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {recentPhones.map(p => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => set('phone', p)}
                          className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                            form.phone === p
                              ? 'bg-primary/10 border-primary text-primaryDk font-semibold'
                              : 'border-border text-secondary hover:border-primary/40 hover:text-body'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-body mb-1.5">Subject</label>
                <input value={form.subject} onChange={e => set('subject', e.target.value)}
                  placeholder="How can we help?"
                  className="w-full px-3 py-2.5 rounded-xl border border-border bg-white text-body text-sm focus:outline-none focus:border-primary transition-colors" />
              </div>
              <div>
                <label className="block text-sm font-medium text-body mb-1.5">Message <span className="text-red-500">*</span></label>
                <textarea value={form.message} onChange={e => set('message', e.target.value)}
                  rows={5} placeholder="Tell us more..."
                  className="w-full px-3 py-2.5 rounded-xl border border-border bg-white text-body text-sm focus:outline-none focus:border-primary transition-colors resize-none" />
              </div>

              {error && <p className="text-red-500 text-sm">{error}</p>}

              <button type="submit" disabled={sending}
                className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primaryDk text-white font-semibold py-3 rounded-xl transition-colors disabled:opacity-60">
                {sending ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Send size={15} />}
                {sending ? 'Sending…' : 'Send message'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
