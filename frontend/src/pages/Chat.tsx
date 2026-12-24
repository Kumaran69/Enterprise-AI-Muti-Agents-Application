import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, session, streamTask, type Task } from '../api'
import { Icon, Md, StatusChip } from '../ui'

const dot: Record<string, string> = { supervisor: 'bg-violet-500', research: 'bg-emerald-500', data_analyst: 'bg-amber-400', report: 'bg-sky-500', email: 'bg-pink-500', verification: 'bg-orange-500', answer: 'bg-indigo-400', human: 'bg-teal-400', system: 'bg-red-500' }
const agentName = (a: string) => a.replace('_', ' ')
const agents = [
  { id: 'supervisor', responsibility: 'Plans the specialist workflow' },
  { id: 'research', responsibility: 'Searches documents and records' },
  { id: 'data_analyst', responsibility: 'Analyzes CSV and Excel data' },
  { id: 'verification', responsibility: 'Checks evidence and relevance' },
  { id: 'report', responsibility: 'Writes structured reports' },
  { id: 'email', responsibility: 'Drafts approval-gated emails' },
]
function agentExecution(task: Task, agent: string) {
  const planned = agent === 'supervisor' || task.plan.includes(agent) ||
    (agent === 'verification' && task.plan.some(name => name === 'research' || name === 'data_analyst'))
  const logs = (task.logs ?? []).filter(log => log.agent === agent)
  const latest = logs.at(-1)
  const issue = logs.some(log => log.kind === 'error' || log.data?.ok === false)
  const state = !planned ? 'Not selected'
    : issue ? 'Issue logged'
      : latest ? task.status === 'running' ? 'Activity recorded' : 'Executed'
        : task.status === 'running' ? 'Planned' : 'Not observed'
  return { state, latest }
}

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
    <div className="space-y-3 fade-in">
      <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md px-4 py-2.5 text-sm text-white shadow-lg" style={{ background: 'linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 60%, var(--accent2)))' }}>{t.query}</div>
      <div className="flex gap-3">
        <div className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-xl text-white" style={{ background: 'linear-gradient(135deg, var(--accent), var(--accent2))' }}><Icon n="spark" size={16} /></div>
        <div onClick={() => onSelect(t.id)} className={`card card-pad min-w-0 flex-1 cursor-pointer transition ${selected ? 'border-accent/60' : 'hover:border-accent/30'}`}>
          {running ? (t.partial ? <Md streaming>{t.partial}</Md> : <div className="flex items-center gap-3 text-sm text-mute"><span className="dots"><span /><span /><span /></span>{t.logs?.length ? `${agentName(t.logs.at(-1)!.agent)} agent is working…` : 'Starting agents…'}</div>)
            : <Md>{t.answer || '_No answer was produced._'}</Md>}
          {t.status === 'awaiting_approval' && <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-500"><Icon n="clock" size={15} className="mt-px shrink-0" />Waiting for a manager or admin to approve this action on the Approvals page. Nothing has been changed yet.</div>}
          {!!t.citations?.length && <div className="mt-4 border-t border-line pt-3"><div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-mute">Sources</div>
            <div className="space-y-1.5">{t.citations.map(c => <details key={c.n} className="group rounded-lg border border-line bg-surface2/50 px-3 py-1.5 text-xs"><summary className="flex cursor-pointer items-center gap-2 text-ink"><span className="grid h-5 w-5 place-items-center rounded-md bg-accent/15 text-[10px] font-bold text-accent">{c.n}</span><span className="truncate font-medium">{c.filename}</span><span className="text-mute">· {c.location}</span></summary><p className="mt-2 whitespace-pre-wrap text-mute">{c.snippet}</p></details>)}</div></div>}
          {!running && <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-mute">
            <StatusChip s={t.status} />{agents.map(a => <span key={a} className="chip border-line bg-surface2 capitalize"><span className={`h-1.5 w-1.5 rounded-full ${dot[a] ?? 'bg-slate-500'}`} />{agentName(a)}</span>)}
            {t.latency_ms > 0 && <span>{(t.latency_ms / 1000).toFixed(1)}s</span>}
            <button className="ml-auto flex items-center gap-1 hover:text-ink" onClick={e => { e.stopPropagation(); navigator.clipboard?.writeText(t.answer).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }) }}><Icon n={copied ? 'check' : 'copy'} size={13} />{copied ? 'Copied' : 'Copy'}</button></div>}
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
      <div className={`${hist ? 'absolute inset-y-0 left-0 z-20 shadow-2xl' : 'hidden'} glass w-64 shrink-0 flex-col gap-1 overflow-auto border-0 border-r p-3 xl:static xl:flex xl:shadow-none`}>
        <button className="btn mb-2 w-full" onClick={() => { setTasks([]); setConv(null); setSel(null); setHist(false) }}><Icon n="plus" size={16} />New chat</button>
        <div className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wider text-mute">Recent</div>
        {convs.map(t => <div key={t.conversation_id} className={`group flex items-center rounded-lg transition ${t.conversation_id === conv ? 'bg-accent/15 text-ink' : 'text-mute hover:bg-surface2 hover:text-ink'}`}>
          <button onClick={() => open(t.conversation_id)} title={t.query} className="min-w-0 flex-1 truncate px-3 py-2 text-left text-[13px]">{t.query}</button>
          <button onClick={() => remove(t.conversation_id)} title="Delete conversation" aria-label="Delete conversation" className="mr-1 rounded p-1.5 text-mute opacity-0 transition hover:text-red-400 focus:opacity-100 group-hover:opacity-100"><Icon n="trash" size={14} /></button>
        </div>)}
        {!convs.length && <p className="px-2 text-xs text-mute">Your conversations appear here.</p>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-line px-5 py-3">
          <button className="rounded-lg p-1.5 text-mute hover:bg-surface2 xl:hidden" onClick={() => setHist(h => !h)} title="History"><Icon n="menu" /></button>
          <div className="font-semibold">Assistant</div><span className="chip border-line bg-surface2 text-mute">{role}</span>
          <button className="ml-auto hidden items-center gap-1.5 rounded-lg px-2.5 lg:flex py-1.5 text-xs text-mute hover:bg-surface2 hover:text-ink" onClick={() => setTrace(t => !t)}><Icon n="pulse" size={15} />{trace ? 'Hide' : 'Show'} activity</button>
        </header>
        <div className="flex-1 overflow-auto px-5 py-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {!tasks.length && <div className="pt-8 text-center fade-in">
              <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl text-white shadow-xl" style={{ background: 'linear-gradient(135deg, var(--accent), var(--accent2))' }}><Icon n="spark" size={26} /></div>
              <h2 className="text-2xl font-bold">What should the agents work on?</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-mute">Ask about company policies, analyze data, or hand off a task. Answers include their sources.</p>
              <div className="mt-8 grid gap-3 text-left sm:grid-cols-2">{examples(role).map(([i, title, text]) => <button key={text} onClick={() => send(text)} className="card card-pad group text-left transition hover:-translate-y-0.5 hover:border-accent/50">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-accent"><Icon n={i} size={15} />{title}</div><div className="text-sm text-mute group-hover:text-ink">{text}</div></button>)}</div>
            </div>}
            {tasks.map(t => <Message key={t.id} t={t} selected={t.id === sel} onSelect={onSelect} />)}
            <div ref={end} />
          </div>
        </div>
        <div className="px-5 pb-5">
          <div className="mx-auto max-w-3xl">
            {err && <p className="mb-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-400">{err}</p>}
            <form className="glass flex items-end gap-2 rounded-2xl p-2 shadow-xl focus-within:border-accent/60" onSubmit={e => { e.preventDefault(); send(q) }}>
              <textarea ref={box} rows={1} className="max-h-40 flex-1 resize-none bg-transparent px-3 py-2 text-sm outline-none placeholder:text-mute" placeholder="Ask a question or give a task…  (Enter to send, Shift+Enter for a new line)"
                value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(q) } }} />
              {running && <button type="button" onClick={stop} className="btn !rounded-xl !bg-red-500 !px-3.5" title="Stop the assistant"><Icon n="x" size={18} /></button>}
              <button className="btn !rounded-xl !px-3.5" disabled={!q.trim()} title="Send"><Icon n="send" size={18} /></button>
            </form>
            <p className="mt-2 text-center text-[11px] text-mute">Actions like email and record changes always wait for human approval.</p>
          </div>
        </div>
      </div>
      {trace && <aside className="glass hidden w-80 shrink-0 overflow-auto border-0 border-l p-4 lg:block">
        <div className="mb-1 flex items-center justify-between"><h3 className="text-sm font-semibold">Agent activity</h3>{cur && <StatusChip s={cur.status} />}</div>
        {!cur ? <div className="mt-4 space-y-2">
          {agents.map((agent, i) => <div key={agent.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface2/35 p-3 fade-in" style={{ animationDelay: `${i * 45}ms` }}>
            <span className={`h-2.5 w-2.5 rounded-full ${dot[agent.id]}`} /><div><div className="text-xs font-semibold capitalize">{agentName(agent.id)}</div><div className="mt-0.5 text-[10px] text-mute">{agent.responsibility}</div></div>
          </div>)}
          <p className="pt-2 text-[11px] leading-relaxed text-mute">Select a task to inspect its plan and recorded agent activity.</p>
        </div> : <>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">{[['Time', cur.latency_ms ? `${(cur.latency_ms / 1000).toFixed(1)}s` : '–'], ['Tokens', String(cur.tokens_in + cur.tokens_out)], ['Steps', String(cur.logs?.length ?? 0)]].map(([k, v]) => <div key={k} className="rounded-xl border border-line bg-surface2/60 py-2"><div className="text-sm font-semibold">{v}</div><div className="text-[10px] uppercase tracking-wider text-mute">{k}</div></div>)}</div>
          <div className="mt-4 space-y-2">
            {agents.map(agent => {
              const { state, latest } = agentExecution(cur, agent.id)
              const color = state === 'Issue logged' ? 'bg-red-500' : state === 'Executed' ? 'bg-emerald-500' : state === 'Activity recorded' ? dot[agent.id] : 'bg-slate-500'
              return <div key={agent.id} className="rounded-xl border border-line bg-surface2/35 p-3">
                <div className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${color}`} /><span className="text-xs font-semibold capitalize">{agentName(agent.id)}</span><span className="ml-auto text-[10px] text-mute">{state}</span></div>
                <div className="mt-1 pl-[18px] text-[10px] text-mute">{latest ? `${latest.kind}${latest.duration_ms ? ` · ${latest.duration_ms}ms` : ''} — ${latest.message}` : agent.responsibility}</div>
              </div>
            })}
          </div>
          <ol className="mt-5 space-y-4 border-l border-line pl-4">{cur.logs?.map(l => <li key={l.id} className="relative text-xs fade-in">
            <span className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-[var(--surface)] ${l.kind === 'error' || l.data?.ok === false ? 'bg-red-500' : dot[l.agent] ?? 'bg-slate-500'}`} />
            <div className="font-semibold capitalize">{agentName(l.agent)} <span className="font-normal text-mute">· {l.kind}{l.duration_ms ? ` · ${l.duration_ms}ms` : ''}</span></div>
            <div className="mt-0.5 break-words text-mute">{l.message}</div>{l.data?.error && <div className="mt-0.5 break-words text-red-400">{l.data.error}</div>}
          </li>)}</ol></>}
      </aside>}
    </div>
  )
}
