import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, session, type Doc, type User } from '../api'
import { Empty, Icon, Notice, PageHeader, Skeleton, VisBadge } from '../ui'

const opts: [string, string, string][] = [['private', 'Private', 'Only you'], ['managers', 'Managers', 'Managers and admins'], ['company', 'Company', 'Everyone, including employees']]
const ext = (n: string) => n.split('.').pop()?.toLowerCase() ?? ''
const extColor: Record<string, string> = { pdf: 'bg-red-500/15 text-red-400', docx: 'bg-sky-500/15 text-sky-500', xlsx: 'bg-emerald-500/15 text-emerald-500', csv: 'bg-teal-500/15 text-teal-400', md: 'bg-violet-500/15 text-violet-400', txt: 'bg-slate-500/15 text-slate-400' }

export default function Documents({ user }: { user: User }) {
  const [docs, setDocs] = useState<Doc[] | null>(null), [vis, setVis] = useState('private'), [msg, setMsg] = useState<{ k: 'ok' | 'error'; t: string } | null>(null)
  const [busy, setBusy] = useState(false), [drag, setDrag] = useState(false), [filter, setFilter] = useState('all'), [search, setSearch] = useState('')
  const load = useCallback(() => api<Doc[]>('/documents').then(setDocs).catch(e => { setDocs([]); setMsg({ k: 'error', t: e.message }) }), [])
  useEffect(() => { load() }, [load])

  async function upload(files: FileList | File[]) {
    setBusy(true); setMsg(null)
    for (const file of Array.from(files)) {
      const f = new FormData(); f.append('file', file); f.append('visibility', vis)
      try { const r = await api('/documents', { method: 'POST', body: f }); setMsg({ k: 'ok', t: `${r.filename} indexed (${r.chunks} sections).` }) }
      catch (e) { setMsg({ k: 'error', t: `${file.name}: ${(e as Error).message}` }) }
    }
    setBusy(false); load()
  }
  const shown = useMemo(() => (docs ?? []).filter(d => (filter === 'all' || d.visibility === filter) && d.filename.toLowerCase().includes(search.toLowerCase())), [docs, filter, search])
  const count = (v: string) => (docs ?? []).filter(d => d.visibility === v).length

  return (
    <div>
      <PageHeader title="Knowledge base" sub="Files the agents can search. Access follows the visibility you choose when uploading." />
      <div className={`card card-pad mb-5 border-dashed transition ${drag ? 'border-accent bg-accent/5' : ''}`} onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) upload(e.dataTransfer.files) }}>
        <div className="mb-4 grid gap-2 sm:grid-cols-3">{opts.map(([v, t, d]) => <button key={v} onClick={() => setVis(v)} className={`rounded-xl border px-3.5 py-2.5 text-left transition ${vis === v ? 'border-accent bg-accent/10' : 'border-line hover:border-accent/40'}`}>
          <div className="flex items-center gap-2 text-sm font-semibold"><span className={`grid h-4 w-4 place-items-center rounded-full border ${vis === v ? 'border-accent bg-accent' : 'border-mute'}`}>{vis === v && <Icon n="check" size={10} className="text-white" />}</span>{t}</div><div className="mt-0.5 pl-6 text-xs text-mute">{d}</div></button>)}</div>
        <label className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl bg-surface2/60 px-4 py-7 text-center ${busy ? 'opacity-60' : 'hover:bg-surface2'}`}>
          <div className="grid h-11 w-11 place-items-center rounded-xl text-white" style={{ background: 'linear-gradient(135deg, var(--accent), var(--accent2))' }}><Icon n="upload" /></div>
          <div className="text-sm font-semibold">{busy ? 'Indexing…' : 'Drop files here or click to upload'}</div>
          <div className="text-xs text-mute">PDF, DOCX, XLSX, CSV, TXT, MD · uploading as <b className="text-ink">{opts.find(o => o[0] === vis)![1]}</b></div>
          <input type="file" hidden multiple disabled={busy} accept=".pdf,.docx,.csv,.xlsx,.txt,.md" onChange={e => { if (e.target.files?.length) upload(e.target.files); e.target.value = '' }} />
        </label>
      </div>
      {msg && <div className="mb-4"><Notice kind={msg.k}>{msg.t}</Notice></div>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {['all', 'company', 'managers', 'private'].map(v => <button key={v} onClick={() => setFilter(v)} className={`chip !px-3 !py-1.5 capitalize ${filter === v ? 'border-accent bg-accent/15 text-ink' : 'border-line bg-surface2 text-mute'}`}>{v}{v !== 'all' && ` · ${count(v)}`}</button>)}
        <div className="relative ml-auto w-full sm:w-60"><Icon n="search" size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input className="input !pl-9" placeholder="Search files" value={search} onChange={e => setSearch(e.target.value)} /></div>
      </div>
      {docs === null ? <Skeleton /> : !shown.length ? <Empty icon="docs" title="No documents to show" sub={`Nothing visible to ${user.username} matches this view.`} /> :
        <div className="card divide-y divide-line overflow-hidden">{shown.map(d => <div key={d.id} className="flex items-center gap-3.5 px-4 py-3 text-sm transition hover:bg-surface2/50">
          <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[10px] font-bold uppercase ${extColor[ext(d.filename)] ?? 'bg-surface2 text-mute'}`}>{ext(d.filename)}</div>
          <div className="min-w-0 flex-1"><div className="truncate font-medium">{d.filename}</div><div className="text-xs text-mute">{d.chunks} {d.chunks === 1 ? 'section' : 'sections'} indexed{d.owner && session.get()?.role === 'admin' ? ' · by ' + d.owner : ''}</div></div>
          <VisBadge v={d.visibility} />
          {(user.role === 'admin' || d.owner === user.username) && <button className="rounded-lg p-2 text-mute hover:bg-red-500/10 hover:text-red-400" title="Delete" onClick={async () => { if (!confirm(`Delete ${d.filename}?`)) return; try { await api(`/documents/${d.id}`, { method: 'DELETE' }); load() } catch (e) { setMsg({ k: 'error', t: (e as Error).message }) } }}><Icon n="trash" size={17} /></button>}
        </div>)}</div>}
    </div>
  )
}
