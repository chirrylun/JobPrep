// Entry frontend project: a quantity stepper, a product search and an email field. Run from packages/code: node --import tsx kits/frontend-shop.ts
import { writeFileSync } from 'node:fs'
import { checkKit } from '../src/kitCheck'

const stepper = {
  starter: `import { useState } from 'react'

export function Stepper({ min = 0, max = 10, onChange }) {
  const [n, setN] = useState(min)
  const go = (next) => {
    setN(next)
    onChange(n)
  }
  return (
    <div>
      <button onClick={() => go(n - 1)}>Decrease</button>
      <span>Quantity: {n}</span>
      <button onClick={() => go(n + 1)}>Increase</button>
    </div>
  )
}`,
  reference: `import { useState } from 'react'

export function Stepper({ min = 0, max = 10, onChange }) {
  const [n, setN] = useState(min)
  const go = (next) => {
    if (next < min || next > max) return
    setN(next)
    onChange(next)
  }
  return (
    <div>
      <button onClick={() => go(n - 1)} disabled={n <= min}>Decrease</button>
      <span aria-live="polite">Quantity: {n}</span>
      <button onClick={() => go(n + 1)} disabled={n >= max}>Increase</button>
    </div>
  )
}`,
}

const list = {
  starter: `import { useState } from 'react'

// products look like { id: 1, name: 'Rice', price: 1500 }
export function ProductList({ products }) {
  return <div></div>
}`,
  reference: `import { useState } from 'react'

export function ProductList({ products }) {
  const [term, setTerm] = useState('')
  const q = term.trim().toLowerCase()
  const shown = products.filter((p) => p.name.toLowerCase().includes(q))
  return (
    <div>
      <label htmlFor="search">Search products</label>
      <input id="search" value={term} onChange={(e) => setTerm(e.target.value)} />
      <p>{shown.length} {shown.length === 1 ? 'product' : 'products'}</p>
      {shown.length === 0 ? <p>No products found</p> : <ul>{shown.map((p) => <li key={p.id}>{p.name}</li>)}</ul>}
    </div>
  )
}`,
  regexTrap: `import { useState } from 'react'

export function ProductList({ products }) {
  const [term, setTerm] = useState('')
  const re = new RegExp(term.trim(), 'i')
  const shown = products.filter((p) => re.test(p.name))
  return (
    <div>
      <label htmlFor="search">Search products</label>
      <input id="search" value={term} onChange={(e) => setTerm(e.target.value)} />
      <p>{shown.length} {shown.length === 1 ? 'product' : 'products'}</p>
      {shown.length === 0 ? <p>No products found</p> : <ul>{shown.map((p) => <li key={p.id}>{p.name}</li>)}</ul>}
    </div>
  )
}`,
  copyTrap: `import { useState } from 'react'

export function ProductList({ products }) {
  const [items] = useState(products)
  const [term, setTerm] = useState('')
  const q = term.trim().toLowerCase()
  const shown = items.filter((p) => p.name.toLowerCase().includes(q))
  return (
    <div>
      <label htmlFor="search">Search products</label>
      <input id="search" value={term} onChange={(e) => setTerm(e.target.value)} />
      <p>{shown.length} {shown.length === 1 ? 'product' : 'products'}</p>
      {shown.length === 0 ? <p>No products found</p> : <ul>{shown.map((p) => <li key={p.id}>{p.name}</li>)}</ul>}
    </div>
  )
}`,
}

const email = {
  starter: `import { useState } from 'react'

export function EmailField({ onSubmit }) {
  return (
    <div>
      <input />
      <button>Subscribe</button>
    </div>
  )
}`,
  reference: `import { useState } from 'react'

export function EmailField({ onSubmit }) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const value = email.trim()
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value)) {
      setError('Enter a valid email address')
      return
    }
    setError('')
    onSubmit(value)
  }
  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor="email">Email address</label>
      <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? 'email-error' : undefined} />
      {error && <p id="email-error" role="alert">{error}</p>}
      <button type="submit">Subscribe</button>
    </form>
  )
}`,
}

const PRODUCTS = [{ id: 1, name: 'Rice', price: 1500 }, { id: 2, name: 'Beans', price: 1200 }, { id: 3, name: 'Garri', price: 800 }]
const btn = (name: string) => ({ role: 'button', name })
const box = (name: string) => ({ role: 'textbox', name })
const items = { role: 'listitem' }
const qty = (n: number) => ({ q: 'count', target: { text: `Quantity: ${n}` }, is: 1 })

export const kit = {
  schemaVersion: 1, id: 'frontend_shop', title: 'Entry frontend project: shop quantity, search and sign-up', track: 'frontend',
  skills: [
    { id: 'debugging', label: 'Finding and fixing bugs' }, { id: 'edge_cases', label: 'Edge cases and messy input' },
    { id: 'building_features', label: 'Building features' }, { id: 'state_data_flow', label: 'State and data flow' }, { id: 'accessibility', label: 'Accessibility' },
  ],
  stages: [
    {
      id: 'fix_stepper', kind: 'component', level: 'entry', title: 'Fix the quantity buttons', minutes: 10, entry: 'Stepper',
      intro: 'A shop page has a box with Decrease and Increase buttons. It shows the wrong thing in some cases.',
      prompt: 'The Stepper lets a customer choose how many of an item to buy. It starts at min. Increase and Decrease change the quantity by 1, and it must never go below min or above max. onChange must be called with the new quantity each time it changes. Find the bugs and fix them.',
      starter: stepper.starter, reference: stepper.reference, traps: [],
      tests: [
        { name: 'Click "Increase" once: the quantity shows 1', skill: 'debugging', props: { onChange: '$spy:onChange' }, steps: [{ click: btn('Increase') }, qty(1)] },
        { name: 'onChange gets the new quantity each time', skill: 'debugging', props: { onChange: '$spy:onChange' }, steps: [{ click: btn('Increase') }, { click: btn('Increase') }, { q: 'calls', spy: 'onChange', is: [[1], [2]] }] },
        { name: 'Decrease lowers the quantity', skill: 'debugging', hidden: true, props: { onChange: '$spy:onChange' }, steps: [{ click: btn('Increase') }, { click: btn('Increase') }, { click: btn('Decrease') }, qty(1), { q: 'calls', spy: 'onChange', is: [[1], [2], [1]] }] },
        { name: 'It never goes below min', skill: 'edge_cases', hidden: true, props: { min: 2, onChange: '$spy:onChange' }, steps: [{ click: btn('Decrease') }, qty(2), { q: 'calls', spy: 'onChange', is: [] }] },
        { name: 'It never goes above max', skill: 'edge_cases', hidden: true, props: { max: 2, onChange: '$spy:onChange' }, steps: [{ click: btn('Increase') }, { click: btn('Increase') }, { click: btn('Increase') }, qty(2), { q: 'calls', spy: 'onChange', is: [[1], [2]] }] },
        { name: 'The button is disabled at the limit', skill: 'accessibility', hidden: true, props: { max: 1, onChange: '$spy:onChange' }, steps: [{ click: btn('Increase') }, { q: 'prop', target: btn('Increase'), name: 'disabled', is: true }] },
      ],
      limits: { timeMs: 1000, memoryMb: 48 },
    },
    {
      id: 'build_search', kind: 'component', level: 'entry', title: 'Build a product search', minutes: 15, entry: 'ProductList',
      intro: 'Customers need to find a product quickly by typing part of its name.',
      prompt: 'Build ProductList. It gets a list of products (each has id, name and price). Show a box labelled "Search products". Show the names of the products that contain what was typed, whatever the capital letters. Above the list show the count, like "2 products" (or "1 product"). When nothing matches, show "No products found" instead of the list. Leading and trailing spaces in the search are ignored.',
      starter: list.starter, reference: list.reference,
      traps: [{ id: 'regex_search', code: list.regexTrap }, { id: 'copies_props', code: list.copyTrap }],
      tests: [
        { name: 'All products show at the start', skill: 'building_features', props: { products: PRODUCTS }, steps: [{ q: 'texts', target: items, is: ['Rice', 'Beans', 'Garri'] }] },
        { name: 'Typing "ri" shows Rice and Garri', skill: 'building_features', props: { products: PRODUCTS }, steps: [{ type: { label: 'Search products' }, text: 'ri' }, { q: 'texts', target: items, is: ['Rice', 'Garri'] }] },
        { name: 'The count is right: "3 products", then "2 products"', skill: 'state_data_flow', props: { products: PRODUCTS }, steps: [{ q: 'text', target: { tag: 'p' }, is: '3 products' }, { type: { label: 'Search products' }, text: 'ri' }, { q: 'text', target: { tag: 'p' }, is: '2 products' }] },
        { name: 'One match says "1 product"', skill: 'state_data_flow', hidden: true, props: { products: PRODUCTS }, steps: [{ type: { label: 'Search products' }, text: 'bea' }, { q: 'text', target: { tag: 'p' }, is: '1 product' }] },
        { name: 'Capital letters do not matter', skill: 'edge_cases', hidden: true, props: { products: PRODUCTS }, steps: [{ type: { label: 'Search products' }, text: 'RICE' }, { q: 'texts', target: items, is: ['Rice'] }] },
        { name: 'Spaces around the search are ignored', skill: 'edge_cases', hidden: true, props: { products: PRODUCTS }, steps: [{ type: { label: 'Search products' }, text: '  rice ' }, { q: 'texts', target: items, is: ['Rice'] }] },
        { name: 'No match shows "No products found"', skill: 'edge_cases', hidden: true, props: { products: PRODUCTS }, steps: [{ type: { label: 'Search products' }, text: 'zzz' }, { q: 'count', target: { text: 'No products found' }, is: 1 }, { q: 'count', target: items, is: 0 }] },
        { name: 'Symbols like "(" do not break the search', skill: 'edge_cases', hidden: true, props: { products: PRODUCTS }, steps: [{ type: { label: 'Search products' }, text: '(' }, { q: 'count', target: { text: 'No products found' }, is: 1 }] },
        { name: 'Clearing the search brings every product back', skill: 'state_data_flow', hidden: true, props: { products: PRODUCTS }, steps: [{ type: { label: 'Search products' }, text: 'ri' }, { set: { label: 'Search products' }, value: '' }, { q: 'texts', target: items, is: ['Rice', 'Beans', 'Garri'] }] },
        { name: 'New products from the page show up', skill: 'state_data_flow', hidden: true, props: { products: PRODUCTS }, steps: [{ rerender: { products: [...PRODUCTS, { id: 4, name: 'Yam', price: 2000 }] } }, { q: 'texts', target: items, is: ['Rice', 'Beans', 'Garri', 'Yam'] }] },
      ],
      limits: { timeMs: 1000, memoryMb: 48 },
    },
    {
      id: 'build_email', kind: 'component', level: 'entry', title: 'Build an email sign-up field', minutes: 15, entry: 'EmailField',
      intro: 'A newsletter box that works with a screen reader and the keyboard.',
      prompt: 'Build EmailField. It is a form with a field labelled "Email address" and a "Subscribe" button. On submit, if the email (spaces trimmed) looks valid, call onSubmit with it. If not, show the message "Enter a valid email address" where a screen reader will announce it, and mark the field as invalid. The message goes away once a valid email is submitted. Pressing Enter in the field must submit too.',
      starter: email.starter, reference: email.reference, traps: [],
      tests: [
        { name: 'The field has the label "Email address"', skill: 'accessibility', props: { onSubmit: '$spy:onSubmit' }, steps: [{ q: 'count', target: box('Email address'), is: 1 }] },
        { name: 'A valid email is sent to onSubmit', skill: 'building_features', props: { onSubmit: '$spy:onSubmit' }, steps: [{ type: { label: 'Email address' }, text: 'ada@example.com' }, { click: btn('Subscribe') }, { q: 'calls', spy: 'onSubmit', is: [['ada@example.com']] }] },
        { name: 'A bad email shows the message and is not sent', skill: 'edge_cases', props: { onSubmit: '$spy:onSubmit' }, steps: [{ type: { label: 'Email address' }, text: 'ada@' }, { click: btn('Subscribe') }, { q: 'text', target: { role: 'alert' }, is: 'Enter a valid email address' }, { q: 'calls', spy: 'onSubmit', is: [] }] },
        { name: 'The field is marked invalid after a bad email', skill: 'accessibility', hidden: true, props: { onSubmit: '$spy:onSubmit' }, steps: [{ type: { label: 'Email address' }, text: 'nope' }, { click: btn('Subscribe') }, { q: 'prop', target: box('Email address'), name: 'aria-invalid', is: true }] },
        { name: 'The message goes away after a valid email', skill: 'state_data_flow', hidden: true, props: { onSubmit: '$spy:onSubmit' }, steps: [{ type: { label: 'Email address' }, text: 'nope' }, { click: btn('Subscribe') }, { set: { label: 'Email address' }, value: 'ada@example.com' }, { click: btn('Subscribe') }, { q: 'count', target: { role: 'alert' }, is: 0 }, { q: 'calls', spy: 'onSubmit', is: [['ada@example.com']] }] },
        { name: 'Spaces around the email are removed', skill: 'edge_cases', hidden: true, props: { onSubmit: '$spy:onSubmit' }, steps: [{ type: { label: 'Email address' }, text: '  ada@example.com ' }, { click: btn('Subscribe') }, { q: 'calls', spy: 'onSubmit', is: [['ada@example.com']] }] },
        { name: 'An empty field shows the message', skill: 'edge_cases', hidden: true, props: { onSubmit: '$spy:onSubmit' }, steps: [{ click: btn('Subscribe') }, { q: 'count', target: { role: 'alert' }, is: 1 }, { q: 'calls', spy: 'onSubmit', is: [] }] },
        { name: 'Pressing Enter in the field submits', skill: 'accessibility', hidden: true, props: { onSubmit: '$spy:onSubmit' }, steps: [{ type: { label: 'Email address' }, text: 'ada@example.com' }, { press: box('Email address'), key: 'Enter' }, { q: 'calls', spy: 'onSubmit', is: [['ada@example.com']] }] },
        { name: 'The button is a real button called "Subscribe"', skill: 'accessibility', hidden: true, props: { onSubmit: '$spy:onSubmit' }, steps: [{ q: 'count', target: btn('Subscribe'), is: 1 }] },
      ],
      limits: { timeMs: 1000, memoryMb: 48 },
    },
  ],
}

if (process.argv[1]?.endsWith('frontend-shop.ts')) {
  const r = await checkKit(kit)
  console.log(JSON.stringify({ ok: r.ok, problems: r.problems, warnings: r.warnings, skillUnits: r.skillUnits, timings: r.timings }, null, 1))
  if (r.ok) { writeFileSync(new URL('./frontend-shop.json', import.meta.url), JSON.stringify(kit)); console.log('written') }
}
