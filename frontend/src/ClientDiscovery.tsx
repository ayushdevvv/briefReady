import { FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, CheckCircle2, Clock3, LockKeyhole, MessageCircle, Send, ShieldCheck } from 'lucide-react'
import { api } from './api'
import type { PublicDiscoverySession } from './types'
import './client-discovery.css'

type Props = { projectId: string; token: string }

function formatExpiry(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Limited time access' : `Link expires ${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} at ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
}

export default function ClientDiscovery({ projectId, token }: Props) {
  const [session, setSession] = useState<PublicDiscoverySession | null>(null)
  const [answer, setAnswer] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const conversationRef = useRef<HTMLDivElement | null>(null)

  const load = async () => {
    setLoading(true)
    setError('')
    try { setSession(await api.getPublicDiscovery(projectId, token)) }
    catch (err) { setSession(null); setError(err instanceof Error ? err.message : 'This link could not be opened.') }
    finally { setLoading(false) }
  }

  useEffect(() => { void load() }, [projectId, token])
  useEffect(() => { conversationRef.current?.scrollTo({ top: conversationRef.current.scrollHeight, behavior: 'smooth' }) }, [session?.messages.length])

  const progress = useMemo(() => {
    if (!session) return 0
    return session.progress.total_open > 0 ? Math.min(100, Math.round((session.progress.asked / session.progress.total_open) * 100)) : session.completed ? 100 : 0
  }, [session])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (answer.trim().length < 5 || sending || session?.completed) return
    setSending(true)
    setSent(false)
    setError('')
    try {
      const result = await api.submitPublicDiscoveryAnswer(projectId, token, answer.trim())
      setAnswer('')
      setSession(result)
      setSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your response could not be sent. Please try again.')
    } finally { setSending(false) }
  }

  if (loading) return <div className="discovery-page"><div className="discovery-loading"><span className="discovery-spinner"/><strong>Opening your project conversation</strong><span>Please wait a moment.</span></div></div>
  if (error && !session) return <div className="discovery-page"><div className="discovery-card discovery-unavailable"><div className="discovery-brand-mark">B</div><h1>This conversation is unavailable</h1><p>{error}</p><button onClick={() => void load()}>Try again</button></div></div>
  if (!session) return null

  return <div className="discovery-page">
    <header className="discovery-topbar"><div className="discovery-brand"><span className="discovery-brand-mark">B</span><span>BriefReady</span></div><span className="discovery-private"><LockKeyhole size={13}/> Private client conversation</span></header>
    <main className="discovery-main">
      <section className="discovery-intro"><span className="discovery-eyebrow">PROJECT CLARIFICATION</span><h1>Let's make sure we're aligned.</h1><p>{session.client_label ? `A few focused questions about ${session.project_name} will help the team understand exactly what you expect.` : `A few focused questions about ${session.project_name} will help clarify the project.`}</p><div className="discovery-progress"><div><span>Conversation progress</span><strong>{session.progress.asked} decisions explored</strong></div><div className="discovery-progress-track"><i style={{ width: `${progress}%` }}/></div></div></section>
      <section className="discovery-card discovery-conversation-card">
        <div className="discovery-conversation-head"><div><span className="discovery-eyebrow">YOUR CONVERSATION</span><h2>{session.project_name}</h2></div><span className="discovery-expiry"><Clock3 size={13}/>{formatExpiry(session.expires_at)}</span></div>
        <div className="discovery-messages" ref={conversationRef}>
          {session.messages.map((message) => <div key={message.id} className={`discovery-message ${message.role === 'client' ? 'message-client' : 'message-assistant'}`}><div className="discovery-message-avatar">{message.role === 'client' ? 'Y' : <MessageCircle size={15}/>}</div><div className="discovery-message-body"><span>{message.role === 'client' ? 'Your response' : 'Project team'}</span><p>{message.content}</p></div></div>)}
        </div>
        {session.flags.length > 0 && <div className="discovery-review-note"><ShieldCheck size={15}/><div><strong>Some answers may need a little review.</strong><p>The project team will check your responses for consistency before updating the agreed project details.</p></div></div>}
        {session.completed ? <div className="discovery-complete"><CheckCircle2 size={22}/><div><strong>You're all set. Thank you.</strong><p>Your responses have been sent to the project team. They will review them before making any changes to the agreed scope.</p></div></div> : <form className="discovery-answer-form" onSubmit={submit}><label htmlFor="discovery-answer">Your answer</label><textarea id="discovery-answer" value={answer} onChange={(event) => setAnswer(event.target.value)} rows={3} minLength={5} maxLength={6000} placeholder="Share the details or preference that best describes what you need…"/><div className="discovery-answer-actions"><span>Your response will be reviewed by the project team.</span><button type="submit" disabled={sending || answer.trim().length < 5}>{sending ? <><span className="discovery-button-spinner"/> Sending</> : <>Send answer <ArrowRight size={15}/></>}</button></div></form>}
        {sent && <div className="discovery-sent-note" role="status"><CheckCircle2 size={14}/> Your response has been recorded.</div>}
        {error && <div className="discovery-error" role="alert">{error}</div>}
      </section>
      <footer className="discovery-footer"><ShieldCheck size={14}/> Your responses are used only to clarify this project. Nothing changes in the agreed scope until the project owner reviews and approves it.</footer>
    </main>
  </div>
}
