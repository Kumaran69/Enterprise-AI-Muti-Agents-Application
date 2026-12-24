import { lazy, Suspense, type ReactNode, type SVGProps } from 'react'

const MarkdownLazy = lazy(() => import('react-markdown'))
export function Md({ children, streaming = false }: { children: string; streaming?: boolean }) {
  return <div className={`md ${streaming ? 'caret' : ''}`}><Suspense fallback={<div className="shimmer h-4 w-2/3" />}><MarkdownLazy>{children}</MarkdownLazy></Suspense></div>
}

const paths: Record<string, string> = {
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z',
  docs: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5ZM14 3v5h5M9 13h6M9 17h6',
  check: 'M20 6 9 17l-5-5',
  shield: 'M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6l-8-3Z',
  pulse: 'M3 12h4l3-8 4 16 3-8h4',
  users: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM21 19v-1a4 4 0 0 0-3-3.9M16 4.1a3.5 3.5 0 0 1 0 6.8',
  user: 'M20 21v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  send: 'M5 12h14M13 6l6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  upload: 'M12 16V4m0 0L7 9m5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  mail: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm0 1 8 6 8-6',
  db: 'M12 8c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3ZM4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  lock: 'M6 11V8a6 6 0 1 1 12 0v3M5 11h14v10H5z',
  spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  x: 'M6 6l12 12M18 6 6 18',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z',
  coin: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.5C9.5 8.4 10.6 8 12 8s2.5.6 2.5 1.7c0 2.3-5 1.3-5 3.8 0 1.1 1.1 1.7 2.5 1.7s2.5-.4 2.5-1.5M12 6.5V8m0 8v1.5',
  menu: 'M4 6h16M4 12h16M4 18h16',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  warn: 'M12 3 2 20h20L12 3ZM12 10v4M12 17v.5',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5ZM14 3v5h5',
}
export function Icon({ n, size = 18, ...p }: { n: keyof typeof paths | string; size?: number } & SVGProps<SVGSVGElement>) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}><path d={paths[n] ?? paths.file} /></svg>
}

export function Logo({ size = 34 }: { size?: number }) {
  return <div className="grid place-items-center rounded-[11px] text-white shadow-lg" style={{ width: size, height: size, background: 'linear-gradient(135deg, var(--accent), var(--accent2))' }}>
    <svg width={size * .6} height={size * .6} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="12" cy="12" r="5" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg></div>
}

const roleStyle: Record<string, string> = { admin: 'bg-rose-500/12 text-rose-400 border-rose-500/25', manager: 'bg-amber-500/12 text-amber-500 border-amber-500/25', employee: 'bg-sky-500/12 text-sky-500 border-sky-500/25' }
export const RoleBadge = ({ role }: { role: string }) => <span className={`chip capitalize ${roleStyle[role] ?? ''}`}>{role}</span>

const visStyle: Record<string, [string, string]> = { company: ['Whole company', 'bg-emerald-500/12 text-emerald-500 border-emerald-500/25'], managers: ['Managers only', 'bg-amber-500/12 text-amber-500 border-amber-500/25'], private: ['Private', 'bg-violet-500/12 text-violet-400 border-violet-500/25'] }
export const VisBadge = ({ v }: { v: string }) => <span className={`chip ${visStyle[v]?.[1] ?? ''}`}>{visStyle[v]?.[0] ?? v}</span>

const statusStyle: Record<string, string> = { running: 'bg-sky-500/12 text-sky-500 border-sky-500/25', completed: 'bg-emerald-500/12 text-emerald-500 border-emerald-500/25', executed: 'bg-emerald-500/12 text-emerald-500 border-emerald-500/25',
  awaiting_approval: 'bg-amber-500/12 text-amber-500 border-amber-500/25', pending: 'bg-amber-500/12 text-amber-500 border-amber-500/25', failed: 'bg-red-500/12 text-red-400 border-red-500/25', rejected: 'bg-red-500/12 text-red-400 border-red-500/25', cancelled: 'bg-zinc-500/15 text-mute border-line' }
export const StatusChip = ({ s }: { s: string }) => <span className={`chip ${statusStyle[s] ?? 'bg-surface2 text-mute border-line'}`}>{s.replace('_', ' ')}</span>

export function Avatar({ name, size = 34 }: { name: string; size?: number }) {
  const h = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360
  return <div className="grid shrink-0 place-items-center rounded-full font-semibold text-white" style={{ width: size, height: size, fontSize: size * .38, background: `linear-gradient(135deg, hsl(${h} 70% 55%), hsl(${(h + 50) % 360} 70% 45%))` }}>{name.slice(0, 2).toUpperCase()}</div>
}

export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-end justify-between gap-3 fade-in"><div><h1 className="text-2xl font-bold tracking-tight">{title}</h1>{sub && <p className="mt-1 text-sm text-mute">{sub}</p>}</div>{children}</div>
}

export function Empty({ icon, title, sub }: { icon: string; title: string; sub?: string }) {
  return <div className="card grid place-items-center px-6 py-14 text-center"><div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-surface2 text-mute"><Icon n={icon} size={22} /></div>
    <div className="font-semibold">{title}</div>{sub && <p className="mt-1 max-w-sm text-sm text-mute">{sub}</p>}</div>
}

export const Skeleton = ({ rows = 3 }: { rows?: number }) => <div className="space-y-3">{Array.from({ length: rows }, (_, i) => <div key={i} className="shimmer h-16" />)}</div>

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'error' | 'ok'; children: ReactNode }) {
  const c = kind === 'error' ? 'border-red-500/30 bg-red-500/10 text-red-400' : kind === 'ok' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500' : 'border-amber-500/30 bg-amber-500/10 text-amber-500'
  return <div className={`fade-in rounded-xl border px-3.5 py-2.5 text-sm ${c}`}>{children}</div>
}

export const permissions: Record<string, { can: string[]; cannot: string[] }> = {
  employee: { can: ['Ask questions answered from company documents', 'Analyze company sales and support data', 'Draft emails (sent only after approval)', 'Review your own task history'], cannot: ['Open the Documents section', 'Read managers-only or confidential files', 'Read or change customer records', 'Approve actions or view monitoring'] },
  manager: { can: ['Everything an employee can do', 'Upload and manage documents (private, managers, company)', 'Read managers-only documents', 'Read customer records and propose changes', 'Approve or reject agent actions and view monitoring'], cannot: ['Read private files of other people', 'Manage users'] },
  admin: { can: ['Everything a manager can do', 'Manage users and roles', 'Read and remove every document, including private ones', 'Open any user\'s task and approve any request', 'Stop or delete any conversation'], cannot: [] },
}
