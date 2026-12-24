import { useEffect, useState } from 'react'
import { api } from '../api'
import { Avatar, Icon, Notice, PageHeader, permissions, RoleBadge, Skeleton } from '../ui'

type Row = { id: number; username: string; role: string; active: boolean }
const roles = ['employee', 'manager', 'admin']

export default function Users({ me }: { me: string }) {
  const [rows, setRows] = useState<Row[] | null>(null), [msg, setMsg] = useState('')
  const [f, setF] = useState({ username: '', password: '', role: 'employee' })
  const load = () => api<Row[]>('/users').then(setRows).catch(e => { setRows([]); setMsg(e.message) })
  useEffect(() => { load() }, [])
  const call = async (path: string, method: string, body: object) => {
    setMsg('')
    try { await api(path, { method, body: JSON.stringify(body) }); load(); return true }
    catch (e) { const m = (e as Error).message; setMsg(typeof m === 'string' && m !== '[object Object]' ? m : 'Check the fields: username 3+ characters, password 10+.'); return false }
  }
  return (
    <div>
      <PageHeader title="Users" sub="Create accounts and choose what each person can access." />
      <form className="card card-pad mb-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto]" onSubmit={async e => { e.preventDefault(); if (await call('/users', 'POST', f)) setF({ username: '', password: '', role: 'employee' }) }}>
        <input className="input" placeholder="Username" value={f.username} onChange={e => setF({ ...f, username: e.target.value })} />
        <input className="input" type="password" placeholder="Password (10+ characters)" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} />
        <select className="input sm:w-36" value={f.role} onChange={e => setF({ ...f, role: e.target.value })}>{roles.map(r => <option key={r}>{r}</option>)}</select>
        <button className="btn" disabled={f.username.length < 3 || f.password.length < 10}><Icon n="plus" size={16} />Add user</button>
      </form>
      {msg && <div className="mb-4"><Notice kind="error">{msg}</Notice></div>}
      {rows === null ? <Skeleton /> : <div className="card divide-y divide-line overflow-hidden">{rows.map(u => <div key={u.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 text-sm ${u.active ? '' : 'opacity-50'}`}>
        <Avatar name={u.username} /><div className="min-w-0 flex-1"><div className="truncate font-semibold">{u.username}{u.username === me && <span className="ml-2 text-xs font-normal text-mute">(you)</span>}</div><div className="mt-0.5"><RoleBadge role={u.role} /></div></div>
        <select className="input !w-32" disabled={u.username === me} value={u.role} onChange={e => call(`/users/${u.id}`, 'PATCH', { role: e.target.value })}>{roles.map(r => <option key={r}>{r}</option>)}</select>
        <button className={`btn ${u.active ? 'btn-ghost' : ''} !w-28`} disabled={u.username === me} onClick={() => call(`/users/${u.id}`, 'PATCH', { active: !u.active })}>{u.active ? 'Deactivate' : 'Activate'}</button>
      </div>)}</div>}
      <h2 className="mb-3 mt-8 text-lg font-semibold">What each role can do</h2>
      <div className="grid gap-4 md:grid-cols-3">{roles.map(r => <div key={r} className="card card-pad"><RoleBadge role={r} />
        <ul className="mt-3 space-y-1.5 text-xs">{permissions[r].can.map(x => <li key={x} className="flex gap-2"><Icon n="check" size={13} className="mt-0.5 shrink-0 text-emerald-500" />{x}</li>)}{permissions[r].cannot.map(x => <li key={x} className="flex gap-2 text-mute"><Icon n="x" size={13} className="mt-0.5 shrink-0 text-red-400" />{x}</li>)}</ul></div>)}</div>
    </div>
  )
}
