import { Limiter, billedTokens } from '../dsh-model-tpm-limit/index.js'

const fakeCtx = { get: () => undefined }
const cfg = (over) => ({
  defaultLimit: { tpm: 0, rpm: 0, windowMs: 1000, maxWaitMs: 5000, ...over.defaultLimit },
  includeCacheRead: over.includeCacheRead ?? false,
  rules: over.rules ?? [],
})
const msg = (chars) => [{ role: 'user', content: [{ type: 'text', text: 'x'.repeat(chars) }] }]
let fails = 0
const check = (name, cond, extra = '') => { if (!cond) { fails++; console.log('FAIL', name, extra) } else console.log('ok  ', name) }

{
  const l = new Limiter(fakeCtx, cfg({}))
  const t0 = Date.now()
  const s = await l.reserve({ provider: 'p', model: 'm', messages: msg(400) })
  check('unlimited is immediate', Date.now() - t0 < 50)
  s({ inputTokens: 10, outputTokens: 5 })
}
{
  const l = new Limiter(fakeCtx, cfg({ defaultLimit: { tpm: 100 } }))
  const t0 = Date.now()
  await l.reserve({ provider: 'p', model: 'm', messages: msg(4000) })
  check('oversized request passes immediately', Date.now() - t0 < 80, `${Date.now() - t0}ms`)
}
{
  // Budget fewer than two requests: the second must wait for the first to age out.
  const probe = new Limiter(fakeCtx, cfg({}))
  const req = { provider: 'p', model: 'm', messages: [{ role: 'user', content: [{ type: 'text', text: 'hello there' }] }] }
  const est = probe.estimate(req)
  const l = new Limiter(fakeCtx, cfg({ defaultLimit: { tpm: Math.floor(est * 1.5), windowMs: 600 } }))
  check('estimate is positive', est > 0, `est=${est}`)
  const s1 = await l.reserve(req)
  s1({ inputTokens: est, outputTokens: 0 })
  const t0 = Date.now()
  const s2 = await l.reserve(req)
  const waited = Date.now() - t0
  check('second request waited for room', waited > 300, `waited=${waited}ms est=${est}`)
  s2(undefined)
}
{
  const l = new Limiter(fakeCtx, cfg({ defaultLimit: { tpm: 0, rpm: 2, windowMs: 500 } }))
  const req = { provider: 'p', model: 'm', messages: msg(40) }
  await l.reserve(req); await l.reserve(req)
  const t0 = Date.now()
  await l.reserve(req)
  check('third request waits on rpm', Date.now() - t0 > 200, `${Date.now() - t0}ms`)
}
{
  const l = new Limiter(fakeCtx, cfg({ defaultLimit: { tpm: 1000, windowMs: 60000 } }))
  const req = { provider: 'p', model: 'm', messages: msg(40) }
  const s = await l.reserve(req)
  s({ inputTokens: 900, outputTokens: 90, cacheReadTokens: 5000 })
  const used = l.windowTokens(l.ledgers.get('p\u0000m'), l.limitFor('p','m'), Date.now())
  check('settled usage replaces estimate', used === 990, `used=${used}`)
  check('cache read excluded by default', billedTokens({ inputTokens: 10, outputTokens: 5, cacheReadTokens: 999 }, false) === 15)
  check('cache read included on request', billedTokens({ inputTokens: 10, outputTokens: 5, cacheReadTokens: 999 }, true) === 1014)
}
{
  const l = new Limiter(fakeCtx, cfg({
    defaultLimit: { tpm: 0 },
    rules: [
      { provider: '*', model: 'gpt*', tpm: 111 },
      { provider: '*', model: '*', tpm: 222 },
    ],
  }))
  check('prefix rule matches first', l.limitFor('p', 'gpt-5').tpm === 111)
  check('fallback rule wins later', l.limitFor('p', 'other').tpm === 222)
  const l2 = new Limiter(fakeCtx, cfg({ rules: [{ provider: 'a', model: '*', tpm: 5 }, { provider: '*', model: '*', tpm: 9 }] }))
  check('provider mismatch skips rule', l2.limitFor('b', 'm').tpm === 9)
}
{
  const probe = new Limiter(fakeCtx, cfg({}))
  const req = { provider: 'p', model: 'm', messages: [{ role: 'user', content: [{ type: 'text', text: 'abcd' }] }] }
  const est = probe.estimate(req)
  const l = new Limiter(fakeCtx, cfg({ defaultLimit: { tpm: Math.floor(est * 1.5), windowMs: 5000 } }))
  await l.reserve(req)
  const ctrl = new AbortController()
  const p = l.reserve({ ...req, signal: ctrl.signal })
  setTimeout(() => ctrl.abort(), 60)
  let aborted = false
  try { await p } catch { aborted = true }
  check('abort cancels the wait', aborted)
  check('pending count cleaned up', (l.pending.get('p\u0000m') ?? 0) === 0)
}

console.log(fails === 0 ? '\nALL PASS' : `\n${fails} FAILED`)
process.exit(fails === 0 ? 0 : 1)
