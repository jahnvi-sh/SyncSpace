import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { io } from 'socket.io-client'
import { api } from './api'

const COLUMNS = [['TODO', '📝 To do'], ['IN_PROGRESS', '⚡ In progress'], ['DONE', '✅ Done']]

const fail = (e: Error) => alert(e.message)
const values = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault()
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
}

// Loads data again whenever the path or the live "version" changes.
function useData<T = any>(path: string | null, version: number) {
  const [state, setState] = useState<{ path: string | null; data?: T }>({ path: null })
  useEffect(() => {
    let active = true
    if (path) api<T>(path).then(data => active && setState({ path, data })).catch(() => active && setState({ path }))
    return () => { active = false }
  }, [path, version])
  return state.path === path ? state.data : undefined
}

// A one-line "create" form. Input is cleared only after the server accepts it.
function Add({ label, onAdd, type = 'text' }: { label: string; type?: string; onAdd: (v: string) => Promise<unknown> }) {
  return (
    <form className="add" onSubmit={e => {
      const form = e.currentTarget
      const { v } = values(e)
      onAdd(v).then(() => form.reset()).catch(fail)
    }}>
      <input name="v" type={type} placeholder={label} required minLength={2} />
      <button>＋</button>
    </form>
  )
}

function Auth({ onUser }: { onUser: (u: any) => void }) {
  const [isNew, setNew] = useState(false)
  return (
    <form className="card auth" onSubmit={e => {
      api(isNew ? '/auth/register' : '/auth/login', 'POST', values(e)).then(d => onUser(d.user)).catch(fail)
    }}>
      <h1>✨ SyncSpace</h1>
      {isNew && <input name="name" placeholder="Name" required minLength={2} />}
      <input name="email" type="email" placeholder="Email" required />
      <input name="password" type="password" placeholder="Password" required minLength={isNew ? 8 : 1} />
      <button>{isNew ? 'Create account' : 'Log in'}</button>
      <a onClick={() => setNew(!isNew)}>{isNew ? 'I already have an account' : 'Create a new account'}</a>
    </form>
  )
}

function TaskModal({ task, members, version, close, refresh }: any) {
  const comments = useData(`/tasks/${task.id}/comments?limit=50`, version)?.comments ?? []
  const initial: Record<string, string> = {
    title: task.title, description: task.description ?? '', priority: task.priority,
    assigneeId: task.assigneeId ?? '', dueDate: task.dueDate?.slice(0, 10) ?? '',
  }
  const [start] = useState(initial)
  return (
    <div className="overlay" onClick={close}>
      <div className="card modal" onClick={e => e.stopPropagation()}>
        <form onSubmit={e => {
          // Send only what you changed, so a teammate's other edits are not overwritten.
          const changed = Object.entries(values(e)).filter(([k, v]) => v !== start[k])
          const body = Object.fromEntries(changed.map(([k, v]) => [k, v || null]))
          if (!changed.length) return close()
          api(`/tasks/${task.id}`, 'PATCH', body).then(() => { refresh(); close() }).catch(fail)
        }}>
          <input name="title" defaultValue={start.title} required minLength={2} />
          <textarea name="description" defaultValue={start.description} placeholder="Description" />
          <select name="priority" defaultValue={start.priority}>
            <option>LOW</option><option>MEDIUM</option><option>HIGH</option>
          </select>
          <select name="assigneeId" defaultValue={start.assigneeId}>
            <option value="">Unassigned</option>
            {members.map((m: any) => <option key={m.user.id} value={m.user.id}>{m.user.name}</option>)}
          </select>
          <input name="dueDate" type="date" defaultValue={start.dueDate} />
          <button>Save</button>
          <button type="button" className="danger" onClick={() => {
            if (confirm('Delete this task?')) api(`/tasks/${task.id}`, 'DELETE').then(() => { refresh(); close() }).catch(fail)
          }}>Delete</button>
        </form>
        <h3>💬 Comments</h3>
        {comments.map((c: any) => <p key={c.id}><b>{c.author?.name}</b> {c.content}</p>)}
        <Add label="Write a comment" onAdd={content => api(`/tasks/${task.id}/comments`, 'POST', { content }).then(refresh)} />
      </div>
    </div>
  )
}

function Home({ user, logout }: { user: any; logout: () => void }) {
  const [version, setVersion] = useState(0)
  const [wsId, setWs] = useState('')
  const [projectId, setProject] = useState('')
  const [taskId, setTask] = useState('')
  const [panel, setPanel] = useState('')
  const refresh = useCallback(() => setVersion(v => v + 1), [])

  const workspaces = useData('/workspaces', version) ?? []
  const workspace = useData(wsId ? `/workspaces/${wsId}` : null, version)
  const projects = useData(wsId ? `/workspaces/${wsId}/projects` : null, version) ?? []
  const tasks: any[] = useData(projectId ? `/projects/${projectId}/tasks` : null, version) ?? []
  const notes = useData('/notifications?limit=20', version)
  const activity = useData(wsId && panel === 'activity' ? `/workspaces/${wsId}/activity?limit=30` : null, version)
  const task = tasks.find(t => t.id === taskId)

  // Real time: any server event means "fetch the true data again".
  useEffect(() => {
    const socket = io()
    socket.on('connect', () => {
      if (wsId) socket.emit('workspace:join', { workspaceId: wsId })
      refresh()
    })
    socket.onAny(refresh)
    return () => { socket.disconnect() }
  }, [wsId, refresh])

  const move = (id: string, status: string) => {
    const current = tasks.find(t => t.id === id)
    if (!current || current.status === status) return
    const position = tasks.filter(t => t.status === status).length
    api(`/tasks/${id}/move`, 'PATCH', { status, position }).then(refresh).catch(fail)
  }
  const toggle = (name: string) => setPanel(panel === name ? '' : name)

  return (
    <div className="layout">
      <aside>
        <h2>✨ SyncSpace</h2>
        <small>WORKSPACES</small>
        {workspaces.map((w: any) => (
          <button key={w.id} className={w.id === wsId ? 'item on' : 'item'}
            onClick={() => { setWs(w.id); setProject('') }}>🏠 {w.name}</button>
        ))}
        <Add label="New workspace" onAdd={name => api('/workspaces', 'POST', { name }).then(refresh)} />
        {wsId && <>
          <small>PROJECTS</small>
          {projects.map((p: any) => (
            <button key={p.id} className={p.id === projectId ? 'item on' : 'item'} onClick={() => setProject(p.id)}>📁 {p.name}</button>
          ))}
          <Add label="New project" onAdd={name => api(`/workspaces/${wsId}/projects`, 'POST', { name }).then(refresh)} />
          <small>MEMBERS</small>
          {workspace?.members.map((m: any) => <span key={m.id}>👤 {m.user.name} · {m.role.toLowerCase()}</span>)}
          <Add label="Invite by email" type="email" onAdd={email => api(`/workspaces/${wsId}/members`, 'POST', { email }).then(refresh)} />
        </>}
      </aside>

      <main>
        <header>
          <span>Hi, {user.name} 👋</span>
          <button onClick={() => toggle('notes')}>🔔 {notes?.unreadCount || ''}</button>
          {wsId && <button onClick={() => toggle('activity')}>🕘 Activity</button>}
          <button onClick={() => {
            const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
            document.documentElement.dataset.theme = localStorage.theme = next
          }}>🌓</button>
          <button onClick={logout}>Log out</button>
        </header>

        {panel === 'notes' && <section className="card panel">
          <button onClick={() => api('/notifications/read-all', 'PATCH').then(refresh).catch(fail)}>Mark all read</button>
          {notes?.notifications.map((n: any) => <p key={n.id}>{n.readAt ? '' : '🟣 '}<b>{n.title}</b> {n.message}</p>)}
        </section>}
        {panel === 'activity' && <section className="card panel">
          {activity?.activities.map((a: any) => (
            <p key={a.id}><b>{a.actor?.name}</b> {a.details ?? a.action}<br /><small>{new Date(a.createdAt).toLocaleString()}</small></p>
          ))}
        </section>}

        {!projectId ? <p className="empty">🌸 Pick or create a workspace, then a project.</p> : (
          <div className="board" key={projectId}>
            {COLUMNS.map(([status, label]) => (
              <div key={status} className="column" onDragOver={e => e.preventDefault()}
                onDrop={e => move(e.dataTransfer.getData('text'), status)}>
                <h3>{label}</h3>
                {tasks.filter(t => t.status === status).map(t => (
                  <div key={t.id} className="card task" draggable
                    onDragStart={e => e.dataTransfer.setData('text', t.id)} onClick={() => setTask(t.id)}>
                    <b>{t.title}</b>
                    <small>{t.priority} · {t.assignee?.name ?? 'Unassigned'} · 💬 {t._count?.comments ?? 0}</small>
                    <select value={t.status} onClick={e => e.stopPropagation()} onChange={e => move(t.id, e.target.value)}>
                      {COLUMNS.map(([s, l]) => <option key={s} value={s}>{l}</option>)}
                    </select>
                  </div>
                ))}
                <Add label="New task" onAdd={title => api(`/projects/${projectId}/tasks`, 'POST', { title, status }).then(refresh)} />
              </div>
            ))}
          </div>
        )}
      </main>
      {task && <TaskModal key={task.id} task={task} members={workspace?.members ?? []}
        version={version} refresh={refresh} close={() => setTask('')} />}
    </div>
  )
}

export default function App() {
  const [user, setUser] = useState<any>()
  useEffect(() => {
    document.documentElement.dataset.theme = localStorage.theme ?? 'light'
    api('/auth/me').then(d => setUser(d.user)).catch(() => setUser(null))
  }, [])
  if (user === undefined) return <p className="empty">Loading…</p>
  if (!user) return <Auth onUser={setUser} />
  return <Home user={user} logout={() => api('/auth/logout', 'POST').then(() => setUser(null)).catch(fail)} />
}
