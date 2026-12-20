/**
 * Render and drive the settings page with a minimal React stand-in.
 * Covers both seats (the settings section and the plugin row page), the model
 * picker, saving, validation, and the form's lifecycle states.
 */
import { createElement, useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore, Component, resetHooks, withInstance } from './mini-react.mjs'

const styleTags = []
globalThis.document = {
  querySelector: () => null,
  createElement: () => ({ dataset: {}, textContent: '', remove() {} }),
  head: { appendChild: (element) => { styleTags.push(element) } },
}
globalThis.window = {
  __ModuleLoader__: {
    load({ id, factory }) {
      globalThis.__plugin = factory(spec => {
        if (spec === 'react') {
          return { createElement, useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore, Component }
        }
        throw new Error(`unexpected require: ${spec}`)
      })
      globalThis.__pluginId = id
    },
  },
}

await import('../dsh-model-tpm-limit/client.js')
const plugin = globalThis.__plugin
const registrations = new Map()
let dicts = {}

const catalog = {
  default: { provider: 'p1', model: 'm1' },
  routableProviders: ['p1'],
  groups: [
    { id: 'p1', name: 'Provider One', models: [{ id: 'm1', name: 'Model One' }, { id: 'm2', name: 'Model Two' }] },
  ],
  failures: [],
}
let catalogReads = 0
let catalogMode = 'ok'

const sectionForm = {
  getSnapshot: () => snapshot,
  subscribe: () => () => {},
  mutate: async (ops, revision) => { writes.push({ ops, revision }); return true },
}
let snapshot = {
  status: 'ready',
  value: { defaultLimit: { tpm: 1200, rpm: 20, windowMs: 60000, maxWaitMs: 300000 }, includeCacheRead: false, rules: [] },
  base: {}, user: {}, revision: 7, writable: true,
}
const writes = []

function makeCtx() {
  const ctx = {
    get: (name) => (name === 'locale' ? ctx.locale
      : name === 'remote' ? ctx.remote
        : name === 'configForms' ? ctx.configForms
          : undefined),
    locale: {
      register(ns, d) { dicts = d; return () => {} },
      bind: () => (key, params) => {
        const text = dicts.en?.[key] ?? key
        return params === undefined ? text : text.replace(/\{(\w+)\}/g, (_, n) => String(params[n] ?? ''))
      },
    },
    remote: {
      session: {
        modelCatalog: async () => {
          catalogReads += 1
          return catalogMode === 'ok'
            ? { ok: true, value: catalog }
            : { ok: false, error: { code: 'gateway/internal', message: 'boom' } }
        },
      },
    },
    configForms: { get: (ns) => ({ namespace: ns, ...sectionForm }) },
    slots: {
      inject(_slot, cb) { cb(); return () => {} },
      register(opts, component) { registrations.set(opts.name, { opts, component }); return () => {} },
    },
    effect(fn) { fn(); return () => {} },
    inject(deps, cb) {
      // Mirror the real namespaced service: `remote.session` is only readable
      // from a context that injected it.
      const child = {
        slots: ctx.slots,
        configForms: ctx.configForms,
        effect: (fn) => { fn(); return () => {} },
        remote: deps.includes('remote.session') ? ctx.remote : undefined,
      }
      cb(child)
    },
  }
  return ctx
}

plugin.apply(makeCtx())

function expand(node, path = 'root') {
  if (node === null || node === undefined || node === false) return null
  if (typeof node === 'string' || typeof node === 'number') return node
  if (Array.isArray(node)) return node.map((child, index) => expand(child, `${path}.${index}`))
  if (typeof node !== 'object') return node
  if (typeof node.type === 'function') {
    const props = { ...node.props, children: node.children }
    const isClass = typeof node.type.prototype?.render === 'function'
    return withInstance(path, () => expand(isClass ? new node.type(props).render() : node.type(props), `${path}.r`))
  }
  return { type: node.type, props: node.props, children: (node.children ?? []).map((child, index) => expand(child, `${path}.${index}`)) }
}
function findAll(node, pred, out = []) {
  if (node === null || node === undefined || typeof node === 'string' || typeof node === 'number') return out
  if (Array.isArray(node)) { for (const child of node) findAll(child, pred, out); return out }
  if (typeof node === 'object' && node.type !== undefined) {
    if (pred(node)) out.push(node)
    for (const child of node.children ?? []) findAll(child, pred, out)
  }
  return out
}
function textOf(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (node && typeof node === 'object') return (node.children ?? []).map(textOf).join('')
  return ''
}
const byText = (tree, label) => findAll(tree, n => textOf(n) === label)[0]
const byId = (tree, id) => findAll(tree, n => n.props?.id === id)[0]

/** Render the settings section with the props its registration injects. */
const section = (over = {}) => expand(registrations.get('settings.section').component({ view: 'page', ...registrations.get('settings.section').opts.inject(), ...over }))
/** Render the plugin row page; its form comes from the page owner. */
const rowPage = (over = {}) => expand(registrations.get('plugins.row.config').component({ view: 'page', form: { state: snapshot, mutate: sectionForm.mutate }, ...over }))
const tick = () => new Promise(resolve => setTimeout(resolve, 0))

console.log('plugin id:', globalThis.__pluginId)
console.log('registered seats:', [...registrations.keys()].join(', '))
console.log('section id:', registrations.get('settings.section')?.opts?.id, '| icon id:', registrations.get('settings.section.icon')?.opts?.id)
console.log('styles injected:', styleTags.length)

// ---- 1. first paint loads the catalog, second paint offers it ----
console.log('\n[render]')
resetHooks()
const first = section()
console.log('panel renders on first paint:', byId(first, 'tpm-default-tpm') !== undefined)
await tick()
const tree = section()
console.log('default tpm shown:', byId(tree, 'tpm-default-tpm')?.props?.value === '1200')
const optionTexts = findAll(byId(tree, 'tpm-model-choice'), n => n.type === 'option').map(textOf)
console.log('catalog read once:', catalogReads === 1, `reads=${catalogReads}`)
console.log('picker options:', JSON.stringify(optionTexts))
console.log('picker listed real models:', optionTexts.includes('Model One · Provider One') && optionTexts.includes('Model Two · Provider One'))
console.log('empty rules hint:', byText(tree, 'No model has its own budget yet, so every model uses the values above.') !== undefined)

// ---- 2. add a model from the picker ----
console.log('\n[add a model]')
byId(tree, 'tpm-model-choice').props.onChange({ target: { value: 'p1\u0000m1' } })
const chosen = section()
console.log('add enabled after choosing:', byText(chosen, 'Add')?.props?.disabled === false)
byText(chosen, 'Add').props.onClick()
const added = section()
console.log('rule row shows the model name:', byText(added, 'Model One (Provider One)') !== undefined)
console.log('new row starts at 0:', byId(added, 'tpm-rule-tpm-0')?.props?.value === '0')

// ---- 3. set the limit and save ----
console.log('\n[save]')
byId(added, 'tpm-rule-tpm-0').props.onChange({ target: { value: '900' } })
const limited = section()
console.log('save enabled:', byText(limited, 'Save')?.props?.disabled === false)
console.log('unsaved hint:', byText(limited, 'Unsaved changes') !== undefined)
await byText(limited, 'Save').props.onClick()
const sent = writes[0]
const sentRule = sent?.ops?.[0]?.value?.rules?.[0]
console.log('write revision:', sent?.revision)
console.log('write rule:', JSON.stringify(sentRule))
console.log('SAVE OK:', sent?.revision === 7 && sentRule?.provider === 'p1' && sentRule?.model === 'm1'
  && sentRule?.tpm === 900 && sentRule?.rpm === 0 && sentRule?.windowMs === 60000)

// ---- 4. duplicate and invalid input ----
console.log('\n[guards]')
byId(section(), 'tpm-model-choice').props.onChange({ target: { value: 'p1\u0000m1' } })
byText(section(), 'Add').props.onClick()
console.log('duplicate refused:', byText(section(), 'That model is already listed.') !== undefined)
byId(section(), 'tpm-rule-tpm-0').props.onChange({ target: { value: '-4' } })
const invalid = section()
console.log('save blocked when invalid:', byText(invalid, 'Save')?.props?.disabled === true)
console.log('invalid message shown:', byText(invalid, 'Enter a whole number, 0 or greater.') !== undefined)

// ---- 5. read-only ----
console.log('\n[read-only]')
resetHooks()
snapshot = { ...snapshot, writable: false }
const readOnly = section()
console.log('notice shown:', byText(readOnly, 'This deployment stores settings read-only.') !== undefined)
console.log('save disabled:', byText(readOnly, 'Save')?.props?.disabled === true)
snapshot = { ...snapshot, writable: true }

// ---- 6. lifecycle states ----
console.log('\n[lifecycle]')
resetHooks()
const loadingForm = { getSnapshot: () => ({ status: 'loading', value: undefined, base: undefined, user: undefined, revision: undefined, writable: false }), subscribe: () => () => {}, mutate: async () => false }
console.log('loading text:', byText(section({ form: loadingForm }), 'Loading the current budgets…') !== undefined)
console.log('renders after ready:', byId(section(), 'tpm-default-tpm') !== undefined)
const goneForm = { getSnapshot: () => ({ status: 'unavailable', value: undefined, base: undefined, user: undefined, revision: undefined, writable: false }), subscribe: () => () => {}, mutate: async () => false }
console.log('unavailable text:', byText(section({ form: goneForm }), 'The limits plugin is not loaded, so it cannot be configured right now.') !== undefined)

// ---- 7. the plugin row seat renders the same panel ----
console.log('\n[row seat]')
resetHooks()
console.log('row panel renders:', byId(rowPage(), 'tpm-default-tpm')?.props?.value === '1200')
console.log('row summary line is text:', typeof expand(registrations.get('plugins.row.config').component({ view: 'summary' })) === 'string')

// ---- 8. a failed catalog read offers a retry that recovers ----
console.log('\n[model list failure]')
registrations.clear()
catalogMode = 'fail'
catalogReads = 0
plugin.apply(makeCtx())
resetHooks()
section()
await tick()
const failed = section()
console.log('failure notice shown:', byText(failed, "Could not read the model list, so no model can be added right now.") !== undefined)
catalogMode = 'ok'
byText(failed, 'Retry').props.onClick()
await tick()
console.log('retry recovered:', byId(section(), 'tpm-model-choice') !== undefined)

// ---- a slot that delivers no injected face must still render a message ----
console.log('\n[missing inject face]')
resetHooks()
let bareTree
let bareThrew = false
try {
  // No form, no t, no models: exactly what a slot that ignores `inject` passes.
  bareTree = expand(registrations.get('settings.section').component({}))
} catch (error) {
  bareThrew = true
  console.log('threw:', error.message)
}
console.log('did not throw:', bareThrew === false)
console.log('shows a message instead of blank:', bareThrew === false && textOf(bareTree).length > 0, JSON.stringify(textOf(bareTree)))
