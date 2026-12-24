import { useEffect, useState } from 'react'
import { api } from '../api'
import { Empty, Icon, Notice, PageHeader, Skeleton } from '../ui'

export default function Monitoring() {
  const [m, setM] = useState<any>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    const load = () => {
      if (document.hidden) return
      api('/metrics').then(data => { setM(data); setErr('') }).catch(e => setErr((e as Error).message))
    }
    load(); const id = setInterval(load, 5000); return () => clearInterval(id)
  }, [])
  if (!m) return <div><PageHeader title="Agent monitoring" />{err ? <Notice kind="error">{err}</Notice> : <Skeleton rows={4} />}</div>
  const rate = m.success_rate == null ? null : m.success_rate * 100
  const tiles: [string, string, string | number, string][] = [['bolt', 'Tasks', m.tasks, 'text-violet-400 bg-violet-500/15'], ['clock', 'Avg latency', `${(m.avg_latency_ms / 1000).toFixed(2)}s`, 'text-sky-500 bg-sky-500/15'],
    ['warn', 'Failed', m.failed, 'text-red-400 bg-red-500/15'], ['spark', 'Tokens', m.tokens.toLocaleString(), 'text-amber-500 bg-amber-500/15'], ['coin', 'Cost', `$${m.cost_usd}`, 'text-emerald-500 bg-emerald-500/15']]
  const tools = Object.entries<any>(m.tools), max = Math.max(1, ...tools.map(([, t]) => t.calls))
  const R = 52, C = 2 * Math.PI * R
  return (
    <div>
      <PageHeader title="Agent monitoring" sub="Live performance of the multi-agent system. Refreshes every few seconds." />
      {err && <div className="mb-4"><Notice kind="error">{err}</Notice></div>}
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <div className="card card-pad grid place-items-center">
          <svg width="150" height="150" viewBox="0 0 130 130"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stopColor="var(--accent)" /><stop offset="1" stopColor="var(--accent2)" /></linearGradient></defs>
            <circle cx="65" cy="65" r={R} fill="none" stroke="var(--line)" strokeWidth="10" />
            <circle cx="65" cy="65" r={R} fill="none" stroke="url(#g)" strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - (rate ?? 0) / 100)} transform="rotate(-90 65 65)" style={{ transition: 'stroke-dashoffset .8s' }} />
            <text x="65" y="63" textAnchor="middle" fontSize="22" fontWeight="700" fill="var(--ink)">{rate == null ? '–' : `${rate.toFixed(0)}%`}</text><text x="65" y="82" textAnchor="middle" fontSize="9" fill="var(--mute)">SUCCESS RATE</text></svg>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">{tiles.map(([i, k, v, c]) => <div key={k} className="card card-pad"><div className={`mb-3 grid h-9 w-9 place-items-center rounded-xl ${c}`}><Icon n={i} size={17} /></div><div className="text-2xl font-bold">{v}</div><div className="text-xs text-mute">{k}</div></div>)}</div>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="card card-pad"><h3 className="mb-4 text-sm font-semibold">Tool calls</h3>
          {tools.map(([name, t]) => <div key={name} className="mb-3"><div className="mb-1 flex justify-between text-xs"><span className="font-mono text-mute">{name}</span><span>{t.calls} {t.calls === 1 ? 'call' : 'calls'}{t.failed ? <span className="text-red-400"> · {t.failed} failed</span> : ''}</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-surface2"><div className="h-2 rounded-full" style={{ width: `${t.calls / max * 100}%`, background: 'linear-gradient(90deg, var(--accent), var(--accent2))' }} /></div></div>)}
          {!tools.length && <p className="text-xs text-mute">No tool calls yet.</p>}</div>
        <div className="card card-pad"><h3 className="mb-4 text-sm font-semibold">Recent failures</h3>
          {m.errors_visible === false ? <p className="text-xs text-mute">System error details are restricted to administrators.</p>
            : m.recent_errors.length ? m.recent_errors.map((e: any, i: number) => <div key={i} className="mb-2 flex gap-2 rounded-lg bg-red-500/8 px-3 py-2 text-xs"><Icon n="warn" size={14} className="mt-px shrink-0 text-red-400" /><span><b>#{e.task_id}</b> <span className="text-mute">{e.message}</span></span></div>) : <Empty icon="check" title="No errors recorded" />}</div>
      </div>
    </div>
  )
}
