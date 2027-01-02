// Junior frontend project: a cart total to read, a profile page to review, a broken to-do list, a user list that loads from a server, accessible tabs, and tests for a discount helper.
// Run from packages/code: node --import tsx kits/frontend-junior.ts
import { writeFileSync } from 'node:fs'
import { checkKit } from '../src/kitCheck'

const btn = (name: string) => ({ role: 'button', name })
const box = (name: string) => ({ role: 'textbox', name })
const tab = (name: string) => ({ role: 'tab', name })
const boxes = (name: string) => ({ role: 'checkbox', name })
const items = { role: 'listitem' }

const todos = {
  starter: `import { useState } from 'react'

export function TodoList() {
  const [todos, setTodos] = useState([])
  const [text, setText] = useState('')

  const add = (e) => {
    e.preventDefault()
    todos.push({ id: todos.length + 1, title: text, done: false })
    setTodos(todos)
  }
  const toggle = (id) => {
    setTodos(todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t)))
  }
  const remove = (id) => {
    setTodos(todos.filter((t) => t.id !== id))
  }
  const left = todos.filter((t) => t.done).length

  return (
    <form onSubmit={add}>
      <label htmlFor="todo">New task</label>
      <input id="todo" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="submit">Add</button>
      <p>{left} left</p>
      <ul>
        {todos.map((t) => (
          <li key={t.id}>
            <label>
              <input type="checkbox" checked={t.done} onChange={() => toggle(t.id)} />
              {t.title}
            </label>
            <button type="button" onClick={() => remove(t.id)}>Delete {t.title}</button>
          </li>
        ))}
      </ul>
    </form>
  )
}`,
  reference: `import { useRef, useState } from 'react'

export function TodoList() {
  const [todos, setTodos] = useState([])
  const [text, setText] = useState('')
  const nextId = useRef(1)

  const add = (e) => {
    e.preventDefault()
    const title = text.trim()
    if (!title) return
    setTodos([...todos, { id: nextId.current++, title, done: false }])
    setText('')
  }
  const toggle = (id) => {
    setTodos(todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t)))
  }
  const remove = (id) => {
    setTodos(todos.filter((t) => t.id !== id))
  }
  const left = todos.filter((t) => !t.done).length

  return (
    <form onSubmit={add}>
      <label htmlFor="todo">New task</label>
      <input id="todo" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="submit">Add</button>
      <p>{left} left</p>
      <ul>
        {todos.map((t) => (
          <li key={t.id}>
            <label>
              <input type="checkbox" checked={t.done} onChange={() => toggle(t.id)} />
              {t.title}
            </label>
            <button type="button" onClick={() => remove(t.id)}>Delete {t.title}</button>
          </li>
        ))}
      </ul>
    </form>
  )
}`,
}

const users = {
  starter: `import { useEffect, useState } from 'react'

// The server answers GET /api/users with a list like [{ id: 1, name: 'Ada' }]
export function UserList() {
  return <div></div>
}`,
  reference: `import { useEffect, useState } from 'react'

export function UserList() {
  const [state, setState] = useState({ status: 'loading', users: [] })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const ctl = new AbortController()
    setState({ status: 'loading', users: [] })
    fetch('/api/users', { signal: ctl.signal })
      .then((r) => {
        if (!r.ok) throw new Error('Bad answer')
        return r.json()
      })
      .then((users) => setState({ status: 'done', users }))
      .catch((e) => {
        if (e.name !== 'AbortError') setState({ status: 'error', users: [] })
      })
    return () => ctl.abort()
  }, [attempt])

  if (state.status === 'loading') return <p>Loading users...</p>
  if (state.status === 'error') {
    return (
      <div>
        <p role="alert">Could not load users</p>
        <button onClick={() => setAttempt((n) => n + 1)}>Try again</button>
      </div>
    )
  }
  if (state.users.length === 0) return <p>No users yet</p>
  return (
    <div>
      <p>{state.users.length} {state.users.length === 1 ? 'user' : 'users'}</p>
      <ul>{state.users.map((u) => <li key={u.id}>{u.name}</li>)}</ul>
    </div>
  )
}`,
  noStatus: `import { useEffect, useState } from 'react'

export function UserList() {
  const [state, setState] = useState({ status: 'loading', users: [] })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const ctl = new AbortController()
    setState({ status: 'loading', users: [] })
    fetch('/api/users', { signal: ctl.signal })
      .then((r) => r.json())
      .then((users) => setState({ status: 'done', users }))
      .catch((e) => {
        if (e.name !== 'AbortError') setState({ status: 'error', users: [] })
      })
    return () => ctl.abort()
  }, [attempt])

  if (state.status === 'loading') return <p>Loading users...</p>
  if (state.status === 'error') {
    return (
      <div>
        <p role="alert">Could not load users</p>
        <button onClick={() => setAttempt((n) => n + 1)}>Try again</button>
      </div>
    )
  }
  if (!state.users.length) return <p>No users yet</p>
  return (
    <div>
      <p>{state.users.length} {state.users.length === 1 ? 'user' : 'users'}</p>
      <ul>{state.users.map((u) => <li key={u.id}>{u.name}</li>)}</ul>
    </div>
  )
}`,
  noAbort: `import { useEffect, useState } from 'react'

export function UserList() {
  const [state, setState] = useState({ status: 'loading', users: [] })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    setState({ status: 'loading', users: [] })
    fetch('/api/users')
      .then((r) => {
        if (!r.ok) throw new Error('Bad answer')
        return r.json()
      })
      .then((users) => setState({ status: 'done', users }))
      .catch(() => setState({ status: 'error', users: [] }))
  }, [attempt])

  if (state.status === 'loading') return <p>Loading users...</p>
  if (state.status === 'error') {
    return (
      <div>
        <p role="alert">Could not load users</p>
        <button onClick={() => setAttempt((n) => n + 1)}>Try again</button>
      </div>
    )
  }
  if (state.users.length === 0) return <p>No users yet</p>
  return (
    <div>
      <p>{state.users.length} {state.users.length === 1 ? 'user' : 'users'}</p>
      <ul>{state.users.map((u) => <li key={u.id}>{u.name}</li>)}</ul>
    </div>
  )
}`,
  noRetry: `import { useEffect, useState } from 'react'

export function UserList() {
  const [state, setState] = useState({ status: 'loading', users: [] })

  useEffect(() => {
    const ctl = new AbortController()
    fetch('/api/users', { signal: ctl.signal })
      .then((r) => {
        if (!r.ok) throw new Error('Bad answer')
        return r.json()
      })
      .then((users) => setState({ status: 'done', users }))
      .catch((e) => {
        if (e.name !== 'AbortError') setState({ status: 'error', users: [] })
      })
    return () => ctl.abort()
  }, [])

  if (state.status === 'loading') return <p>Loading users...</p>
  if (state.status === 'error') {
    return (
      <div>
        <p role="alert">Could not load users</p>
        <button onClick={() => window.location.reload()}>Try again</button>
      </div>
    )
  }
  if (state.users.length === 0) return <p>No users yet</p>
  return (
    <div>
      <p>{state.users.length} {state.users.length === 1 ? 'user' : 'users'}</p>
      <ul>{state.users.map((u) => <li key={u.id}>{u.name}</li>)}</ul>
    </div>
  )
}`,
}

const tabs = {
  starter: `import { useState } from 'react'

// tabs look like [{ id: 'details', label: 'Details', content: 'Size and weight' }]
export function Tabs({ tabs }) {
  return <div></div>
}`,
  reference: `import { useRef, useState } from 'react'

export function Tabs({ tabs }) {
  const [active, setActive] = useState(0)
  const refs = useRef([])

  const go = (i) => {
    const next = (i + tabs.length) % tabs.length
    setActive(next)
    refs.current[next]?.focus()
  }
  const onKeyDown = (e, i) => {
    if (e.key === 'ArrowRight') go(i + 1)
    if (e.key === 'ArrowLeft') go(i - 1)
  }

  return (
    <div>
      <div role="tablist">
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => (refs.current[i] = el)}
            role="tab"
            id={'tab-' + t.id}
            aria-selected={i === active}
            aria-controls={'panel-' + t.id}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={'panel-' + tabs[active].id} aria-labelledby={'tab-' + tabs[active].id}>
        {tabs[active].content}
      </div>
    </div>
  )
}`,
  noWrap: `import { useRef, useState } from 'react'

export function Tabs({ tabs }) {
  const [active, setActive] = useState(0)
  const refs = useRef([])

  const go = (i) => {
    if (i < 0 || i >= tabs.length) return
    setActive(i)
    refs.current[i]?.focus()
  }
  const onKeyDown = (e, i) => {
    if (e.key === 'ArrowRight') go(i + 1)
    if (e.key === 'ArrowLeft') go(i - 1)
  }

  return (
    <div>
      <div role="tablist">
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => (refs.current[i] = el)}
            role="tab"
            id={'tab-' + t.id}
            aria-selected={i === active}
            aria-controls={'panel-' + t.id}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={'panel-' + tabs[active].id} aria-labelledby={'tab-' + tabs[active].id}>
        {tabs[active].content}
      </div>
    </div>
  )
}`,
  noFocus: `import { useState } from 'react'

export function Tabs({ tabs }) {
  const [active, setActive] = useState(0)

  const go = (i) => setActive((i + tabs.length) % tabs.length)
  const onKeyDown = (e, i) => {
    if (e.key === 'ArrowRight') go(i + 1)
    if (e.key === 'ArrowLeft') go(i - 1)
  }

  return (
    <div>
      <div role="tablist">
        {tabs.map((t, i) => (
          <button
            key={t.id}
            role="tab"
            id={'tab-' + t.id}
            aria-selected={i === active}
            aria-controls={'panel-' + t.id}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={'panel-' + tabs[active].id} aria-labelledby={'tab-' + tabs[active].id}>
        {tabs[active].content}
      </div>
    </div>
  )
}`,
  noTabIndex: `import { useRef, useState } from 'react'

export function Tabs({ tabs }) {
  const [active, setActive] = useState(0)
  const refs = useRef([])

  const go = (i) => {
    const next = (i + tabs.length) % tabs.length
    setActive(next)
    refs.current[next]?.focus()
  }
  const onKeyDown = (e, i) => {
    if (e.key === 'ArrowRight') go(i + 1)
    if (e.key === 'ArrowLeft') go(i - 1)
  }

  return (
    <div>
      <div role="tablist">
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => (refs.current[i] = el)}
            role="tab"
            id={'tab-' + t.id}
            aria-selected={i === active}
            aria-controls={'panel-' + t.id}
            onClick={() => setActive(i)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={'panel-' + tabs[active].id} aria-labelledby={'tab-' + tabs[active].id}>
        {tabs[active].content}
      </div>
    </div>
  )
}`,
}

const USERS = [{ id: 1, name: 'Ada' }, { id: 2, name: 'Tunde' }, { id: 3, name: 'Chidi' }]
const TABS = [
  { id: 'details', label: 'Details', content: 'Size and weight' },
  { id: 'reviews', label: 'Reviews', content: 'What buyers said' },
  { id: 'delivery', label: 'Delivery', content: 'Lagos in 2 days' },
]
const list = (u: unknown) => ({ url: '/api/users', json: u })
const CART = [{ name: 'Rice', price: 4500, qty: 2 }, { name: 'Oil', price: 3200, qty: 1 }, { name: 'Salt', price: 300, qty: 0 }]

export const kit = {
  schemaVersion: 1, id: 'frontend_junior', title: 'Junior frontend project: cart total, profile page, to-do list, user list, tabs and discount tests', track: 'frontend',
  skills: [
    { id: 'reading_code', label: 'Reading code' }, { id: 'debugging', label: 'Finding and fixing bugs' }, { id: 'edge_cases', label: 'Edge cases and messy input' },
    { id: 'building_features', label: 'Building features' }, { id: 'state_data_flow', label: 'State and data flow' }, { id: 'accessibility', label: 'Accessibility' }, { id: 'writing_tests', label: 'Writing tests' },
  ],
  stages: [
    {
      id: 'read_cart', kind: 'read', level: 'junior', title: 'Read a cart total', minutes: 6, entry: 'cartTotal',
      intro: 'A shop page uses this function to work out what a customer pays.',
      code: `function cartTotal(items, code) {
  let subtotal = 0
  for (const it of items) {
    if (it.qty > 0) subtotal += it.price * it.qty
  }
  let discount = 0
  if (code === 'SAVE10' && subtotal >= 5000) discount = Math.round(subtotal * 0.1)
  const freeShip = code === 'FREESHIP' || subtotal >= 20000
  const shipping = subtotal === 0 || freeShip ? 0 : 1500
  return { subtotal, discount, shipping, total: subtotal - discount + shipping }
}`,
      items: [
        { args: [CART, ''], skill: 'reading_code' },
        { args: [CART, 'SAVE10'], skill: 'reading_code' },
        { args: [CART, 'FREESHIP'], skill: 'reading_code' },
        { args: [[{ name: 'Tea', price: 1200, qty: 2 }], 'SAVE10'], skill: 'reading_code' },
        { args: [[], 'SAVE10'], skill: 'edge_cases' },
        { args: [[{ name: 'Rice', price: 4500, qty: 0 }], ''], skill: 'edge_cases' },
        { args: [[{ name: 'Generator', price: 25000, qty: 1 }], 'SAVE10'], skill: 'edge_cases' },
      ],
      limits: { timeMs: 1000, memoryMb: 32 },
    },
    {
      id: 'review_profile', kind: 'review', level: 'junior', title: 'Find the bugs in a profile page', minutes: 6, skill: 'debugging',
      intro: 'This page loads one person by id and shows their name and tags. Some people have no tags yet. It has several mistakes.',
      code: `function Profile({ userId }) {
  const [user, setUser] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    fetch('/api/users/' + userId)
      .then((r) => r.json())
      .then((data) => setUser(data))
      .catch(setError)
  }, [])
  if (!user) return <p>Loading...</p>
  if (error) return <p>{error.message}</p>
  return (
    <div>
      <h2>{user.name}</h2>
      {user.tags.map((t) => <span key={t}>{t}</span>)}
    </div>
  )
}`,
      badLines: [6, 9, 10, 15],
    },
    {
      id: 'fix_todos', kind: 'component', level: 'junior', title: 'Fix the to-do list', minutes: 12, entry: 'TodoList',
      intro: 'A to-do page lets people add tasks, tick them off and delete them. Several things go wrong.',
      prompt: 'TodoList has a box labelled "New task" and an "Add" button. Adding a task puts it in the list and empties the box. A blank task (or one with only spaces) is not added, and spaces around a task are removed. Each task has a checkbox and a "Delete" button. The line above the list says how many tasks are not done yet, like "2 left". Find the bugs and fix them.',
      starter: todos.starter, reference: todos.reference, traps: [],
      tests: [
        { name: 'Adding "Buy rice" puts it in the list', skill: 'debugging', steps: [{ type: { label: 'New task' }, text: 'Buy rice' }, { click: btn('Add') }, { q: 'count', target: boxes('Buy rice'), is: 1 }] },
        { name: 'The box is empty after adding', skill: 'debugging', steps: [{ type: { label: 'New task' }, text: 'Buy rice' }, { click: btn('Add') }, { q: 'value', target: box('New task'), is: '' }] },
        { name: 'Two new tasks say "2 left", ticking one says "1 left"', skill: 'state_data_flow', steps: [{ type: { label: 'New task' }, text: 'Buy rice' }, { click: btn('Add') }, { type: { label: 'New task' }, text: 'Pay NEPA' }, { click: btn('Add') }, { q: 'text', target: { tag: 'p' }, is: '2 left' }, { click: boxes('Buy rice') }, { q: 'text', target: { tag: 'p' }, is: '1 left' }] },
        { name: 'A blank task is not added', skill: 'edge_cases', hidden: true, steps: [{ click: btn('Add') }, { q: 'count', target: items, is: 0 }] },
        { name: 'A task with only spaces is not added', skill: 'edge_cases', hidden: true, steps: [{ type: { label: 'New task' }, text: '   ' }, { click: btn('Add') }, { q: 'count', target: items, is: 0 }] },
        { name: 'Spaces around a task are removed', skill: 'edge_cases', hidden: true, steps: [{ type: { label: 'New task' }, text: '  Call Tunde ' }, { click: btn('Add') }, { q: 'count', target: boxes('Call Tunde'), is: 1 }] },
        { name: 'Deleting removes only that task', skill: 'debugging', hidden: true, steps: [{ type: { label: 'New task' }, text: 'Buy rice' }, { click: btn('Add') }, { type: { label: 'New task' }, text: 'Pay NEPA' }, { click: btn('Add') }, { click: btn('Delete Buy rice') }, { q: 'names', target: { role: 'checkbox' }, is: ['Pay NEPA'] }] },
        { name: 'Adding after deleting does not remove two tasks later', skill: 'state_data_flow', hidden: true, steps: [{ type: { label: 'New task' }, text: 'A' }, { click: btn('Add') }, { type: { label: 'New task' }, text: 'B' }, { click: btn('Add') }, { click: btn('Delete A') }, { type: { label: 'New task' }, text: 'C' }, { click: btn('Add') }, { click: btn('Delete C') }, { q: 'names', target: { role: 'checkbox' }, is: ['B'] }] },
        { name: 'A ticked task stays ticked after another is added', skill: 'state_data_flow', hidden: true, steps: [{ type: { label: 'New task' }, text: 'A' }, { click: btn('Add') }, { click: boxes('A') }, { type: { label: 'New task' }, text: 'B' }, { click: btn('Add') }, { q: 'prop', target: boxes('A'), name: 'checked', is: true }, { q: 'text', target: { tag: 'p' }, is: '1 left' }] },
      ],
      limits: { timeMs: 1000, memoryMb: 48 },
    },
    {
      id: 'build_users', kind: 'component', level: 'junior', title: 'Build a user list that loads from the server', minutes: 18, entry: 'UserList',
      intro: 'A page lists people from the server. The server can be slow, or fail.',
      prompt: 'Build UserList. When it appears, it asks the server for GET /api/users once. While waiting, show "Loading users...". When the list arrives, show the count above the names, like "3 users" (or "1 user"), with one list item per name. An empty list shows "No users yet". If the server answers with an error, or the network fails, show "Could not load users" where a screen reader will announce it, with a "Try again" button that asks again. If the page closes while the request is still waiting, cancel the request.',
      starter: users.starter, reference: users.reference,
      traps: [{ id: 'ignores_error_status', code: users.noStatus }, { id: 'never_cancels', code: users.noAbort }, { id: 'retry_reloads_page', code: users.noRetry }],
      tests: [
        { name: 'It says "Loading users..." while waiting', skill: 'building_features', net: [{ url: '/api/users', json: USERS, delay: 500 }], steps: [{ q: 'count', target: { text: 'Loading users...' }, is: 1 }] },
        { name: 'The names show once the list arrives', skill: 'building_features', net: [list(USERS)], steps: [{ wait: 100 }, { q: 'texts', target: items, is: ['Ada', 'Tunde', 'Chidi'] }] },
        { name: 'The count says "3 users"', skill: 'state_data_flow', net: [list(USERS)], steps: [{ wait: 100 }, { q: 'text', target: { tag: 'p' }, is: '3 users' }] },
        { name: 'One person says "1 user"', skill: 'edge_cases', hidden: true, net: [list([USERS[0]])], steps: [{ wait: 100 }, { q: 'text', target: { tag: 'p' }, is: '1 user' }] },
        { name: 'An empty list says "No users yet"', skill: 'edge_cases', hidden: true, net: [list([])], steps: [{ wait: 100 }, { q: 'count', target: { text: 'No users yet' }, is: 1 }, { q: 'count', target: items, is: 0 }] },
        { name: 'A server error shows "Could not load users"', skill: 'edge_cases', hidden: true, net: [{ url: '/api/users', status: 500, json: { error: 'down' } }], steps: [{ wait: 100 }, { q: 'text', target: { role: 'alert' }, is: 'Could not load users' }, { q: 'count', target: items, is: 0 }] },
        { name: 'A network failure shows "Could not load users"', skill: 'edge_cases', hidden: true, net: [{ url: '/api/users', fail: true }], steps: [{ wait: 100 }, { q: 'text', target: { role: 'alert' }, is: 'Could not load users' }] },
        { name: '"Try again" asks again and shows the names', skill: 'state_data_flow', hidden: true, net: [{ url: '/api/users', status: 500, json: { error: 'down' } }, list(USERS)], steps: [{ wait: 100 }, { click: btn('Try again') }, { wait: 100 }, { q: 'texts', target: items, is: ['Ada', 'Tunde', 'Chidi'] }, { q: 'count', target: { role: 'alert' }, is: 0 }] },
        { name: 'It asks the server only once', skill: 'state_data_flow', hidden: true, net: [list(USERS)], steps: [{ wait: 100 }, { q: 'fetches', is: ['GET /api/users'] }] },
        { name: 'Closing the page cancels the waiting request', skill: 'state_data_flow', hidden: true, net: [{ url: '/api/users', json: USERS, delay: 500 }], steps: [{ unmount: true }, { q: 'fetches', is: ['GET /api/users [aborted]'] }] },
      ],
      limits: { timeMs: 1000, memoryMb: 48 },
    },
    {
      id: 'build_tabs', kind: 'component', level: 'junior', title: 'Build tabs that work with the keyboard', minutes: 15, entry: 'Tabs',
      intro: 'A product page has tabs for Details, Reviews and Delivery. Some customers use the keyboard or a screen reader.',
      prompt: 'Build Tabs. It gets a list of tabs, each with id, label and content. Show a row of tabs and the content of the selected tab only. The first tab is selected at the start. Clicking a tab selects it. Make it work for a screen reader: the row is a tablist, each tab has the role "tab" and says whether it is selected, and the content sits in a tabpanel. With the keyboard, the Right arrow selects the next tab and the Left arrow selects the previous one. At the ends it goes round to the other end, and keyboard focus moves to the tab that was selected. Only the selected tab can be reached with the Tab key.',
      starter: tabs.starter, reference: tabs.reference,
      traps: [{ id: 'no_wrap', code: tabs.noWrap }, { id: 'focus_stays', code: tabs.noFocus }, { id: 'all_tabs_tabbable', code: tabs.noTabIndex }],
      tests: [
        { name: 'The three tabs are marked as tabs', skill: 'accessibility', props: { tabs: TABS }, steps: [{ q: 'count', target: { role: 'tab' }, is: 3 }] },
        { name: 'The first tab is selected and shows its content', skill: 'building_features', props: { tabs: TABS }, steps: [{ q: 'prop', target: tab('Details'), name: 'aria-selected', is: true }, { q: 'text', target: { role: 'tabpanel' }, is: 'Size and weight' }] },
        { name: 'Clicking "Reviews" shows the reviews', skill: 'building_features', props: { tabs: TABS }, steps: [{ click: tab('Reviews') }, { q: 'text', target: { role: 'tabpanel' }, is: 'What buyers said' }] },
        { name: 'Only one tabpanel is on the page', skill: 'building_features', hidden: true, props: { tabs: TABS }, steps: [{ click: tab('Delivery') }, { q: 'count', target: { role: 'tabpanel' }, is: 1 }, { q: 'text', target: { role: 'tabpanel' }, is: 'Lagos in 2 days' }] },
        { name: 'Tabs that are not selected say so', skill: 'accessibility', hidden: true, props: { tabs: TABS }, steps: [{ q: 'prop', target: tab('Reviews'), name: 'aria-selected', is: false }, { click: tab('Reviews') }, { q: 'prop', target: tab('Details'), name: 'aria-selected', is: false }, { q: 'prop', target: tab('Reviews'), name: 'aria-selected', is: true }] },
        { name: 'The tabs sit in a tablist', skill: 'accessibility', hidden: true, props: { tabs: TABS }, steps: [{ q: 'count', target: { role: 'tablist' }, is: 1 }] },
        { name: 'The Right arrow selects the next tab', skill: 'accessibility', hidden: true, props: { tabs: TABS }, steps: [{ press: tab('Details'), key: 'ArrowRight' }, { q: 'prop', target: tab('Reviews'), name: 'aria-selected', is: true }, { q: 'text', target: { role: 'tabpanel' }, is: 'What buyers said' }] },
        { name: 'Focus moves to the selected tab', skill: 'accessibility', hidden: true, props: { tabs: TABS }, steps: [{ press: tab('Details'), key: 'ArrowRight' }, { q: 'focused', is: 'Reviews' }] },
        { name: 'The Right arrow on the last tab goes to the first', skill: 'edge_cases', hidden: true, props: { tabs: TABS }, steps: [{ click: tab('Delivery') }, { press: tab('Delivery'), key: 'ArrowRight' }, { q: 'prop', target: tab('Details'), name: 'aria-selected', is: true }] },
        { name: 'The Left arrow on the first tab goes to the last', skill: 'edge_cases', hidden: true, props: { tabs: TABS }, steps: [{ press: tab('Details'), key: 'ArrowLeft' }, { q: 'prop', target: tab('Delivery'), name: 'aria-selected', is: true }] },
        { name: 'Only the selected tab can be reached with the Tab key', skill: 'accessibility', hidden: true, props: { tabs: TABS }, steps: [{ q: 'prop', target: tab('Details'), name: 'tabIndex', is: 0 }, { q: 'prop', target: tab('Reviews'), name: 'tabIndex', is: -1 }] },
      ],
      limits: { timeMs: 1000, memoryMb: 48 },
    },
    {
      id: 'test_discount', kind: 'test', level: 'junior', title: 'Write tests for a discount helper', minutes: 10, skill: 'writing_tests', entry: 'applyDiscount',
      intro: 'A shop page uses this to show the price after a percentage off.',
      prompt: 'This function works correctly. It takes a price in naira and a percentage off, and returns the new price rounded to 2 decimal places. A percentage below 0 counts as 0, and above 100 counts as 100. Write test cases for it. Choose cases that would catch a mistake if someone changed the code later.',
      code: `function applyDiscount(price, percent) {
  const p = Math.min(Math.max(percent, 0), 100)
  return Math.round(price * (100 - p)) / 100
}`,
      bugs: [
        { id: 'no_upper_limit', code: `function applyDiscount(price, percent) {\n  const p = Math.max(percent, 0)\n  return Math.round(price * (100 - p)) / 100\n}`, catchWith: [1000, 150] },
        { id: 'no_lower_limit', code: `function applyDiscount(price, percent) {\n  const p = Math.min(percent, 100)\n  return Math.round(price * (100 - p)) / 100\n}`, catchWith: [1000, -10] },
        { id: 'no_rounding', code: `function applyDiscount(price, percent) {\n  const p = Math.min(Math.max(percent, 0), 100)\n  return (price * (100 - p)) / 100\n}`, catchWith: [9.99, 15] },
        { id: 'returns_the_discount', code: `function applyDiscount(price, percent) {\n  const p = Math.min(Math.max(percent, 0), 100)\n  return Math.round(price * p) / 100\n}`, catchWith: [1000, 10] },
        { id: 'zero_is_free', code: `function applyDiscount(price, percent) {\n  if (!percent) return 0\n  const p = Math.min(Math.max(percent, 0), 100)\n  return Math.round(price * (100 - p)) / 100\n}`, catchWith: [500, 0] },
        { id: 'rounds_down', code: `function applyDiscount(price, percent) {\n  const p = Math.min(Math.max(percent, 0), 100)\n  return Math.floor(price * (100 - p)) / 100\n}`, catchWith: [10.5, 15] },
      ],
      maxCases: 10, limits: { timeMs: 1000, memoryMb: 32 },
    },
  ],
}

if (process.argv[1]?.endsWith('frontend-junior.ts')) {
  const r = await checkKit(kit)
  console.log(JSON.stringify({ ok: r.ok, problems: r.problems, warnings: r.warnings, skillUnits: r.skillUnits, timings: r.timings }, null, 1))
  if (r.ok) { writeFileSync(new URL('./frontend-junior.json', import.meta.url), JSON.stringify(kit)); console.log('written') }
}
