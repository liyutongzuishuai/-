/**
 * Minimal React stand-in for exercising the settings page without a browser.
 * Hook state is keyed by each component instance's render path, so re-rendering
 * the same tree preserves state the way React does, while distinct components
 * (and remounts after `resetHooks`) keep separate slots.
 */

const stores = new Map()
let activePath = 'root'
let activeIndex = 0

/** Run `fn` as the component instance at `path`, isolating its hook slots. */
export function withInstance(path, fn) {
  const previousPath = activePath
  const previousIndex = activeIndex
  activePath = path
  activeIndex = 0
  try {
    return fn()
  } finally {
    activePath = previousPath
    activeIndex = previousIndex
  }
}

function useSlot(initial) {
  const store = stores.get(activePath) ?? []
  const index = activeIndex
  activeIndex += 1
  if (store[index] === undefined) store[index] = typeof initial === 'function' ? initial() : initial
  stores.set(activePath, store)
  return { store, index }
}

export function createElement(type, props, ...children) {
  return { type, props: props ?? {}, children: children.flat() }
}

export function useState(initial) {
  const { store, index } = useSlot(initial)
  const set = (next) => {
    store[index] = typeof next === 'function' ? next(store[index]) : next
  }
  return [store[index], set]
}

const mounted = new Set()

/**
 * Run a mount effect once per component instance and hook slot. Dependencies are
 * ignored: the harness remounts explicitly with `resetHooks` instead.
 */
export function useEffect(fn) {
  const key = `${activePath}#${activeIndex}`
  useSlot(undefined)
  if (mounted.has(key)) return
  mounted.add(key)
  const cleanup = fn()
  if (typeof cleanup === 'function') pendingCleanups.push(cleanup)
}

const pendingCleanups = []

export function useRef(initial) {
  const { store, index } = useSlot(() => ({ current: initial }))
  return store[index]
}

export function useMemo(factory) {
  const { store, index } = useSlot(() => factory())
  return store[index]
}

export function useCallback(fn) { useSlot(undefined); return fn }

/** Read an external store; the harness never fires subscriptions, so this is a plain read. */
export function useSyncExternalStore(_subscribe, getSnapshot) { useSlot(undefined); return getSnapshot() }

/** Forget every instance's state, as a fresh page load would. */
export function resetHooks() {
  stores.clear()
  mounted.clear()
  activePath = 'root'
  activeIndex = 0
}

export class Component {
  constructor(props) {
    this.props = props ?? {}
    this.state = this.state ?? {}
  }

  setState(next) {
    this.state = { ...this.state, ...(typeof next === 'function' ? next(this.state) : next) }
  }
}

export default { createElement, useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore, Component }
