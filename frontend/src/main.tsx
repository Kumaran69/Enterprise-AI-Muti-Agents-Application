import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { api, session, type Approval, type User } from './api'
import Chat from './pages/Chat'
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

const features = [['bolt', 'Multi-agent orchestration', 'Supervisor, research, analyst, report and email agents work together on every task.'],
  ['shield', 'Role-based access', 'Employees, managers and admins see only the documents and data their role allows.'],
  ['check', 'Human approval', 'Emails and record changes wait for a manager before anything happens.']]

function Login({ onLogin, onBack }: { onLogin: (u: User) => void; onBack: () => void }) {
  const [username, setU] = useState(''), [password, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e?: React.FormEvent, creds = { username, password }) {
    e?.preventDefault(); setBusy(true); setErr('')
    try { const u = await api<User>('/auth/login', { method: 'POST', body: JSON.stringify(creds) }); session.set(u); onLogin(u) }
    catch (x) { setErr((x as Error).message) }
    setBusy(false)
  }
  return (
    <div className="relative grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <button onClick={onBack} className="btn btn-ghost absolute left-5 top-5 z-10 !px-3 !py-2 text-xs sm:left-8 sm:top-8" aria-label="Back to home">← Home</button>
      <div className="relative hidden flex-col justify-between overflow-hidden p-12 lg:flex" style={{ background: 'linear-gradient(145deg, #1a1147 0%, #0b1a3d 55%, #06324a 100%)' }}>
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full opacity-40 blur-3xl" style={{ background: 'var(--accent)' }} />
        <div className="absolute -bottom-32 right-0 h-96 w-96 rounded-full opacity-30 blur-3xl" style={{ background: 'var(--accent2)' }} />
        <div className="relative flex items-center gap-3 text-white"><Logo size={40} /><span className="text-xl font-bold tracking-wide">Orchestra</span></div>
        <div className="relative max-w-lg text-white">
          <h1 className="text-4xl font-bold leading-tight">Your enterprise knowledge,<br />answered by a team of AI agents.</h1>
          <p className="mt-4 text-white/70">Ask questions across company documents, analyze data and get work done, with every sensitive action reviewed by a person.</p>
          <div className="mt-8 space-y-4">{features.map(([i, t, d]) => <div key={t} className="flex gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10"><Icon n={i} /></div><div><div className="font-semibold">{t}</div><div className="text-sm text-white/60">{d}</div></div></div>)}</div>
        </div>
        <div className="relative text-xs text-white/40">Nexora Technologies · Intelligent Enterprise AI Agent</div>
      </div>
      <div className="grid place-items-center p-6">
        <form className="w-full max-w-sm fade-in" onSubmit={submit}>
          <div className="mb-8 flex items-center gap-3 lg:hidden"><Logo /><span className="text-lg font-bold">Orchestra</span></div>
          <h2 className="text-2xl font-bold">Welcome back</h2>
          <p className="mb-7 mt-1 text-sm text-mute">Sign in to your workspace</p>
          <label className="mb-1 block text-xs font-medium text-mute">Username</label>
          <input className="input mb-4" autoFocus autoComplete="username" value={username} onChange={e => setU(e.target.value)} />
          <label className="mb-1 block text-xs font-medium text-mute">Password</label>
          <input className="input mb-4" type="password" autoComplete="current-password" value={password} onChange={e => setP(e.target.value)} />
          {err && <p className="mb-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">{err}</p>}
          <button className="btn w-full" disabled={busy || !username || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
          {import.meta.env.DEV && <div className="mt-6 rounded-xl border border-dashed border-line p-3"><p className="mb-2 text-xs text-mute">Demo accounts (development only)</p>
            <div className="flex flex-wrap gap-2">{['employee', 'manager', 'admin'].map(r => <button type="button" key={r} className="chip border-line bg-surface2 capitalize hover:border-accent" onClick={() => submit(undefined, { username: r, password: r + '123' })}>{r}</button>)}</div></div>}
        </form>
      </div>
    </div>
  )
}

function Landing({ onSignIn }: { onSignIn: () => void }) {
  return (
    <main className="min-h-screen overflow-hidden">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <a href="/" className="flex items-center gap-3" aria-label="Orchestra home">
          <Logo size={40} /><span className="text-lg font-bold tracking-tight">Orchestra</span>
        </a>
        <button className="btn btn-ghost !px-4 !py-2.5" onClick={onSignIn}>Sign in <Icon n="send" size={16} /></button>
      </header>
      <section className="mx-auto grid min-h-[calc(100vh-80px)] max-w-7xl items-center gap-12 px-5 pb-16 pt-8 sm:px-8 lg:grid-cols-[1fr_0.9fr] lg:gap-16 lg:px-12 lg:pb-24">
        <div className="fade-in">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent">
            <Icon n="spark" size={14} /> Your enterprise AI workspace
          </div>
          <h1 className="max-w-2xl text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
            Company knowledge, <span className="grad-text">orchestrated.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-mute sm:text-lg">
            Meet your AI assistant for trusted answers, data insights, and everyday work—grounded in your company knowledge and guided by people.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button className="btn !px-5 !py-3" onClick={onSignIn}><Icon n="chat" size={17} /> Open assistant <Icon n="send" size={16} /></button>
            <span className="text-xs text-mute">Sign in to continue to your workspace</span>
          </div>
          <div className="mt-12 flex flex-wrap gap-x-7 gap-y-3 border-t border-line pt-6 text-xs text-mute">
            <span className="flex items-center gap-2"><Icon n="shield" size={15} className="text-accent" /> Role-aware answers</span>
            <span className="flex items-center gap-2"><Icon n="check" size={15} className="text-accent" /> Human-approved actions</span>
            <span className="flex items-center gap-2"><Icon n="bolt" size={15} className="text-accent" /> Specialist AI agents</span>
          </div>
        </div>
        <div className="relative mx-auto w-full max-w-lg fade-in">
          <div className="absolute -inset-12 rounded-full bg-accent/10 blur-3xl" />
          <div className="card relative overflow-hidden p-5 sm:p-7">
            <div className="mb-7 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="grid h-11 w-11 place-items-center rounded-2xl text-white shadow-lg" style={{ background: 'linear-gradient(135deg, var(--accent), var(--accent2))' }}><Icon n="spark" size={22} /></div>
                <div><div className="font-semibold">Your AI assistant</div><div className="mt-0.5 text-xs text-mute">Ready to help across your workspace</div></div>
              </div>
              <span className="flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-500"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> ONLINE</span>
            </div>
            <div className="rounded-2xl border border-line bg-surface2/60 p-4">
              <div className="mb-4 flex items-center gap-2 text-xs font-semibold text-mute"><Icon n="chat" size={15} /> START A CONVERSATION</div>
              <div className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-mute">Ask about a policy, explore your data, or get help with a task…</div>
              <div className="mt-4 flex flex-wrap gap-2">
                {['Search company knowledge', 'Analyze a report', 'Draft an email'].map((item, index) => <span key={item} className="chip border-line bg-surface text-mute"><Icon n={['search', 'pulse', 'mail'][index]} size={12} />{item}</span>)}
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[
                ['search', 'Research', 'Finds relevant sources'],
                ['pulse', 'Analysis', 'Turns data into insight'],
                ['shield', 'Safeguards', 'Keeps people in control'],
              ].map(([icon, title, detail]) => <div key={title} className="rounded-xl border border-line bg-surface/70 p-3">
                <Icon n={icon} size={16} className="mb-2 text-accent" /><div className="text-xs font-semibold">{title}</div><div className="mt-1 text-[10px] leading-4 text-mute">{detail}</div>
              </div>)}
            </div>
            <div className="mt-5 flex items-center gap-2 border-t border-line pt-4 text-[11px] text-mute"><Icon n="lock" size={14} /> Your access follows your organization’s permissions.</div>
          </div>
        </div>
      </section>
    </main>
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

function App() {
  const [user, setUser] = useState(session.get())
  const [showLogin, setShowLogin] = useState(false)
  const [page, setPage] = useState('Chat')
  const [theme, toggle] = useTheme()
  const [pending, setPending] = useState(0)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const staff = user && user.role !== 'employee'
  useEffect(() => {
    if (!staff) return
    const load = () => { if (!document.hidden) api<Approval[]>('/approvals').then(a => setPending(a.filter(x => x.status === 'pending').length)).catch(() => {}) }
    load(); const id = setInterval(load, 10000)
    return () => clearInterval(id)
  }, [staff])
  if (!user) return showLogin
    ? <Login onBack={() => setShowLogin(false)} onLogin={u => { setUser(u); setPage('Chat') }} />
    : <Landing onSignIn={() => setShowLogin(true)} />
  const nav = navFor(user.role)
  const current = nav.some(n => n.id === page) ? page : 'Chat'
  return (
    <div className="app-shell flex h-full">
      {mobileNav && <button aria-label="Close navigation" className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm md:hidden" onClick={() => setMobileNav(false)} />}
      <aside className={`sidebar fixed inset-y-0 left-0 z-50 flex shrink-0 flex-col border-r border-line p-3 transition-[width,transform] duration-300 md:relative md:translate-x-0 ${mobileNav ? 'translate-x-0' : '-translate-x-full'} ${collapsed ? 'md:w-[76px]' : 'md:w-[232px]'} w-[232px]`}>
        <div className="mb-6 flex h-10 items-center gap-3 px-1.5">
          <Logo /><span className={`text-[17px] font-bold tracking-tight ${collapsed ? 'md:hidden' : ''}`}>Orchestra</span>
          <button title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(v => !v)} className="ml-auto hidden rounded-lg border border-line p-1.5 text-mute hover:bg-surface2 hover:text-ink md:block"><Icon n="menu" size={16} /></button>
        </div>
        <nav className="space-y-1">{nav.map(n => <button key={n.id} title={n.label} onClick={() => { setPage(n.id); setMobileNav(false) }}
          className={`nav-item flex w-full items-center gap-3 rounded-xl px-3 text-sm font-medium transition ${n.id === current ? 'active text-ink' : 'text-mute hover:bg-surface2/70 hover:text-ink'}`}>
          <Icon n={n.icon} className={n.id === current ? 'text-accent' : ''} /><span className={collapsed ? 'md:hidden' : ''}>{n.label}</span>
          {n.id === 'Approvals' && pending > 0 && <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-black ${collapsed ? 'md:hidden' : 'ml-auto'}`}>{pending}</span>}
        </button>)}</nav>
        <div className="mt-auto space-y-2">
          <button onClick={toggle} title="Toggle theme" className="nav-item flex w-full items-center gap-3 rounded-xl px-3 text-sm text-mute hover:bg-surface2/70 hover:text-ink"><Icon n={theme === 'dark' ? 'sun' : 'moon'} /><span className={collapsed ? 'md:hidden' : ''}>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span></button>
          <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface/70 p-2">
            <Avatar name={user.username} /><div className={`min-w-0 flex-1 ${collapsed ? 'md:hidden' : ''}`}><div className="truncate text-sm font-semibold">{user.username}</div><RoleBadge role={user.role} /></div>
            <button title="Sign out" className={`rounded-lg p-1.5 text-mute hover:bg-surface2 hover:text-red-400 ${collapsed ? 'md:hidden' : ''}`} onClick={() => { session.set(null); setUser(null) }}><Icon n="logout" size={16} /></button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-auto">
        {current !== 'Chat' && <header className="topbar sticky top-0 z-30 flex items-center border-b border-line px-4 md:px-7">
          <button className="mr-3 rounded-lg p-2 text-mute hover:bg-surface2 md:hidden" onClick={() => setMobileNav(true)} title="Open navigation"><Icon n="menu" /></button>
          <div className="flex min-w-0 items-center gap-2 text-sm"><span className="text-mute">Workspace</span><span className="text-mute/50">/</span><span className="truncate font-semibold">{current === 'Monitoring' ? 'Agent monitoring' : current}</span></div>
          <button onClick={() => setPage('Account')} title="Account" className="ml-auto rounded-full"><Avatar name={user.username} size={32} /></button>
        </header>}
        <div className={current === 'Chat' ? 'h-full' : 'hidden'}><Chat /></div>
        {current !== 'Chat' && <div className="page-enter mx-auto max-w-6xl p-5 md:p-7 lg:p-8"><Suspense fallback={<Skeleton />}>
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
