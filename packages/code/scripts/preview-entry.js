// The live preview inside the candidate's sandboxed frame. It is a convenience only: marking happens on the server.
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { transform } from 'sucrase'

let root = null, calls = []
const logEl = () => document.getElementById('log')
const show = (v) => { try { return JSON.stringify(v) } catch { return String(v) } }

class Boundary extends React.Component {
  constructor(p) { super(p); this.state = { err: null } }
  static getDerivedStateFromError(err) { return { err } }
  render() { return this.state.err ? React.createElement('pre', { className: 'err' }, 'Your component crashed: ' + this.state.err.message) : this.props.children }
}

// A pretend network for the preview, using the same answers the checks use.
function fakeFetch(rules) {
  const used = new Set()
  return (url, opt = {}) => new Promise((resolve, reject) => {
    const method = String(opt.method || 'GET').toUpperCase()
    const hits = (rules || []).filter((r) => r.url === String(url) && (r.method || 'GET').toUpperCase() === method)
    const rule = hits.find((r) => !used.has(r)) || hits[hits.length - 1]
    if (rule) used.add(rule)
    const done = () => {
      if (rule && rule.fail) return reject(new TypeError('Failed to fetch'))
      const status = rule ? rule.status || 200 : 404, body = rule ? rule.json : { error: 'not found' }
      resolve({ ok: status < 300, status, json: async () => JSON.parse(JSON.stringify(body)), text: async () => JSON.stringify(body) })
    }
    const signal = opt.signal
    if (signal && signal.aborted) return reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }))
    const t = setTimeout(done, rule ? rule.delay || 0 : 0)
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })) })
  })
}

function spyProps(props) {
  const out = {}
  for (const [k, v] of Object.entries(props || {})) {
    out[k] = typeof v === 'string' && v.startsWith('$spy:')
      ? (...a) => { calls.push(`${v.slice(5)}(${a.map((x) => (x && x.nativeEvent ? '[event]' : show(x))).join(', ')})`); calls = calls.slice(-6); if (logEl()) logEl().textContent = calls.length ? 'Calls: ' + calls.join('  ') : '' }
      : v
  }
  return out
}

window.__render = ({ code, entry, props, net }) => {
  const mount = document.getElementById('root')
  try {
    if (root) root.unmount()
    root = null; calls = []; if (logEl()) logEl().textContent = ''
    const js = transform(code, { transforms: ['jsx', 'imports', 'typescript'], jsxRuntime: 'classic', production: true }).code
    const exports = {}
    const require = (n) => { if (n === 'react') return React; throw new Error("Only 'react' can be imported here.") }
    window.fetch = fakeFetch(net)
    new Function('React', 'require', 'exports', js)(React, require, exports)
    const Comp = exports[entry] || exports.default
    if (typeof Comp !== 'function') throw new Error(`There is no component called ${entry}. Export it: export function ${entry}() { … }`)
    root = createRoot(mount)
    root.render(React.createElement(Boundary, null, React.createElement(Comp, spyProps(props))))
  } catch (e) {
    mount.innerHTML = ''
    const pre = document.createElement('pre'); pre.className = 'err'; pre.textContent = String(e.message || e).slice(0, 400); mount.appendChild(pre)
  }
}
window.addEventListener('message', (e) => { if (e.source === window.parent && e.data && e.data.type === 'render') window.__render(e.data) })
window.parent.postMessage({ type: 'ready' }, '*')
