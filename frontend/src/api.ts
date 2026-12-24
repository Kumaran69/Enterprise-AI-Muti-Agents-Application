export type User = { token: string; username: string; role: 'admin' | 'manager' | 'employee' }
export type Citation = { n: number; filename: string; location: string; snippet: string }
export type Log = { id: number; agent: string; kind: string; message: string; data: any; duration_ms: number }
export type Approval = { id: number; task_id: number; action: string; payload: any; status: string; result: string; decided_by: string; requested_by?: string }
export type Task = { id: number; conversation_id: string; query: string; status: string; answer: string; citations: Citation[]; plan: string[]; latency_ms: number; tokens_in: number; tokens_out: number; cost_usd: number; logs?: Log[]; approvals?: Approval[]; partial?: string }
export type Doc = { id: number; filename: string; visibility: string; chunks: number; owner_id: number; owner?: string }

export const session = {
  get(): User | null { try { return JSON.parse(localStorage.getItem('user') || 'null') } catch { return null } },
  set(u: User | null) { u ? localStorage.setItem('user', JSON.stringify(u)) : localStorage.removeItem('user') },
}

export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${session.get()?.token ?? ''}` }
  if (typeof init.body === 'string') headers['Content-Type'] = 'application/json'
  const r = await fetch('/api' + path, { ...init, headers })
  if (r.status === 401 && path !== '/auth/login') { session.set(null); location.reload() }
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? r.statusText)
  return r.status === 204 ? (undefined as T) : r.json()
}

/** Follow a running task over Server-Sent Events. Reconnects until the task finishes or `signal` aborts. */
export async function streamTask(id: number, onUpdate: (t: Task) => void, signal: AbortSignal) {
  while (!signal.aborted) {
    try {
      const r = await fetch(`/api/tasks/${id}/stream`, { signal, headers: { Authorization: `Bearer ${session.get()?.token ?? ''}` } })
      if (r.status === 401) { session.set(null); location.reload(); return }
      if (!r.ok || !r.body) throw new Error(r.statusText)
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
      let buf = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += value
        const events = buf.split('\n\n'); buf = events.pop()!
        for (const e of events) if (e.startsWith('data: ')) {
          const t: Task = JSON.parse(e.slice(6)); onUpdate(t)
          if (t.status !== 'running') return
        }
      }
    } catch { if (signal.aborted) return }
    await new Promise(res => setTimeout(res, 1500))
  }
}
