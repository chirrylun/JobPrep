// Runs inside the sandbox, before React. Plain JavaScript on purpose (no build step).
// The host sends one step at a time and reads back what the step saw. Expected answers never enter the sandbox.
(function () {
  var G = globalThis, stringify = JSON.stringify, parse = JSON.parse, keys = Object.keys, slice = Array.prototype.slice
  var state = { now: 0, until: 0, seq: 0, timers: [], counts: {}, calls: {}, fetches: [], focus: null, typed: {}, root: null, Comp: null, props: {}, rules: [], store: {}, entry: 'App' }
  var START = 1700000000000

  // ---- a clock that only moves when a step says so. It must exist before React loads, because React's scheduler keeps hold of setTimeout.
  function addTimer(fn, ms, every, args) {
    var d = Math.max(0, +ms || 0)
    var t = { id: ++state.seq, at: state.now + d, fn: fn, args: args, every: every ? Math.max(1, d) : 0 }
    state.timers.push(t); return t.id
  }
  G.setTimeout = function (fn, ms) { return addTimer(fn, ms, false, slice.call(arguments, 2)) }
  G.setInterval = function (fn, ms) { return addTimer(fn, ms, true, slice.call(arguments, 2)) }
  G.clearTimeout = G.clearInterval = function (id) { state.timers = state.timers.filter(function (t) { return t.id !== id }) }
  G.queueMicrotask = function (f) { Promise.resolve().then(f) }
  Date.now = function () { return START + state.now }

  G.__boot = function () {
    var base = G.__R.React.default || G.__R.React, TR = G.__R.TR
    G.IS_REACT_ACT_ENVIRONMENT = true

    // The production renderer has no act(). Work React schedules goes through the fake clock, so running the due timers does the same job.
    function act(fn) { fn() }
    function tick() {
      var best = null
      for (var i = 0; i < state.timers.length; i++) {
        var t = state.timers[i]
        if (t.at <= state.until && (!best || t.at < best.at || (t.at === best.at && t.id < best.id))) best = t
      }
      if (!best) { if (state.until > state.now) state.now = state.until; return false }
      if (best.at > state.now) state.now = best.at
      if (best.every) best.at = state.now + best.every
      else state.timers = state.timers.filter(function (x) { return x !== best })
      best.fn.apply(null, best.args || [])
      return true
    }
    function flush() { var n = 0; while (tick() && n++ < 2000); }

    // ---- counting renders without touching the candidate's code
    var wrapped = new Map()
    function counted(f) {
      var w = wrapped.get(f)
      if (!w) {
        var name = f.displayName || f.name || 'Anonymous'
        w = function (a, b) { state.counts[name] = (state.counts[name] || 0) + 1; return f(a, b) }
        w.displayName = name
        if (f.defaultProps) w.defaultProps = f.defaultProps
        wrapped.set(f, w)
      }
      return w
    }
    var isClass = function (f) { return f.prototype && f.prototype.isReactComponent }
    var P = Object.assign({}, base)
    P.createElement = function (type) {
      var a = slice.call(arguments)
      if (typeof type === 'function' && !isClass(type)) a[0] = counted(type)
      return base.createElement.apply(base, a)
    }
    P.memo = function (f, cmp) { return base.memo(typeof f === 'function' && !isClass(f) ? counted(f) : f, cmp) }
    P.forwardRef = function (f) { return base.forwardRef(counted(f)) }
    G.React = P
    G.exports = {}
    G.require = function (n) { if (n === 'react') return P; throw new Error("Only 'react' can be imported here.") }

    // ---- a small browser stand-in: storage, network, abort
    G.localStorage = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(state.store, k) ? state.store[k] : null },
      setItem: function (k, v) { state.store[k] = String(v) }, removeItem: function (k) { delete state.store[k] }, clear: function () { state.store = {} },
    }
    G.window = G; G.document = { title: '' }
    G.addEventListener = G.removeEventListener = G.document.addEventListener = G.document.removeEventListener = function () {}
    function AbortSignal() { this.aborted = false; this._l = [] }
    AbortSignal.prototype.addEventListener = function (t, f) { if (t === 'abort') this._l.push(f) }
    AbortSignal.prototype.removeEventListener = function (t, f) { this._l = this._l.filter(function (x) { return x !== f }) }
    G.AbortController = function () { this.signal = new AbortSignal() }
    G.AbortController.prototype.abort = function () { var s = this.signal; if (s.aborted) return; s.aborted = true; s._l.slice().forEach(function (f) { f({ type: 'abort' }) }) }
    function abortError() { var e = new Error('The operation was aborted.'); e.name = 'AbortError'; return e }
    var copy = function (v) { return v === undefined ? undefined : parse(stringify(v)) }
    G.fetch = function (url, opt) {
      opt = opt || {}
      var method = String(opt.method || 'GET').toUpperCase(), u = String(url)
      var entry = { method: method, url: u, body: opt.body, aborted: false }
      state.fetches.push(entry)
      var hits = state.rules.filter(function (r) { return r.url === u && (r.method || 'GET').toUpperCase() === method })
      var rule = hits.filter(function (r) { return !r.used })[0] || hits[hits.length - 1]
      if (rule) rule.used = true
      return new Promise(function (resolve, reject) {
        var done = false, signal = opt.signal
        if (signal && signal.aborted) { entry.aborted = true; return reject(abortError()) }
        if (signal) signal.addEventListener('abort', function () { if (done) return; done = true; entry.aborted = true; reject(abortError()) })
        addTimer(function () {
          if (done) return
          done = true
          if (rule && rule.fail) return reject(new TypeError('Failed to fetch'))
          var status = rule ? (rule.status || 200) : 404, body = rule ? rule.json : { error: 'not found' }
          resolve({
            ok: status >= 200 && status < 300, status: status, statusText: '', headers: { get: function () { return null } },
            json: function () { return Promise.resolve(copy(body)) }, text: function () { return Promise.resolve(stringify(body)) },
          })
        }, rule ? rule.delay || 0 : 0, false, [])
      })
    }

    // ---- looking at the tree the way a person (or a screen reader) would
    var INPUT_ROLE = { checkbox: 'checkbox', radio: 'radio', button: 'button', submit: 'button', reset: 'button', range: 'slider', search: 'searchbox', number: 'spinbutton' }
    var TAG_ROLE = { button: 'button', textarea: 'textbox', select: 'combobox', ul: 'list', ol: 'list', li: 'listitem', img: 'img', nav: 'navigation', main: 'main', form: 'form', table: 'table', tr: 'row', td: 'cell', th: 'columnheader', header: 'banner', footer: 'contentinfo', aside: 'complementary', dialog: 'dialog', progress: 'progressbar', option: 'option', h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading', h5: 'heading', h6: 'heading' }
    function hosts() { return state.root.root.findAll(function (n) { return typeof n.type === 'string' }, { deep: true }) }
    function text(n) { return typeof n === 'string' ? n : n.children.map(text).join('') }
    var norm = function (s) { return String(s).replace(/\s+/g, ' ').trim() }
    function roleOf(n) {
      var p = n.props
      if (p.role) return p.role
      if (n.type === 'a') return p.href !== undefined ? 'link' : null
      if (n.type === 'input') return INPUT_ROLE[p.type || 'text'] || 'textbox'
      if (n.type === 'img') return p.alt === '' ? 'presentation' : 'img'
      return TAG_ROLE[n.type] || null
    }
    function byId(id) { return hosts().filter(function (h) { return h.props.id === id })[0] }
    function labelFor(n) {
      var all = hosts(), id = n.props.id
      for (var i = 0; i < all.length; i++) if (all[i].type === 'label' && id && all[i].props.htmlFor === id) return norm(text(all[i]))
      for (var p = n.parent; p; p = p.parent) if (p.type === 'label') return norm(text(p))
      return null
    }
    function nameOf(n) {
      var p = n.props
      if (p['aria-label']) return norm(p['aria-label'])
      if (p['aria-labelledby']) return norm(String(p['aria-labelledby']).split(' ').map(function (i) { var e = byId(i); return e ? text(e) : '' }).join(' '))
      var tag = n.type
      if (tag === 'input' || tag === 'select' || tag === 'textarea') {
        if ((p.type === 'button' || p.type === 'submit' || p.type === 'reset') && p.value) return norm(p.value)
        var l = labelFor(n); if (l) return l
        return norm(p.placeholder || p.title || '')
      }
      if (tag === 'img') return norm(p.alt || p.title || '')
      return norm(text(n)) || norm(p.title || '')
    }
    function hidden(n) {
      for (var x = n; x; x = x.parent) if (typeof x.type === 'string' && (x.props['aria-hidden'] === true || x.props['aria-hidden'] === 'true' || x.props.hidden === true)) return true
      return false
    }
    function isInside(a, b) { for (var x = a.parent; x; x = x.parent) if (x === b) return true; return false }
    function desc(n) { return String(n.props['aria-label'] || n.props.id || n.props.name || n.type) }
    function find(t) {
      if (typeof t === 'string') t = { text: t }
      var all = hosts(), test = function (n) {
        var p = n.props
        if (t.tag && n.type !== t.tag) return false
        if (t.id && p.id !== t.id) return false
        if (t.testid && p['data-testid'] !== t.testid) return false
        if (t.placeholder && p.placeholder !== t.placeholder) return false
        if (t.role) { if (roleOf(n) !== t.role || hidden(n)) return false }
        if (t.name !== undefined && nameOf(n).toLowerCase() !== norm(t.name).toLowerCase()) return false
        if (t.label !== undefined && (p['aria-label'] ? norm(p['aria-label']) : (labelFor(n) || '')).toLowerCase() !== norm(t.label).toLowerCase()) return false
        if (t.text !== undefined && norm(text(n)) !== norm(t.text)) return false
        if (t.textHas !== undefined && norm(text(n)).indexOf(norm(t.textHas)) < 0) return false
        return true
      }
      var hit = all.filter(test)
      // A text match means the innermost element that holds the text, not every wrapper around it.
      if (t.text !== undefined || t.textHas !== undefined) hit = hit.filter(function (n) { return !hit.some(function (o) { return o !== n && isInside(o, n) }) })
      return hit
    }
    function one(t) {
      var list = find(t), n = list[t.nth || 0]
      if (!n) throw new Error('Could not find ' + stringify(t))
      return n
    }

    // ---- doing things the way the browser would
    function plain(v, d) {
      if (v === null || v === undefined) return null
      var ty = typeof v
      if (ty === 'function' || ty === 'symbol') return '[function]'
      if (ty !== 'object') return v
      if (v.__evt) return { event: v.type }
      if (d > 4) return null
      if (Array.isArray(v)) return v.map(function (x) { return plain(x, d + 1) })
      var o = {}; keys(v).forEach(function (k) { o[k] = plain(v[k], d + 1) }); return o
    }
    function spies(props) {
      var out = {}
      keys(props || {}).forEach(function (k) {
        var v = props[k]
        if (typeof v === 'string' && v.indexOf('$spy:') === 0) {
          var name = v.slice(5); state.calls[name] = state.calls[name] || []
          out[k] = function () { state.calls[name].push(slice.call(arguments).map(function (a) { return plain(a, 0) })); return undefined }
        } else out[k] = v
      })
      return out
    }
    function target(n) {
      var p = n.props, key = hosts().indexOf(n)
      var value = p.value !== undefined ? p.value : state.typed[key] !== undefined ? state.typed[key] : (p.defaultValue !== undefined ? p.defaultValue : '')
      return { value: value, checked: !!p.checked, name: p.name, id: p.id, type: p.type, tagName: String(n.type).toUpperCase() }
    }
    var disabledTag = { button: 1, input: 1, select: 1, textarea: 1 }
    function fire(n, name, extra) {
      if (disabledTag[n.type] && n.props.disabled) return { defaultPrevented: true }
      var stopped = false
      var e = Object.assign({ __evt: true, type: name.slice(2).toLowerCase(), target: target(n), defaultPrevented: false, bubbles: true }, extra || {})
      e.preventDefault = function () { e.defaultPrevented = true }
      e.stopPropagation = function () { stopped = true }
      e.persist = function () {}
      e.isDefaultPrevented = function () { return e.defaultPrevented }
      for (var x = n; x && !stopped; x = x.parent) {
        if (typeof x.type === 'string' && typeof x.props[name] === 'function') { e.currentTarget = target(x); x.props[name](e) }
      }
      return e
    }
    function up(n, test) { for (var x = n; x; x = x.parent) if (typeof x.type === 'string' && test(x)) return x; return null }
    function submitFrom(n) {
      var f = up(n, function (x) { return x.type === 'form' })
      if (f && typeof f.props.onSubmit === 'function') fire(f, 'onSubmit')
    }
    function focusOn(n) {
      var d = desc(n)
      if (state.focus === d) return
      var old = state.focus
      state.focus = d
      if (old) { var prev = hosts().filter(function (h) { return desc(h) === old })[0]; if (prev) fire(prev, 'onBlur') }
      fire(n, 'onFocus')
    }
    function focusable(h) {
      if (hidden(h) || (disabledTag[h.type] && h.props.disabled)) return false
      var ti = h.props.tabIndex
      if (ti !== undefined && +ti < 0) return false
      return h.type === 'button' || h.type === 'select' || h.type === 'textarea' || (h.type === 'input' && h.props.type !== 'hidden') || (h.type === 'a' && h.props.href !== undefined) || (ti !== undefined && +ti >= 0)
    }
    function click(n) {
      if (disabledTag[n.type] && n.props.disabled) return
      var e = fire(n, 'onClick'), p = n.props
      if (n.type === 'input' && (p.type === 'checkbox' || p.type === 'radio') && !e.defaultPrevented) fire(n, 'onChange', { target: Object.assign(target(n), { checked: p.type === 'radio' ? true : !p.checked }) })
      else if (n.type === 'label' && !e.defaultPrevented) {
        var c = p.htmlFor ? byId(p.htmlFor) : hosts().filter(function (h) { return h.type === 'input' && isInside(h, n) })[0]
        if (c) click(c)
      } else if (!e.defaultPrevented) {
        var b = up(n, function (x) { return (x.type === 'button' && (x.props.type === undefined || x.props.type === 'submit')) || (x.type === 'input' && x.props.type === 'submit') })
        if (b && !b.props.disabled) submitFrom(b)
      }
      if (focusable(n)) focusOn(n)
    }
    function press(n, key) {
      var d = fire(n, 'onKeyDown', { key: key })
      if (!d.defaultPrevented) {
        if (key === 'Enter' && (n.type === 'button' || n.type === 'a')) click(n)
        else if (key === 'Enter' && n.type === 'input') submitFrom(n)
      }
      var u = fire(n, 'onKeyUp', { key: key })
      if (key === ' ' && n.type === 'button' && !u.defaultPrevented) click(n)
    }
    function typeInto(n, s) {
      if (disabledTag[n.type] && n.props.disabled) return
      focusOn(n)
      for (var i = 0; i < s.length; i++) {
        var cur = hosts().filter(function (h) { return desc(h) === desc(n) && h.type === n.type })[0] || n
        var v = String(target(cur).value) + s[i], key = hosts().indexOf(cur)
        fire(cur, 'onKeyDown', { key: s[i] })
        state.typed[key] = v
        fire(cur, 'onChange', { target: Object.assign(target(cur), { value: v }) })
        flush()
        fire(cur, 'onKeyUp', { key: s[i] })
      }
    }
    function setValue(n, v) {
      focusOn(n); state.typed[hosts().indexOf(n)] = v
      fire(n, 'onChange', { target: Object.assign(target(n), { value: v }) })
    }
    function tab(back) {
      var f = hosts().filter(focusable), i = -1
      for (var k = 0; k < f.length; k++) if (desc(f[k]) === state.focus) i = k
      var next = f[back ? (i <= 0 ? f.length - 1 : i - 1) : (i + 1) % f.length]
      if (next) focusOn(next)
    }
    function mount(props) {
      state.props = props || {}
      var Comp = G.exports[state.entry] || (state.entry === 'default' ? G.exports.default : undefined)
      if (typeof Comp !== 'function') throw new Error('There is no component called ' + state.entry + '. Export it, for example: export function ' + state.entry + '() { … }')
      state.Comp = Comp
      state.root = TR.create(P.createElement(Comp, spies(state.props)), {
        unstable_isConcurrent: true,
        createNodeMock: function (el) { var d = desc({ props: el.props || {}, type: el.type }); return { focus: function () { state.focus = d }, blur: function () { if (state.focus === d) state.focus = null }, scrollIntoView: function () {}, select: function () {}, click: function () {} } },
      })
      flush()
    }
    function query(s) {
      var m
      switch (s.q) {
        case 'text': { if (s.target) { m = find(s.target)[s.target.nth || 0]; return m ? norm(text(m)) : null } return norm(state.root.root.children.map(text).join(' ')) }
        case 'count': return find(s.target).length
        case 'names': return find(s.target).map(function (n) { return nameOf(n) || norm(text(n)) })
        case 'texts': return find(s.target).map(function (n) { return norm(text(n)) })
        case 'prop': { m = find(s.target)[s.target.nth || 0]; if (!m) return null; var v = m.props[s.name]; return v === undefined ? null : plain(v, 0) }
        case 'value': { m = find(s.target)[s.target.nth || 0]; return m ? String(target(m).value) : null }
        case 'role': { m = find(s.target)[s.target.nth || 0]; return m ? roleOf(m) : null }
        case 'name': { m = find(s.target)[s.target.nth || 0]; return m ? nameOf(m) : null }
        case 'focused': { if (!state.focus) return null; var fe = hosts().filter(function (h) { return desc(h) === state.focus })[0]; return fe ? (nameOf(fe) || state.focus) : state.focus }
        case 'calls': return state.calls[s.spy] || []
        case 'fetches': return state.fetches.map(function (f) { return f.method + ' ' + f.url + (f.body !== undefined ? ' ' + f.body : '') + (f.aborted ? ' [aborted]' : '') })
        case 'renders': return state.counts[s.name] || 0
        case 'timers': return state.timers.length
        case 'storage': return Object.prototype.hasOwnProperty.call(state.store, s.key) ? state.store[s.key] : null
        case 'title': return G.document.title
      }
      throw new Error('Unknown question: ' + s.q)
    }

    G.__setup = function (json) {
      var o = parse(json)
      state.entry = o.entry || 'App'; state.rules = (o.net || []).map(function (r) { return Object.assign({}, r) }); state.store = o.storage || {}
    }
    // Runs one step. Returns what it saw (for a question) as JSON.
    G.__do = function (json) {
      var s = parse(json), out = { o: null }
      state.until = state.now
      if (s.q) out.o = query(s)
      else if (s.render) mount(s.render === true ? {} : s.render)
      else if (s.rerender) { state.props = Object.assign({}, state.props, s.rerender); state.root.update(P.createElement(state.Comp, spies(state.props))); flush() }
      else if (s.unmount) { state.root.unmount(); flush() }
      else if (s.click) click(one(s.click))
      else if (s.type) typeInto(one(s.type), String(s.text))
      else if (s.set) setValue(one(s.set), String(s.value))
      else if (s.select) setValue(one(s.select), String(s.value))
      else if (s.press) press(one(s.press), s.key)
      else if (s.tab) tab(s.tab === 'back')
      else if (s.focus) focusOn(one(s.focus))
      else if (s.submit) submitFrom(one(s.submit))
      else if (s.wait !== undefined) state.until = state.now + Math.max(0, +s.wait)
      else if (s.mark) state.counts = {}
      else if (s.nothing) { /* lets pending work finish */ }
      else throw new Error('Unknown step: ' + json.slice(0, 80))
      return stringify(out)
    }
    G.__tick = function () { return tick() }
  }
})()
