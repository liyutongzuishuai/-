/**
 * Per-model tokens-per-minute limits for every streaming model call.
 *
 * The plugin listens on the `llm/stream` waterfall, which surrounds every model
 * request an agent makes — the conversation itself, retries, subagents,
 * session-title generators, compaction. Before a request is dispatched it
 * prices the outgoing prompt, waits until that price fits the model's sliding
 * window, then books the attempt and reconciles the booking with the
 * provider's reported usage once the call settles.
 *
 * Every Config field is `.volatile()`, so editing budgets in Settings applies
 * to the next request without restarting the plugin, and the entries are
 * served to the configuration form (an entry with no volatile field is not
 * served at all).
 *
 * This file imports only `@deepseek-ai/schemastery`, which is vendored into
 * `node_modules/` because a bundle installed from a local directory is linked
 * into the profile and resolves its imports from its own real path, not from
 * the profile's dependency tree.
 *
 * @typedef {{ tpm?: number, rpm?: number, windowMs?: number, maxWaitMs?: number, provider?: string, model?: string }} BudgetConfig
 * @typedef {{ provider: string, model: string, tpm: number, rpm: number, windowMs: number, maxWaitMs: number }} NamedLimit
 * @typedef {{ at: number, tokens: number, id: number }} LedgerEntry
 *
 * @module @local/dsh-model-tpm-limit
 */

import z from '@deepseek-ai/schemastery'

const DEFAULT_WINDOW_MS = 60_000
const DEFAULT_MAX_WAIT_MS = 300_000
/** Key separator between a provider route and a model id. */
const KEY_SEPARATOR = '\u0000'

/** One budget's fields; shared by the default and by every rule. */
const budgetFields = {
  tpm: z.number().min(0).max(100_000_000).default(0),
  rpm: z.number().min(0).max(100_000).default(0),
  windowMs: z.number().min(1_000).max(86_400_000).default(DEFAULT_WINDOW_MS),
  maxWaitMs: z.number().min(0).max(3_600_000).default(DEFAULT_MAX_WAIT_MS),
}

/**
 * Plugin configuration. Each top-level field is volatile: the settings form
 * serves only volatile subtrees, and a change reaches the next request
 * immediately instead of restarting the plugin.
 */
export const Config = z.object({
  /** Budget for every model no rule matches. */
  defaultLimit: z.object(budgetFields).volatile(),
  /** Whether provider-reported cache reads count against the budget. */
  includeCacheRead: z.boolean().default(false).volatile(),
  /** Per-model budgets, checked in order; the first matching rule wins. */
  rules: z.array(z.object({
    ...budgetFields,
    provider: z.string().default('*'),
    model: z.string().default('*'),
  })).default([]).volatile(),
})

/**
 * Raw UTF-8 byte length of one request part.
 * @param {unknown} value - any JSON-serializable request part.
 * @returns {number} its serialized length, or 0 when it cannot serialize.
 */
function serializedBytes(value) {
  try {
    return Buffer.byteLength(JSON.stringify(value) ?? '', 'utf8')
  } catch {
    return 0
  }
}

/**
 * Price a request without the token meter: about four UTF-8 bytes per token
 * plus a small allowance for per-message role framing.
 * @param {{ messages?: object[], system?: string, tools?: object[] }} options - the request about to be dispatched.
 * @returns {number} a token estimate.
 */
export function estimateByBytes(options) {
  let total = 0
  for (const message of options.messages ?? []) total += Math.ceil(serializedBytes(message) / 4)
  if (options.system !== undefined) total += Math.ceil(serializedBytes(options.system) / 4)
  for (const tool of options.tools ?? []) {
    total += Math.ceil(serializedBytes({
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    }) / 4)
  }
  total += (options.messages ?? []).length * 4
  return Math.max(1, total)
}

/**
 * Match one rule's model pattern against a model id.
 * @param {string} pattern - `*`, an empty string, a trailing-`*` prefix, or an exact id.
 * @param {string} model - the exact model id.
 * @returns {boolean} whether the pattern matches.
 */
function matchesModel(pattern, model) {
  const text = pattern.trim()
  if (text === '' || text === '*') return true
  if (text.endsWith('*')) return model.startsWith(text.slice(0, -1))
  return text === model
}

/**
 * Match one rule's provider pattern against a route.
 * @param {string} pattern - `*`, an empty string, or an exact route id.
 * @param {string} provider - the registered provider route.
 * @returns {boolean} whether the pattern matches.
 */
function matchesProvider(pattern, provider) {
  const text = pattern.trim()
  return text === '' || text === '*' || text === provider
}

/**
 * Read a configured count as a non-negative integer.
 * @param {number | undefined} value - the configured value.
 * @param {number} [fallback] - value used when it is absent or unusable.
 * @returns {number} the count.
 */
function count(value, fallback = 0) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback
  return Math.floor(value)
}

/**
 * Tokens one settled attempt charges to the budget. Prompt and completion both
 * count, because OpenAI-compatible providers bill both against tokens-per-minute.
 * @param {{ inputTokens?: number, outputTokens?: number, cacheReadTokens?: number, cacheWriteTokens?: number }} usage - provider-reported usage.
 * @param {boolean} includeCacheRead - whether reported cache reads count.
 * @returns {number} the billed total.
 */
export function billedTokens(usage, includeCacheRead) {
  const cacheRead = includeCacheRead ? (usage.cacheReadTokens ?? 0) : 0
  return Math.max(0, (usage.inputTokens ?? 0) + (usage.cacheWriteTokens ?? 0) + cacheRead + (usage.outputTokens ?? 0))
}

/**
 * Sleep that wakes when the timer fires or any signal aborts.
 * @param {number} ms - wait length.
 * @param {(AbortSignal | undefined)[]} signals - wake-up sources that cancel the wait.
 * @returns {Promise<void>} rejects when a signal aborts.
 */
function sleep(ms, signals) {
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      for (const signal of signals) signal?.removeEventListener('abort', onAbort)
      if (error === undefined) resolve()
      else reject(error)
    }
    const onAbort = () => { finish(new Error('model-tpm-limit: the request was aborted')) }
    const timer = setTimeout(() => { finish(undefined) }, ms)
    for (const signal of signals) {
      if (signal?.aborted === true) {
        onAbort()
        return
      }
      signal?.addEventListener('abort', onAbort, { once: true })
    }
  })
}

/**
 * Pacing for model requests: one budget (tokens and requests per sliding
 * window) per provider/model route, with waiting requests counted.
 */
export class Limiter {
  /**
   * @param {object} ctx - the plugin context.
   * @param {object} config - the volatile config object.
   */
  constructor(ctx, config) {
    this.config = config
    /** Token meter pricing, when the composition serves one. */
    this.meter = ctx.get('tokenMeter')
    /** Attempt ledgers keyed by `<provider>\0<model>`; entry `at` marks the window slot. */
    this.ledgers = new Map()
    /** Requests waiting for room, keyed like the ledgers. */
    this.pending = new Map()
    /** Aborts every in-flight wait when the plugin unloads. */
    this.lifecycle = new AbortController()
    /** Monotonic booking identity, used only to find a booking on settlement. */
    this.counter = 0
  }

  /** Read the live configuration, unwrapping volatile fields. */
  read() {
    const read = (field, fallback) => {
      try {
        const value = typeof field?.get === 'function' ? field.get() : field
        return value === undefined || value === null ? fallback : value
      } catch {
        return fallback
      }
    }
    return {
      defaultLimit: read(this.config.defaultLimit, {}),
      includeCacheRead: read(this.config.includeCacheRead, false) === true,
      rules: read(this.config.rules, []),
    }
  }

  /**
   * Resolve the budget governing one route; the first matching rule wins.
   * @param {string} provider - provider route of the request.
   * @param {string} model - exact model id of the request.
   * @returns {NamedLimit | null} the budget, or null when the model is unmetered.
   */
  limitFor(provider, model) {
    const { defaultLimit, rules } = this.read()
    for (const rule of Array.isArray(rules) ? rules : []) {
      if (rule === null || typeof rule !== 'object') continue
      if (!matchesProvider(rule.provider ?? '*', provider)) continue
      if (!matchesModel(rule.model ?? '*', model)) continue
      return this.narrow(provider, model, rule)
    }
    return this.narrow(provider, model, defaultLimit ?? {})
  }

  /**
   * Build a budget from a config record.
   * @param {string} provider - provider route.
   * @param {string} model - model id.
   * @param {BudgetConfig} source - the matched config.
   * @returns {NamedLimit | null} the budget, or null when it paces nothing.
   */
  narrow(provider, model, source) {
    const tpm = count(source.tpm)
    const rpm = count(source.rpm)
    if (tpm === 0 && rpm === 0) return null
    return {
      provider,
      model,
      tpm,
      rpm,
      windowMs: count(source.windowMs, DEFAULT_WINDOW_MS) || DEFAULT_WINDOW_MS,
      maxWaitMs: source.maxWaitMs === undefined ? DEFAULT_MAX_WAIT_MS : count(source.maxWaitMs),
    }
  }

  /**
   * Price a request, preferring the shared token meter's route-aware estimate.
   * @param {{ messages?: object[], system?: string, tools?: object[], provider: string, model: string }} options - the request.
   * @returns {number} the token estimate used for pacing.
   */
  estimate(options) {
    const meter = this.meter
    if (meter !== undefined && meter !== null) {
      try {
        let total = 0
        for (const message of options.messages ?? []) total += meter.estimateMessage(message)
        if (options.system !== undefined) total += Math.ceil(serializedBytes(options.system) / 4)
        for (const tool of options.tools ?? []) {
          total += Math.ceil(serializedBytes({
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
          }) / 4)
        }
        return Math.max(1, total)
      } catch {
        // A meter that cannot price a hand-built input must not fail the call.
      }
    }
    return estimateByBytes(options)
  }

  /** Entries still inside the window. */
  live(ledger, limit, now) {
    const cutoff = now - limit.windowMs
    return ledger.filter(entry => entry.at > cutoff)
  }

  /** Booked tokens inside the window. */
  windowTokens(ledger, limit, now) {
    const cutoff = now - limit.windowMs
    let total = 0
    for (const entry of ledger) {
      if (entry.at > cutoff) total += entry.tokens
    }
    return total
  }

  /**
   * Wait until one attempt of this price fits the budget, then book it.
   * @param {{ messages?: object[], system?: string, tools?: object[], provider: string, model: string, signal?: AbortSignal }} options - the request about to be dispatched.
   * @returns {Promise<Function>} settles the booking with the attempt's reported usage.
   */
  async reserve(options) {
    const key = `${options.provider}${KEY_SEPARATOR}${options.model}`
    const limit = this.limitFor(options.provider, options.model)
    if (limit === null) return () => {}
    const tokens = this.estimate(options)
    const signal = options.signal
    const deadline = Date.now() + limit.maxWaitMs
    this.pending.set(key, (this.pending.get(key) ?? 0) + 1)
    let entry
    try {
      while (true) {
        if (this.lifecycle.signal.aborted) throw new Error('model-tpm-limit: the plugin was unloaded')
        if (signal?.aborted === true) throw signal.reason instanceof Error ? signal.reason : new Error('model-tpm-limit: the request was aborted')
        const now = Date.now()
        const ledger = this.live(this.ledgers.get(key) ?? [], limit, now)
        this.ledgers.set(key, ledger)
        const usedTokens = this.windowTokens(ledger, limit, now)
        const tokensLeft = limit.tpm === 0 ? Infinity : Math.max(0, limit.tpm - usedTokens)
        const requestsLeft = limit.rpm === 0 ? Infinity : Math.max(0, limit.rpm - ledger.length)
        // A request larger than the whole budget can never fit; let it through
        // rather than starving the conversation of every further request.
        const exempt = limit.tpm > 0 && tokens > limit.tpm
        if ((exempt || tokensLeft >= tokens) && requestsLeft >= 1) break
        if (now >= deadline) break
        // The earliest moment room returns: enough tokens age out, or one
        // window slot frees. Wait for whichever comes first.
        let wait = limit.windowMs
        if (!exempt && limit.tpm > 0 && tokensLeft < tokens) {
          let need = tokens - tokensLeft
          for (const older of ledger) {
            need -= older.tokens
            if (need <= 0) {
              wait = Math.min(wait, older.at + limit.windowMs - now + 25)
              break
            }
          }
        } else if (limit.rpm > 0 && requestsLeft < 1 && ledger[0] !== undefined) {
          wait = Math.min(wait, ledger[0].at + limit.windowMs - now + 25)
        }
        await sleep(Math.max(100, Math.min(wait, deadline - now)), [signal, this.lifecycle.signal])
      }
      this.counter += 1
      entry = { at: Date.now(), tokens, id: this.counter }
      const ledger = this.ledgers.get(key) ?? []
      ledger.push(entry)
      this.ledgers.set(key, ledger)
    } finally {
      const left = (this.pending.get(key) ?? 1) - 1
      if (left <= 0) this.pending.delete(key)
      else this.pending.set(key, left)
    }
    return (usage) => { this.settle(key, entry, usage, options.signal) }
  }

  /**
   * Replace a provisional estimate with provider usage once the attempt settles.
   * @param {string} key - ledger key.
   * @param {LedgerEntry} entry - the booked attempt.
   * @param {object | undefined} usage - provider-reported usage, when the attempt reported any.
   * @param {AbortSignal | undefined} signal - the attempt's cancellation.
   */
  settle(key, entry, usage, signal) {
    const ledger = this.ledgers.get(key)
    if (ledger === undefined) return
    const index = ledger.findIndex(candidate => candidate.id === entry.id)
    // Without reported usage the estimate stands; a provider error or an abort
    // leaves it in place because the attempt still consumed part of the window.
    if (index < 0 || usage === undefined || signal?.aborted === true) return
    ledger[index] = { at: entry.at, tokens: billedTokens(usage, this.read().includeCacheRead), id: entry.id }
  }
}

/**
 * Pass a stream through unchanged, then hand its usage to the booking.
 * @param {AsyncIterable<object>} stream - the adapter's stream, possibly wrapped by later listeners.
 * @param {Function} settle - the reservation's settlement.
 * @returns {AsyncIterable<object>} the same chunks, in order.
 */
async function* track(stream, settle) {
  let usage
  let failed = false
  try {
    for await (const chunk of stream) {
      if (chunk.type === 'usage') usage = chunk.usage
      if (chunk.type === 'finish' && chunk.reason?.kind === 'error') failed = true
      yield chunk
    }
  } finally {
    settle(failed ? undefined : usage)
  }
}

/**
 * The stream protocol's terminal chunk for a request that was cancelled before
 * dispatch, matching what the LLM runtime produces for an adapter abort.
 * @param {string} message - the failure summary.
 * @returns {object} a `finish` chunk whose reason is an abort.
 */
function abortedChunk(message) {
  return { type: 'finish', reason: { kind: 'aborted', failure: { message, code: 'ABORTED' } } }
}

/**
 * Mount the limiter on the `llm/stream` waterfall.
 * @param {object} ctx - the plugin context.
 * @param {object} config - the volatile config object.
 */
export function apply(ctx, config) {
  const limiter = new Limiter(ctx, config)
  ctx.effect(() => () => { limiter.lifecycle.abort() }, 'model-tpm-limit: lifecycle')
  ctx.on('llm/stream', (options, next) => (async function* paced() {
    if (options.signal?.aborted === true) {
      yield abortedChunk('the request was cancelled before it was sent')
      return
    }
    let settle = () => {}
    try {
      settle = await limiter.reserve(options)
    } catch (error) {
      // A caller cancellation dispatches nothing and ends the stream with the
      // protocol's own terminal chunk, so the caller sees a normal aborted
      // attempt rather than an exception. Pacing that gives up for any other
      // reason — an exhausted wait, or the plugin unloading mid-wait — must
      // never fail a model call, so it dispatches unpaced.
      if (options.signal?.aborted === true) {
        yield abortedChunk(error instanceof Error ? error.message : 'the request was cancelled')
        return
      }
      settle = () => {}
    }
    yield* track(next(), settle)
  })())
}
