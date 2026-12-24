import { useState } from 'react'
import { api, type User } from '../api'
import { Avatar, Icon, Notice, PageHeader, permissions, RoleBadge } from '../ui'

export default function Account({ user, onChange }: { user: User; onChange: (u: User) => void }) {
  const [current, setC] = useState(''), [next, setN] = useState(''), [msg, setMsg] = useState<{ k: 'ok' | 'error'; t: string } | null>(null)
  const perm = permissions[user.role]
  return (
    <div>
      <PageHeader title="Account" sub="Your profile, access and password." />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card card-pad"><div className="flex items-center gap-4"><Avatar name={user.username} size={56} /><div><div className="text-lg font-semibold">{user.username}</div><RoleBadge role={user.role} /></div></div>
          <h3 className="mb-2 mt-6 text-sm font-semibold">Your access</h3>
          <ul className="space-y-1.5 text-sm">{perm.can.map(x => <li key={x} className="flex gap-2"><Icon n="check" size={15} className="mt-0.5 shrink-0 text-emerald-500" />{x}</li>)}{perm.cannot.map(x => <li key={x} className="flex gap-2 text-mute"><Icon n="lock" size={15} className="mt-0.5 shrink-0 text-red-400" />{x}</li>)}</ul></div>
        <form className="card card-pad flex flex-col gap-3 self-start" onSubmit={async e => {
          e.preventDefault(); setMsg(null)
          try { onChange(await api<User>('/auth/password', { method: 'POST', body: JSON.stringify({ current, new: next }) })); setC(''); setN(''); setMsg({ k: 'ok', t: 'Password changed. Other sessions have been signed out.' }) }
          catch (x) { setMsg({ k: 'error', t: (x as Error).message }) }
        }}>
          <h3 className="font-semibold">Change password</h3>
          <input className="input" type="password" autoComplete="current-password" placeholder="Current password" value={current} onChange={e => setC(e.target.value)} />
          <input className="input" type="password" autoComplete="new-password" placeholder="New password (10+ characters)" value={next} onChange={e => setN(e.target.value)} />
          <button className="btn" disabled={!current || next.length < 10}>Update password</button>
          {msg && <Notice kind={msg.k}>{msg.t}</Notice>}
        </form>
      </div>
    </div>
  )
}
