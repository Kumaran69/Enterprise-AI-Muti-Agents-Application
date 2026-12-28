import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, session, streamTask, type Task } from '../api'
import { Icon, Md, StatusChip } from '../ui'

const dot: Record<string, string> = { supervisor: 'bg-violet-500', research: 'bg-emerald-500', data_analyst: 'bg-amber-400', report: 'bg-sky-500', email: 'bg-pink-500', verification: 'bg-orange-500', answer: 'bg-indigo-400', human: 'bg-teal-400', system: 'bg-red-500' }
const agentName = (a: string) => a.replace('_', ' ')
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening' }

type Example = [icon: string, title: string, text: string]
const examples = (role?: string): Example[] => {
  const base: Example[] = [['docs', 'Company policy', 'How many days of annual leave do employees get?'], ['pulse', 'Analyze data', 'Analyze the monthly sales report and prepare a summary of the top-performing products'], ['mail', 'Draft an email', 'Draft an email to ravi@example.com about the Friday meeting'], ['shield', 'Refunds and support', 'What is the refund window and who approves large refunds?']]
  if (role === 'employee') return base
  return [...base.slice(0, 2), ['db', 'Customer records', 'List all customers'], ['check', 'Needs approval', 'Update customer 2 status to active'], ['lock', 'Managers only', 'What is the salary range for Software Engineer L2?'], base[2]]
}

const Message = memo(function Message({ t, selected, onSelect }: { t: Task; selected: boolean; onSelect: (id: number) => void }) {
  const running = t.status === 'running'
  const [copied, setCopied] = useState(false)
  const agents = useMemo(() => [...new Set((t.logs ?? []).map(l => l.agent).filter(a => a !== 'system'))], [t.logs])
  return (
    <div className="space-y-4 fade-in">
      <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md px-4 py-3 text-[14px] leading-relaxed text-white shadow-lg" style={{ background: 'linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 58%, var(--accent2)))', boxShadow: '0 10px 28px -14px var(--accent)' }}>{t.query}</div>
      <div className="flex gap-3.5">
        <div className="grad-bg mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-xl text-white shadow-md"><Icon n="spark" size={16} /></div>
        <div onClick={() => onSelect(t.id)} className={`card card-pad min-w-0 flex-1 cursor-pointer transition ${selected ? 'ring-accent !border-accent/60' : 'hover:border-line'}`}>
          {running ? (t.partial ? <Md streaming>{t.partial}</Md> : <div className="flex items-center gap-3 text-sm text-mute"><span className="dots"><span /><span /><span /></span>{t.logs?.length ? `${agentName(t.logs.at(-1)!.agent)} agent is working…` : 'Starting agents…'}</div>)
            : <Md>{t.answer || '_No answer was produced._'}</Md>}
          {t.status === 'awaiting_approval' && <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-500"><Icon n="clock" size={15} className="mt-px shrink-0" /><span><b>Waiting for approval.</b> A manager or admin can approve this on the Approvals page. Nothing has been changed yet.</span></div>}
          {!!t.citations?.length && <div className="mt-5 border-t border-line pt-3.5"><div className="eyebrow mb-2.5">Sources</div>
            <div className="grid gap-2 xl:grid-cols-2 2xl:grid-cols-2">{t.citations.map(c => <details key={c.n} className="group rounded-xl border border-line bg-surface2/50 px-3 py-2 text-xs transition open:xl:col-span-2 open:bg-surface2"><summary className="flex cursor-pointer list-none items-center gap-2 text-ink"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-accent/15 text-[10px] font-bold text-accent">{c.n}</span><span className="min-w-0 truncate font-medium" title={c.filename}>{c.filename}</span><span className="shrink-0 text-mute">· {c.location}</span></summary><p className="mt-2 whitespace-pre-wrap leading-relaxed text-mute">{c.snippet}</p></details>)}</div></div>}
          {!running && <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-mute">
            <StatusChip s={t.status} />{agents.map(a => <span key={a} className="chip border-line bg-surface2 capitalize text-mute"><span className={`h-1.5 w-1.5 rounded-full ${dot[a] ?? 'bg-slate-500'}`} />{agentName(a)}</span>)}
            {t.latency_ms > 0 && <span className="tnum">{(t.latency_ms / 1000).toFixed(1)}s</span>}
            <button className="ml-auto flex items-center gap-1.5 rounded-lg px-2 py-1 transition hover:bg-surface2 hover:text-ink" onClick={e => { e.stopPropagation(); navigator.clipboard?.writeText(t.answer).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }) }}><Icon n={copied ? 'check' : 'copy'} size={13} />{copied ? 'Copied' : 'Copy'}</button></div>}
        </div>
      </div>
    </div>
  )
})

export default function Chat() {
  const role = session.get()?.role
  const [tasks, setTasks] = useState<Task[]>([])
  const [conv, setConv] = useState<string | null>(null)
  const [sel, setSel] = useState<number | null>(null)
  const [q, setQ] = useState(''), [err, setErr] = useState('')
  const [history, setHistory] = useState<Pick<Task, 'id' | 'conversation_id' | 'query'>[]>([])
  const [trace, setTrace] = useState(true), [hist, setHist] = useState(false)
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null)
  const loadHistory = useCallback(() => api<typeof history>('/tasks').then(setHistory).catch(() => {}), [])
  useEffect(() => { loadHistory() }, [loadHistory])

  const running = tasks.filter(t => t.status === 'running').map(t => t.id).join(',')
  useEffect(() => {
    if (!running) return
    const ac = new AbortController()
    running.split(',').forEach(id => streamTask(+id, f => setTasks(cur => cur.map(t => t.id === f.id ? f : t)), ac.signal))
    return () => ac.abort()
  }, [running])

  const polling = tasks.some(t => t.status === 'awaiting_approval')
  useEffect(() => {
    if (!polling) return
    const id = setInterval(async () => {
      if (document.hidden) return
      const waiting = tasks.filter(t => t.status === 'awaiting_approval')
      const fresh = await Promise.all(waiting.map(t => api<Task>(`/tasks/${t.id}`).catch(() => t)))
      setTasks(cur => cur.map(t => fresh.find(f => f.id === t.id) ?? t))
    }, 3000)
    return () => clearInterval(id)
  }, [tasks, polling])
  useEffect(() => { if (tasks.length) end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [tasks.length, tasks.at(-1)?.partial?.length])
  useEffect(() => { const b = box.current; if (b) { b.style.height = 'auto'; b.style.height = Math.min(b.scrollHeight, 160) + 'px' } }, [q])

  async function send(text: string) {
    if (!text.trim()) return
    setErr('')
    try {
      const r = await api('/tasks', { method: 'POST', body: JSON.stringify({ query: text, conversation_id: conv }) })
      setQ(''); setConv(r.conversation_id); setSel(r.id)
      const t = await api<Task>(`/tasks/${r.id}`)
      setTasks(cur => [...cur, t]); loadHistory()
    } catch (e) { setErr((e as Error).message) }
  }
  async function open(c: string) {
    const ids = history.filter(t => t.conversation_id === c).map(t => t.id).reverse()
    const full = await Promise.all(ids.map(id => api<Task>(`/tasks/${id}`)))
    setTasks(full); setConv(c); setSel(ids.at(-1) ?? null); setHist(false)
  }
  async function stop() {
    const ids = running.split(',').filter(Boolean).map(Number)
    try {
      await Promise.all(ids.map(id => api(`/tasks/${id}/cancel`, { method: 'POST' })))
      const fresh = await Promise.all(ids.map(id => api<Task>(`/tasks/${id}`)))
      setTasks(cur => cur.map(t => fresh.find(f => f.id === t.id) ?? t)); loadHistory()
    } catch (e) { setErr((e as Error).message) }
  }
  async function remove(c: string) {
    if (!window.confirm('Delete this conversation? Its answers and agent trace are erased and cannot be recovered.')) return
    try {
      await api(`/conversations/${c}`, { method: 'DELETE' })
      if (c === conv) { setTasks([]); setConv(null); setSel(null) }
      loadHistory()
    } catch (e) { setErr((e as Error).message) }
  }
  const convs = useMemo(() => [...new Map(history.map(t => [t.conversation_id, t])).values()], [history])
  const cur = tasks.find(t => t.id === sel)
  const onSelect = useCallback((id: number) => setSel(id), [])

  return (
    <div className="flex h-full">
      <div className={`${hist ? 'absolute inset-y-0 left-[68px] z-20 shadow-2xl' : 'hidden'} glass w-64 shrink-0 flex-col gap-1 overflow-auto border-0 border-r p-3 xl:static xl:flex xl:shadow-none`}>
        <button className="btn mb-3 w-full" onClick={() => { setTasks([]); setConv(null); setSel(null); setHist(false) }}><Icon n="plus" size={16} />New chat</button>
        <div className="eyebrow px-2 pb-1.5">Recent</div>
        {convs.map(t => <div key={t.conversation_id} className={`group relative flex items-center rounded-xl transition ${t.conversation_id === conv ? 'bg-accent/14 text-ink' : 'text-mute hover:bg-surface2 hover:text-ink'}`}>
          {t.conversation_id === conv && <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-full" style={{ background: 'linear-gradient(var(--accent), var(--accent2))' }} />}
          <button onClick={() => open(t.conversation_id)} title={t.query} className="min-w-0 flex-1 truncate px-3 py-2.5 text-left text-sm font-medium">{t.query}</button>
          <button onClick={() => remove(t.conversation_id)} title="Delete conversation" aria-label="Delete conversation" className="mr-1 grid h-7 w-7 place-items-center rounded-lg text-mute opacity-0 transition hover:bg-red-500/10 hover:text-red-400 focus:opacity-100 group-hover:opacity-100"><Icon n="trash" size={14} /></button>
        </div>)}
        {!convs.length && <div className="mt-2 rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs leading-relaxed text-mute">Your conversations will appear here.</div>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass flex items-center gap-2.5 border-0 border-b px-5 py-3">
          <button className="icon-btn xl:hidden" onClick={() => setHist(h => !h)} title="History" aria-label="Conversation history"><Icon n="menu" /></button>
          <div className="min-w-0 truncate font-semibold tracking-tight">{tasks[0]?.query ?? 'New conversation'}</div>
          {running && <span className="chip border-sky-500/25 bg-sky-500/10 text-sky-500"><span className="live-dot !bg-sky-500" />Working</span>}
          <button className="ml-auto hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-mute transition hover:bg-surface2 hover:text-ink lg:flex" onClick={() => setTrace(t => !t)}><Icon n="pulse" size={15} />{trace ? 'Hide' : 'Show'} activity</button>
        </header>
        <div className="flex-1 overflow-auto px-5 py-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {!tasks.length && <div className="pt-6 text-center">
              <div className="grad-bg relative mx-auto mb-6 grid h-16 w-16 place-items-center rounded-[1.4rem] text-white" style={{ boxShadow: '0 18px 44px -14px var(--accent)' }}><Icon n="spark" size={28} /></div>
              <p className="eyebrow">{greeting()}{session.get()?.username ? `, ${session.get()?.username}` : ''}</p>
              <h2 className="mt-2 text-[1.9rem] font-bold leading-tight tracking-tight">What should the agents <span className="grad-text">work on</span>?</h2>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-mute">Ask about company policies, analyze data, or hand off a task. Every answer shows its sources.</p>
              <div className="stagger mt-9 grid gap-3 text-left sm:grid-cols-2">{examples(role).map(([i, title, text]) => <button key={text} onClick={() => send(text)} className="card card-pad card-hover group relative overflow-hidden text-left">
                <div className="mb-2.5 flex items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-accent/12 text-accent transition group-hover:bg-accent group-hover:text-white"><Icon n={i} size={16} /></span><span className="text-sm font-semibold">{title}</span><Icon n="arrow" size={14} className="ml-auto text-mute opacity-0 transition group-hover:opacity-100" /></div>
                <div className="text-sm leading-relaxed text-mute transition group-hover:text-ink">{text}</div></button>)}</div>
            </div>}
            {tasks.map(t => <Message key={t.id} t={t} selected={t.id === sel} onSelect={onSelect} />)}
            <div ref={end} />
          </div>
        </div>
        <div className="px-5 pb-5 pt-1">
          <div className="mx-auto max-w-3xl">
            {err && <div className="mb-2"><div role="alert" className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400"><Icon n="warn" size={14} />{err}</div></div>}
            <form className="glass flex items-end gap-2 rounded-2xl p-2 transition focus-within:ring-accent" style={{ boxShadow: 'var(--shadow-lg)' }} onSubmit={e => { e.preventDefault(); send(q) }}>
              <textarea ref={box} rows={1} aria-label="Message" className="max-h-40 flex-1 resize-none bg-transparent px-3 py-2.5 text-sm leading-relaxed outline-none placeholder:text-mute" placeholder="Ask a question or give a task…"
                value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(q) } }} />
              {running && <button type="button" onClick={stop} className="btn !rounded-xl !bg-red-500 !bg-none !px-3.5" title="Stop the assistant" aria-label="Stop"><Icon n="x" size={18} /></button>}
              <button className="btn !rounded-xl !px-3.5" disabled={!q.trim()} title="Send" aria-label="Send"><Icon n="send" size={18} /></button>
            </form>
            <p className="mt-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-mute"><span><span className="kbd">Enter</span> send · <span className="kbd">Shift</span> + <span className="kbd">Enter</span> new line</span><span className="flex items-center gap-1"><Icon n="shield" size={12} />Emails and record changes always wait for human approval</span></p>
          </div>
        </div>
      </div>
      {trace && <aside className="glass hidden w-80 shrink-0 overflow-auto border-0 border-l p-4 lg:block">
        <div className="mb-1 flex items-center justify-between"><h3 className="text-sm font-semibold tracking-tight">Agent activity</h3>{cur && <StatusChip s={cur.status} />}</div>
        {!cur ? <div className="mt-4 rounded-xl border border-dashed border-line px-4 py-8 text-center text-xs leading-relaxed text-mute"><div className="mx-auto mb-2 grid h-9 w-9 place-items-center rounded-xl bg-surface2 text-accent"><Icon n="pulse" size={17} /></div>Run a task to see every agent step, tool call and decision here.</div> : <>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">{[['Time', cur.latency_ms ? `${(cur.latency_ms / 1000).toFixed(1)}s` : '–'], ['Tokens', String(cur.tokens_in + cur.tokens_out)], ['Steps', String(cur.logs?.length ?? 0)]].map(([k, v]) => <div key={k} className="rounded-xl border border-line bg-surface2/60 py-2.5"><div className="tnum text-sm font-semibold">{v}</div><div className="eyebrow !text-[9px]">{k}</div></div>)}</div>
          <ol className="mt-5 space-y-4 border-l border-line pl-4">{cur.logs?.map(l => <li key={l.id} className="relative text-[13px] fade-in">
            <span className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-[var(--surface)] ${l.kind === 'error' || l.data?.ok === false ? 'bg-red-500' : dot[l.agent] ?? 'bg-slate-500'}`} />
            <div className="font-semibold capitalize">{agentName(l.agent)} <span className="font-normal text-mute">· {l.kind}{l.duration_ms ? ` · ${l.duration_ms}ms` : ''}</span></div>
            <div className="mt-0.5 break-words text-[13px] leading-relaxed text-mute">{l.message}</div>{l.data?.error && <div className="mt-0.5 break-words text-red-400">{l.data.error}</div>}
          </li>)}</ol></>}
      </aside>}
    </div>
  )
}