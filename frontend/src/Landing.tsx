import { Icon, Logo } from './ui'

const features = [
  ['bolt', 'Multi-agent teamwork', 'A supervisor plans each request and routes it to research, data, report and email agents.'],
  ['docs', 'Answers with sources', 'Every answer cites the document, page or sheet it came from, so it can be checked.'],
  ['shield', 'Role-based access', 'Employees, managers and admins only see the documents and data their role allows.'],
  ['check', 'Human approval', 'Emails and record changes wait for a person to approve before anything happens.'],
  ['pulse', 'Live monitoring', 'Follow every step, tool call, token and cost as the agents work.'],
  ['layers', 'Private by design', 'Your files stay in your workspace and are searched with permission checks.'],
]
const steps = [['1', 'Ask', 'Type a question or a task in plain language.'], ['2', 'Agents work', 'Specialist agents search documents, analyse data and draft.'], ['3', 'Verify', 'A verification agent checks the answer against the evidence.'], ['4', 'Approve', 'Sensitive actions pause until a manager approves.']]
const roles = [['Employee', 'Ask questions about company policies and get answers with sources.'], ['Manager', 'Manage documents, review approvals and watch performance.'], ['Admin', 'Full access: users, every document, all activity and errors.']]

export default function Landing({ onStart }: { onStart: () => void }) {
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  return (
    <div className="h-full overflow-y-auto scroll-smooth">
      <header className="glass sticky top-0 z-30 border-0 border-b">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-3.5">
          <Logo size={36} /><span className="text-lg font-bold tracking-wide">Orchestra</span>
          <nav className="ml-8 hidden gap-1 text-[15px] font-medium text-mute md:flex">{[['features', 'Features'], ['how', 'How it works'], ['roles', 'Roles']].map(([id, t]) => <button key={id} onClick={() => go(id)} className="rounded-lg px-3 py-1.5 transition hover:bg-surface2 hover:text-ink">{t}</button>)}</nav>
          <button className="btn ml-auto" onClick={onStart}>Sign in<Icon n="arrow" size={16} /></button>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <div className="float-slow pointer-events-none absolute -left-24 top-0 h-96 w-96 rounded-full opacity-30 blur-3xl" style={{ background: 'var(--accent)' }} />
        <div className="float-slow pointer-events-none absolute -right-24 top-40 h-96 w-96 rounded-full opacity-20 blur-3xl" style={{ background: 'var(--accent2)', animationDelay: '-4s' }} />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-16 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
          <div className="stagger">
            <span className="chip mb-6 border-line bg-surface2 !text-[13px] !px-3 !py-1"><span className="live-dot" />Enterprise AI workspace</span>
            <h1 className="text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.4rem]">Your company knowledge, <span className="grad-text">answered by a team of AI agents.</span></h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-mute">Ask across policies and data, get work drafted, and keep every sensitive action under human control.</p>
            <div className="mt-9 flex flex-wrap gap-3"><button className="btn !px-6 !py-3 !text-base" onClick={onStart}>Get started<Icon n="arrow" size={18} /></button><button className="btn btn-ghost !px-6 !py-3 !text-base" onClick={() => go('how')}>See how it works</button></div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-mute">{['Sources on every answer', 'Role-based access', 'Human approval'].map(t => <span key={t} className="flex items-center gap-1.5"><Icon n="check" size={15} className="text-accent2" />{t}</span>)}</div>
          </div>
          <div className="card relative p-5 fade-in" style={{ boxShadow: 'var(--shadow-lg)' }} aria-hidden>
            <div className="mb-4 flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-red-400/70" /><i className="h-2.5 w-2.5 rounded-full bg-amber-400/70" /><i className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" /><span className="ml-3 text-xs text-mute">Assistant</span></div>
            <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md px-4 py-2.5 text-sm text-white" style={{ background: 'linear-gradient(135deg, var(--accent), var(--accent2))' }}>How many days of annual leave do employees get?</div>
            <div className="mt-4 flex gap-3"><div className="grad-bg grid h-8 w-8 shrink-0 place-items-center rounded-xl text-white"><Icon n="spark" size={16} /></div>
              <div className="min-w-0 flex-1 rounded-2xl border border-line bg-surface2/60 p-4 text-sm leading-relaxed">Full-time employees get <b>20 days</b> of paid annual leave each year <span className="rounded bg-accent/15 px-1 text-xs font-bold text-accent">1</span>.
                <div className="mt-3 flex flex-wrap gap-2 text-xs"><span className="chip border-line bg-surface !text-xs">hr_policy.pdf · page 1</span><span className="chip border-emerald-500/25 bg-emerald-500/10 !text-xs text-emerald-500">Verified</span></div></div></div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs text-mute">{['Research', 'Verification', 'Answer'].map((t, i) => <div key={t} className="rounded-xl border border-line bg-surface2/50 py-2"><span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${['bg-emerald-500', 'bg-orange-500', 'bg-indigo-400'][i]}`} />{t}</div>)}</div>
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl px-5 py-16">
        <p className="eyebrow text-center">Features</p><h2 className="mt-2 text-center text-3xl font-bold tracking-tight">Everything a trusted AI assistant needs</h2>
        <div className="stagger mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{features.map(([i, t, d]) => <div key={t} className="card card-pad card-hover"><span className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-accent/12 text-accent"><Icon n={i} size={20} /></span><h3 className="text-base font-semibold">{t}</h3><p className="mt-1.5 text-[15px] leading-relaxed text-mute">{d}</p></div>)}</div>
      </section>

      <section id="how" className="border-y border-line bg-surface/50">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <p className="eyebrow text-center">How it works</p><h2 className="mt-2 text-center text-3xl font-bold tracking-tight">From question to verified answer</h2>
          <div className="mt-10 grid gap-4 md:grid-cols-4">{steps.map(([n, t, d]) => <div key={n} className="relative rounded-2xl border border-line bg-surface p-5"><span className="grad-bg mb-3 grid h-9 w-9 place-items-center rounded-full text-sm font-bold text-white">{n}</span><h3 className="font-semibold">{t}</h3><p className="mt-1 text-[15px] leading-relaxed text-mute">{d}</p></div>)}</div>
        </div>
      </section>

      <section id="roles" className="mx-auto max-w-6xl px-5 py-16">
        <p className="eyebrow text-center">Roles</p><h2 className="mt-2 text-center text-3xl font-bold tracking-tight">The right access for everyone</h2>
        <div className="mt-10 grid gap-4 md:grid-cols-3">{roles.map(([t, d]) => <div key={t} className="card card-pad"><h3 className="text-lg font-semibold">{t}</h3><p className="mt-2 text-[15px] leading-relaxed text-mute">{d}</p></div>)}</div>
        <div className="grad-bg mt-14 rounded-3xl px-6 py-12 text-center text-white"><h2 className="text-2xl font-bold sm:text-3xl">Ready to try Orchestra?</h2><p className="mx-auto mt-2 max-w-md text-white/85">Sign in with your workspace account to start asking.</p>
          <button onClick={onStart} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 shadow-lg transition hover:-translate-y-0.5">Sign in<Icon n="arrow" size={18} /></button></div>
      </section>
      <footer className="border-t border-line py-7 text-center text-sm text-mute">Nexora Technologies · Intelligent Enterprise AI Agent</footer>
    </div>
  )
}