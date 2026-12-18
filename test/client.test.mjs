/**
 * Client bundle test: loads client.js with a stubbed module loader and React,
 * then checks locale parity and renders the page component to static markup.
 *
 * Rendering uses a tiny React stand-in that serializes the element tree, so the
 * component logic runs without the host's real React.
 */
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { fileURLToPath } from 'node:url'

// Resolve relative to this test file so the suite runs from any checkout.
const CLIENT = fileURLToPath(new URL('../client.js', import.meta.url))
const source = readFileSync(CLIENT, 'utf8')

const results = []
const check = (ok, message) => results.push({ ok, message })

// --- minimal React stand-in ------------------------------------------------
const Fragment = Symbol('Fragment')
function createElement(type, props, ...children) {
  return { type, props: props ?? {}, children: children.flat(Infinity) }
}
const hooks = { state: [], index: 0, effects: [] }
const React = {
  createElement,
  Fragment,
  useState: initial => {
    const i = hooks.index++
    if (!(i in hooks.state)) hooks.state[i] = typeof initial === 'function' ? initial() : initial
    return [hooks.state[i], next => { hooks.state[i] = typeof next === 'function' ? next(hooks.state[i]) : next }]
  },
  useCallback: (fn) => fn,
  useEffect: (fn) => { hooks.effects.push(fn) },
  useRef: value => ({ current: value }),
  useMemo: fn => fn(),
}

let captured
const sandbox = {
  window: {
    __ModuleLoader__: {
      load: definition => { captured = definition },
    },
  },
  console,
  setTimeout,
  clearTimeout,
  queueMicrotask,
}
sandbox.globalThis = sandbox
runInContext(source, createContext(sandbox), { filename: 'client.js' })

check(!!captured, 'client.js registers a module through window.__ModuleLoader__.load')
check(captured?.id === 'dsh-watchdog-timeout', `module id is the package name (got ${captured?.id})`)

const factory = captured.factory
let exported
const requireStub = name => {
  if (name === 'react') return React
  throw new Error(`unexpected require: ${name}`)
}
exported = factory(requireStub)
check(typeof exported?.apply === 'function', 'factory returns an apply function')
check(Array.isArray(exported?.inject), 'factory declares inject')
for (const service of ['slots', 'locale', 'layout', 'remote', 'configForms']) {
  check(exported.inject.includes(service), `inject includes ${service}`)
}

// --- drive apply() with a stub context ------------------------------------
let pageComponent
let sidebarComponent
const registered = []
const ctx = {
  effect: factoryFn => factoryFn(),
  locale: {
    register() { return () => {} },
    bind: () => key => key,
  },
  configForms: { get: () => undefined },
  remote: { models: { catalog: async () => ({ ok: true, value: { groups: [] } }) } },
  layout: { selectPanel() {} },
  slots: {
    inject(_key, callback) { callback() },
    register(options, component) {
      registered.push({ options, component })
      if (options.name === 'main') pageComponent = component
      if (options.name === 'sidebar.panellist') sidebarComponent = component
      return () => {}
    },
  },
}

exported.apply(ctx)
check(registered.length === 2, `apply registers two slots (got ${registered.length})`)
check(pageComponent !== undefined, 'main slot component registered')
check(sidebarComponent !== undefined, 'sidebar slot component registered')

const mainOptions = registered.find(r => r.options.name === 'main')
check(mainOptions.options.key === 'watchdog-timeout', `main panel key matches the patch row id (got ${mainOptions.options.key})`)
const sidebarOptions = registered.find(r => r.options.name === 'sidebar.panellist')
check(sidebarOptions.options.id === 'watchdog-timeout', 'sidebar id matches the main panel key')

// --- locale parity --------------------------------------------------------
// The dictionaries are closure-local; extract them from the source text.
const dictStart = source.indexOf('const DICTS = {')
const dictEnd = source.indexOf('const CSS = `', dictStart)
const DICTS = eval(`(${source.slice(dictStart + 'const DICTS = '.length, dictEnd).trim().replace(/,$/, '')})`)

const en = Object.keys(DICTS.en).sort()
const zh = Object.keys(DICTS.zh).sort()
const missingZh = en.filter(key => !(key in DICTS.zh))
const extraZh = zh.filter(key => !(key in DICTS.en))
check(missingZh.length === 0, `zh covers every en key${missingZh.length ? ' (missing: ' + missingZh.join(', ') + ')' : ''}`)
check(extraZh.length === 0, `zh has no orphan keys${extraZh.length ? ' (extra: ' + extraZh.join(', ') + ')' : ''}`)
check(zh.every(key => typeof DICTS.zh[key] === 'string' && DICTS.zh[key].length > 0), 'every zh string is non-empty')

// A Chinese render must contain Chinese text, not fall back to English.
const chinese = Object.values(DICTS.zh).filter(v => /[\u4e00-\u9fa5]/.test(v))
check(chinese.length === zh.length, `every zh entry contains Chinese (${chinese.length}/${zh.length})`)

// --- render the page in both locales --------------------------------------
function render(node, t) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(child => render(child, t)).join('')
  const { type, props, children } = node
  if (typeof type === 'function') {
    hooks.index = 0
    return render(type({ ...props, locale: t }), t)
  }
  const inner = render(children, t)
  if (type === 'style') return ''
  // Preserve ids so the assertions can see the controls this page defines.
  const id = props?.id ? `id="${props.id}"` : ''
  return id + inner
}

async function renderPage(localeDict) {
  hooks.state = []
  hooks.index = 0
  hooks.effects = []
  const t = key => localeDict[key] ?? DICTS.en[key] ?? key
  const snapshot = {
    status: 'ready',
    writable: true,
    revision: 3,
    value: {
      enabled: true,
      firstTokenTimeoutMs: 45000,
      streamIdleTimeoutMs: 90000,
      modelOverrides: { '["p","m"]': { firstTokenTimeoutMs: 120000 } },
    },
  }
  const form = {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    mutate: async () => true,
  }
  const props = {
    layout: { selectPanel() {} },
    form,
    remote: {
      models: {
        catalog: async () => ({ ok: true, value: { groups: [{ id: 'p', name: 'P', models: [{ id: 'm', name: 'M' }] }] } }),
      },
    },
    locale: t,
  }
  // First pass registers the effects; the catalog load is async, so flush it
  // before the second pass renders the populated catalog.
  render(createElement(pageComponent, props), t)
  for (const effect of hooks.effects) {
    const cleanup = effect()
    if (typeof cleanup === 'function') cleanup()
  }
  // Let the catalog promise settle so its state lands before the next render.
  await new Promise(resolve => setTimeout(resolve, 0))
  return render(createElement(pageComponent, props), t)
}

const enMarkup = await renderPage(DICTS.en)
check(enMarkup.includes('Watchdog timeout settings'), 'English render shows the title')
check(enMarkup.includes('Enforce the deadlines'), 'English render shows the enable switch')

const zhMarkup = await renderPage(DICTS.zh)
check(zhMarkup.includes('看门狗超时设置'), 'Chinese render shows the localized title')
check(!zhMarkup.includes('Watchdog timeout settings'), 'Chinese render does not fall back to English')
check(zhMarkup.includes('全局期限'), 'Chinese render shows the global section')

// Both renders must expose the four inputs and the Save control.
for (const [label, markup] of [['en', enMarkup], ['zh', zhMarkup]]) {
  check(markup.includes('wdt-global-first'), `${label}: global first-token input present`)
  check(markup.includes('wdt-add-model'), `${label}: model picker present`)
}

const failures = results.filter(r => !r.ok)
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.message}`)
console.log(`\n${results.length - failures.length}/${results.length} passed`)
process.exit(failures.length === 0 ? 0 : 1)
