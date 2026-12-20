import { Config, Limiter } from '../dsh-model-tpm-limit/index.js'
let fails = 0
const check = (n, c, e = '') => { if (!c) { fails++; console.log('FAIL', n, e) } else console.log('ok  ', n) }

// Schema validates a full config and applies defaults.
const resolved = Config({
  defaultLimit: { tpm: 1200 },
  rules: [{ provider: 'deepseek-official', model: 'deepseek-v4*', tpm: 5000, rpm: 30 }],
})
check('tpm kept', resolved.defaultLimit.get().tpm === 1200, JSON.stringify(resolved.defaultLimit.get()))
check('windowMs default', resolved.defaultLimit.get().windowMs === 60000)
check('maxWaitMs default', resolved.defaultLimit.get().maxWaitMs === 300000)
check('includeCacheRead default', resolved.includeCacheRead.get() === false)
check('rule model kept', resolved.rules.get()[0].model === 'deepseek-v4*')
check('rule window default', resolved.rules.get()[0].windowMs === 60000)

// Out-of-range values are rejected rather than silently accepted.
let rejected = false
try { Config({ defaultLimit: { tpm: -5 } }) } catch { rejected = true }
check('negative tpm rejected', rejected)
rejected = false
try { Config({ rules: [{ model: '*', tpm: 1, windowMs: 10 }] }) } catch { rejected = true }
check('too-small window rejected', rejected)

// The limiter reads live volatile values, so an edit applies to the next request.
const store = {
  defaultLimit: { get: () => ({ tpm: 100, windowMs: 60000, maxWaitMs: 0 }) },
  includeCacheRead: { get: () => false },
  rules: { get: () => [] },
}
const l = new Limiter({ get: () => undefined }, store)
check('reads volatile limit', l.limitFor('p', 'm').tpm === 100)
store.defaultLimit = { get: () => ({ tpm: 777, windowMs: 60000, maxWaitMs: 0 }) }
check('live edit is visible', l.limitFor('p', 'm').tpm === 777, String(l.limitFor('p', 'm').tpm))

console.log(fails === 0 ? '\nALL PASS' : `\n${fails} FAILED`)
process.exit(fails === 0 ? 0 : 1)
