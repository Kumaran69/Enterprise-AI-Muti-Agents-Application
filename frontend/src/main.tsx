import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { api, session, type Approval, type User } from './api'
import Chat from './pages/Chat'
import Landing from './Landing'
import { Avatar, Icon, Logo, RoleBadge, Skeleton } from './ui'

const Documents = lazy(() => import('./pages/Documents'))
const Approvals = lazy(() => import('./pages/Approvals'))
const Monitoring = lazy(() => import('./pages/Monitoring'))
const Users = lazy(() => import('./pages/Users'))
const Account = lazy(() => import('./pages/Account'))

function useTheme() {
  const [t, setT] = useState(() => document.documentElement.dataset.theme || 'dark')
  const toggle = () => { const n = t === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = n; try { localStorage.setItem('theme', n) } catch { /* ignore */ } setT(n) }
  return [t, toggle] as const
}

function Login({ onLogin, onBack }: { onLogin: (u: User) => void; onBack: () => void }) {
  const [username, setU] = useState(''), [password, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [show, setShow] = useState(false)
  async function submit(e?: React.FormEvent, creds = { username, password }) {
    e?.preventDefault(); setBusy(true); setErr('')
    try { const u = await api<User>('/auth/login', { method: 'POST', body: JSON.stringify(creds) }); session.set(u); onLogin(u) }
    catch (x) { setErr((x as Error).message) }
    setBusy(false)
  }
  return (
    <div className="relative grid h-full place-items-center overflow-auto p-5">
      <div className="float-slow pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full opacity-25 blur-3xl" style={{ background: 'var(--accent)' }} />
      <div className="float-slow pointer-events-none absolute -bottom-32 -right-24 h-96 w-96 rounded-full opacity-20 blur-3xl" style={{ background: 'var(--accent2)', animationDelay: '-4s' }} />
      <button onClick={onBack} className="absolute left-5 top-5 flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-mute transition hover:bg-surface2 hover:text-ink"><Icon n="arrow" size={15} className="rotate-180" />Back</button>
      <form className="relative w-full max-w-md fade-in" onSubmit={submit}>
        <div className="mb-7 flex flex-col items-center gap-3 text-center"><Logo size={48} /><span className="text-2xl font-bold tracking-wide">Orchestra</span></div>
        <div className="card card-pad !p-7 sm:!p-8" style={{ boxShadow: 'var(--shadow-lg)' }}>
          <h1 className="text-2xl font-bold tracking-tight">Welcome back</h1>
          <p className="mb-7 mt-1.5 text-[15px] text-mute">Sign in to your workspace to continue.</p>
          <label className="label" htmlFor="u">Username</label>
          <input id="u" className="input mb-4" autoFocus autoComplete="username" placeholder="e.g. priya" value={username} onChange={e => setU(e.target.value)} />
          <label className="label" htmlFor="p">Password</label>
          <div className="relative mb-5">
            <input id="p" className="input !pr-11" type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="Your password" value={password} onChange={e => setP(e.target.value)} />
            <button type="button" className="icon-btn absolute right-1.5 top-1/2 -translate-y-1/2" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'}><Icon n={show ? 'eyeoff' : 'eye'} size={17} /></button>
          </div>
          {err && <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-sm text-red-400"><Icon n="warn" size={16} className="mt-0.5 shrink-0" />{err}</p>}
          <button className="btn w-full !py-3" disabled={busy || !username || !password}>{busy ? <><span className="dots"><span /><span /><span /></span>Signing in</> : <>Sign in<Icon n="arrow" size={16} /></>}</button>
          {import.meta.env.DEV && <div className="mt-6 rounded-xl border border-dashed border-line p-3.5"><p className="eyebrow mb-2.5">Demo accounts · development only</p>
            <div className="flex flex-wrap gap-2">{['employee', 'manager', 'admin'].map(r => <button type="button" key={r} className="chip !px-3 !py-1.5 border-line bg-surface2 capitalize transition hover:border-accent" onClick={() => submit(undefined, { username: r, password: r + '123' })}>{r}</button>)}</div></div>}
        </div>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-sm text-mute"><Icon n="lock" size={14} />Secured sign-in · sessions can be revoked by an admin</p>
      </form>
    </div>
  )
}

type Nav = { id: string; label: string; icon: string }
function navFor(role: User['role']): Nav[] {
  const n: Nav[] = [{ id: 'Chat', label: 'Assistant', icon: 'chat' }]
  if (role !== 'employee') n.push({ id: 'Documents', label: 'Documents', icon: 'docs' }, { id: 'Approvals', label: 'Approvals', icon: 'check' }, { id: 'Monitoring', label: 'Monitoring', icon: 'pulse' })
  if (role === 'admin') n.push({ id: 'Users', label: 'Users', icon: 'users' })
  n.push({ id: 'Account', label: 'Account', icon: 'user' })
  return n
}
const groupOf: Record<string, string> = { Chat: 'Workspace', Documents: 'Manage', Approvals: 'Manage', Monitoring: 'Manage', Users: 'Admin' }

function App() {
  const [user, setUser] = useState(session.get())
  const [page, setPage] = useState('Chat')
  const [view, setView] = useState<'landing' | 'login'>('landing')
  const [theme, toggle] = useTheme()
  const [pending, setPending] = useState(0)
  const staff = user && user.role !== 'employee'
  useEffect(() => {
    if (!staff) return
    const load = () => { if (!document.hidden) api<Approval[]>('/approvals').then(a => setPending(a.filter(x => x.status === 'pending').length)).catch(() => {}) }
    load(); const id = setInterval(load, 10000)
    return () => clearInterval(id)
  }, [staff])
  if (!user) return view === 'landing' ? <Landing onStart={() => setView('login')} /> : <Login onBack={() => setView('landing')} onLogin={u => { setUser(u); setPage('Chat') }} />
  const nav = navFor(user.role)
  const current = nav.some(n => n.id === page) ? page : 'Chat'
  const main = nav.filter(n => n.id !== 'Account')
  const item = (n: Nav) => <button key={n.id} data-tip={n.label} aria-label={n.label} aria-current={n.id === current ? 'page' : undefined} onClick={() => setPage(n.id)}
    className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${n.id === current ? 'bg-accent/14 text-ink' : 'text-mute hover:bg-surface2 hover:text-ink'}`}>
    {n.id === current && <span className="absolute -left-1.5 bottom-2.5 top-2.5 w-1 rounded-full lg:-left-3.5" style={{ background: 'linear-gradient(var(--accent), var(--accent2))' }} />}
    <Icon n={n.icon} className={`shrink-0 transition ${n.id === current ? 'text-accent' : 'group-hover:text-ink'}`} /><span className="hidden lg:block">{n.label}</span>
    {n.id === 'Approvals' && pending > 0 && <span className="absolute right-1.5 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-black lg:static lg:ml-auto lg:h-5 lg:min-w-5">{pending}</span>}
  </button>
  return (
    <div className="flex h-full">
      <aside className="glass flex w-[68px] shrink-0 flex-col border-0 border-r p-2.5 lg:w-[15.5rem] lg:p-3.5">
        <div className="mb-5 flex items-center gap-3 px-1.5 pt-1"><Logo /><div className="hidden lg:block"><div className="text-[17px] font-bold leading-none tracking-wide">Orchestra</div><div className="mt-1 text-[10px] font-semibold uppercase tracking-[.14em] text-mute">AI workspace</div></div></div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto">
          {main.map((n, i) => <div key={n.id}>{(i === 0 || groupOf[n.id] !== groupOf[main[i - 1].id]) && <div className="eyebrow mb-1.5 mt-4 hidden px-3 first:mt-0 lg:block">{groupOf[n.id]}</div>}{item(n)}</div>)}
        </nav>
        <div className="mt-3 space-y-1.5 border-t border-line pt-3">
          {item(nav.find(n => n.id === 'Account')!)}
          <button onClick={toggle} data-tip={theme === 'dark' ? 'Light mode' : 'Dark mode'} aria-label="Toggle theme" className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-mute transition hover:bg-surface2 hover:text-ink"><Icon n={theme === 'dark' ? 'sun' : 'moon'} /><span className="hidden lg:block">{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span></button>
          <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface2/60 p-2">
            <Avatar name={user.username} /><div className="hidden min-w-0 flex-1 lg:block"><div className="truncate text-sm font-semibold">{user.username}</div><RoleBadge role={user.role} /></div>
            <span className="hidden lg:block"><button title="Sign out" aria-label="Sign out" className="icon-btn hover:!text-red-400" onClick={() => { session.set(null); setUser(null); setView('landing') }}><Icon n="logout" size={16} /></button></span>
          </div>
          <span className="lg:hidden"><button title="Sign out" aria-label="Sign out" className="icon-btn w-full hover:!text-red-400" onClick={() => { session.set(null); setUser(null); setView('landing') }}><Icon n="logout" size={16} /></button></span>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-auto">
        <div className={current === 'Chat' ? 'h-full' : 'hidden'}><Chat /></div>
        {current !== 'Chat' && <div className="mx-auto max-w-5xl px-5 py-7 lg:px-9 lg:py-9"><Suspense fallback={<Skeleton />}>
          {current === 'Documents' && <Documents user={user} />}
          {current === 'Approvals' && <Approvals onCount={setPending} />}
          {current === 'Monitoring' && <Monitoring />}
          {current === 'Users' && <Users me={user.username} />}
          {current === 'Account' && <Account user={user} onChange={u => { session.set(u); setUser(u) }} />}
        </Suspense></div>}
      </main>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)