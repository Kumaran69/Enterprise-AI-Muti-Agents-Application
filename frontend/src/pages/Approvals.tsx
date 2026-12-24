import { useCallback, useEffect, useState } from 'react'
import { api, type Approval } from '../api'
import { Avatar, Empty, Icon, Md, Notice, PageHeader, Skeleton, StatusChip } from '../ui'

const meta: Record<string, [string, string]> = { send_email: ['mail', 'Send email'], update_record: ['db', 'Update customer record'], publish_report: ['docs', 'Publish report'] }

function Item({ a, done }: { a: Approval; done: () => void }) {
  const [p, setP] = useState(a.payload), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const pending = a.status === 'pending'
  async function decide(approve: boolean) {
    if (!window.confirm(approve ? 'Approve this action? This will execute it.' : 'Reject this action? It will not be executed.')) return
    setBusy(true); setErr('')
    try { await api(`/approvals/${a.id}`, { method: 'POST', body: JSON.stringify({ approve, payload: p }) }); done() }
    catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }
  const [icon, label] = meta[a.action] ?? ['bolt', a.action.replace('_', ' ')]
  return (
    <div className="card card-pad fade-in space-y-4 text-sm">
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-accent/15 text-accent"><Icon n={icon} /></div>
        <div><div className="font-semibold">{label}</div><div className="flex items-center gap-1.5 text-xs text-mute">Task #{a.task_id} · requested by {a.requested_by && <><Avatar name={a.requested_by} size={16} />{a.requested_by}</>}</div></div>
        <div className="ml-auto"><StatusChip s={a.status} /></div>
      </div>
      {a.action === 'send_email' && <div className="grid gap-2.5">
        <div><label className="mb-1 block text-xs text-mute">To</label><input className="input" disabled={!pending} value={p.to} onChange={e => setP({ ...p, to: e.target.value })} /></div>
        <div><label className="mb-1 block text-xs text-mute">Subject</label><input className="input" disabled={!pending} value={p.subject} onChange={e => setP({ ...p, subject: e.target.value })} /></div>
        <div><label className="mb-1 block text-xs text-mute">Message {pending && '(you can edit before approving)'}</label><textarea className="input h-36" disabled={!pending} value={p.body} onChange={e => setP({ ...p, body: e.target.value })} /></div></div>}
      {a.action === 'update_record' && <div className="rounded-xl border border-line bg-surface2/60 p-3.5">
        <div className="mb-2 text-xs text-mute">Customer #{p.customer_id} · field <b className="text-ink">{p.field}</b></div>
        <div className="flex flex-wrap items-center gap-3"><span className="rounded-lg bg-red-500/10 px-2.5 py-1 text-red-400 line-through">{String(p.old)}</span><Icon n="send" size={16} className="text-mute" /><span className="rounded-lg bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-500">{p.value}</span></div></div>}
      {a.action === 'publish_report' && <div className="max-h-64 overflow-auto rounded-xl border border-line bg-surface2/60 p-3.5"><Md>{p.report}</Md></div>}
      {pending ? <div className="flex gap-2"><button className="btn" disabled={busy} onClick={() => decide(true)}><Icon n="check" size={16} />Approve</button><button className="btn btn-danger" disabled={busy} onClick={() => decide(false)}><Icon n="x" size={16} />Reject</button></div>
        : <p className="text-xs text-mute"><b className="text-ink">{a.decided_by}</b>: {a.result}</p>}
      {err && <Notice kind="error">{err}</Notice>}
    </div>
  )
}

export default function Approvals({ onCount }: { onCount: (n: number) => void }) {
  const [items, setItems] = useState<Approval[] | null>(null), [tab, setTab] = useState<'pending' | 'history'>('pending')
  const load = useCallback(() => api<Approval[]>('/approvals').then(a => { setItems(a); onCount(a.filter(x => x.status === 'pending').length) }).catch(() => setItems(cur => cur ?? [])), [onCount])
  useEffect(() => { load(); const id = setInterval(() => { if (!document.hidden) load() }, 4000); return () => clearInterval(id) }, [load])
  const pend = (items ?? []).filter(a => a.status === 'pending'), hist = (items ?? []).filter(a => a.status !== 'pending')
  const list = tab === 'pending' ? pend : hist
  return (
    <div>
      <PageHeader title="Human approval" sub="Agents only propose actions. Nothing is sent or changed until a manager or admin approves." />
      <div className="mb-5 inline-flex rounded-xl border border-line bg-surface p-1">{([['pending', `Pending · ${pend.length}`], ['history', `History · ${hist.length}`]] as const).map(([k, t]) => <button key={k} onClick={() => setTab(k)} className={`rounded-lg px-4 py-1.5 text-sm font-medium transition ${tab === k ? 'bg-accent/15 text-ink' : 'text-mute hover:text-ink'}`}>{t}</button>)}</div>
      {items === null ? <Skeleton /> : !list.length ? <Empty icon="check" title={tab === 'pending' ? 'All caught up' : 'No decisions yet'} sub={tab === 'pending' ? 'Nothing is waiting for review.' : 'Approved and rejected actions are listed here.'} /> : <div className="space-y-4">{list.map(a => <Item key={a.id} a={a} done={load} />)}</div>}
    </div>
  )
}
