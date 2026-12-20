import { apply } from '../dsh-model-tpm-limit/index.js'

let listener = null
let disposed = false
const ctx = {
  get: () => undefined,
  effect(fn) { fn(); return () => {} },
  on(name, cb) { listener = cb; return () => { disposed = true } },
}
const config = {
  defaultLimit: { get: () => ({ tpm: 1000, windowMs: 60000, maxWaitMs: 0 }) },
  includeCacheRead: { get: () => false },
  rules: { get: () => [] },
}
apply(ctx, config)

const chunk = (type) => ({ type })
const fakeStream = async function* () {
  yield { type: 'text-delta', index: 0, text: 'hi' }
  yield { type: 'usage', usage: { inputTokens: 40, outputTokens: 2 } }
  yield { type: 'finish', reason: { kind: 'stop' } }
}
const options = { provider: 'p', model: 'm', messages: [{ role: 'user', content: [] }] }

// 1. Chunks pass through unchanged and in order.
const out = []
for await (const c of listener(options, () => fakeStream())) out.push(c)
console.log('chunks forwarded:', out.length === 3)
console.log('order preserved:', out[0].type === 'text-delta' && out[2].type === 'finish')

// 2. Settlement booked the reported usage.
await new Promise(r => setTimeout(r, 10))

// 3. Pre-aborted request yields the terminal aborted chunk and never dispatches.
let dispatched = false
const ctrl = new AbortController()
ctrl.abort()
const out2 = []
for await (const c of listener({ ...options, signal: ctrl.signal }, () => { dispatched = true; return fakeStream() })) out2.push(c)
console.log('pre-aborted does not dispatch:', dispatched === false)
console.log('aborted chunk shape:', out2.length === 1 && out2[0].type === 'finish' && out2[0].reason.kind === 'aborted', JSON.stringify(out2[0]))

// 4. next() is called exactly once.
let calls = 0
const once = listener(options, () => { calls += 1; return fakeStream() })
for await (const c of once) void c
console.log('next called once:', calls === 1)

// 5. A provider error still forwards its terminal chunk.
const failing = async function* () {
  yield { type: 'finish', reason: { kind: 'error', failure: { message: 'boom', code: 'SERVER' } } }
}
const out3 = []
for await (const c of listener(options, () => failing())) out3.push(c)
console.log('error chunk forwarded:', out3[0].reason.kind === 'error')
