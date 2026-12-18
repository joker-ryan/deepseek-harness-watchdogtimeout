/**
 * Host half of the watchdog: per-model first-token and stream-idle deadlines for
 * one model-call stream.
 *
 * The deadlines are armed only while a provider read is outstanding, so neither
 * tool execution nor the consumer's own processing time is ever charged to the
 * provider.
 *
 * @module dsh-watchdog-timeout
 */
import z from '@deepseek-ai/schemastery'

/** The model-call service whose `llm/stream` waterfall this plugin wraps. */
export const inject = ['llm']

/** Upper bound for one deadline; Node timers cannot be armed beyond this. */
const MAX_TIMEOUT_MS = 2_147_000_000

/** Values used until the page saves something else. */
const DEFAULT_CONFIG = {
  enabled: false,
  firstTokenTimeoutMs: 300_000,
  streamIdleTimeoutMs: 300_000,
}

/**
 * Accept a positive finite millisecond value, else fall back.
 *
 * @param {unknown} value candidate from configuration.
 * @param {number} fallback value used when the candidate is unusable.
 * @returns {number} a value a timer can actually be armed with.
 */
function finitePositive(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= MAX_TIMEOUT_MS
    ? value
    : fallback
}

/**
 * Coerce raw configuration into the shape the middleware reads.
 *
 * The schema already validates saved values; this keeps a hand-edited patch or a
 * stale row from arming a timer with `NaN` and turning every request into an
 * instant timeout.
 *
 * @param {unknown} config raw configuration object.
 * @returns {{enabled: boolean, firstTokenTimeoutMs: number, streamIdleTimeoutMs: number, modelOverrides: Record<string, {firstTokenTimeoutMs?: number, streamIdleTimeoutMs?: number}>}} normalized configuration.
 */
function normalize(config) {
  const source = config && typeof config === 'object' ? config : {}
  const rawOverrides = source.modelOverrides
  const overrides = rawOverrides && typeof rawOverrides === 'object' && !Array.isArray(rawOverrides)
    ? rawOverrides
    : {}
  const modelOverrides = {}
  for (const [key, value] of Object.entries(overrides)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    const item = {}
    const first = finitePositive(value.firstTokenTimeoutMs, NaN)
    const idle = finitePositive(value.streamIdleTimeoutMs, NaN)
    if (Number.isFinite(first)) item.firstTokenTimeoutMs = first
    if (Number.isFinite(idle)) item.streamIdleTimeoutMs = idle
    if (Object.keys(item).length > 0) modelOverrides[key] = item
  }
  return {
    enabled: source.enabled === true,
    firstTokenTimeoutMs: finitePositive(source.firstTokenTimeoutMs, DEFAULT_CONFIG.firstTokenTimeoutMs),
    streamIdleTimeoutMs: finitePositive(source.streamIdleTimeoutMs, DEFAULT_CONFIG.streamIdleTimeoutMs),
    modelOverrides,
  }
}

/**
 * Identity of one override entry.
 *
 * @param {string} provider provider route id.
 * @param {string} model exact model id.
 * @returns {string} the dictionary key stored in configuration.
 */
export function modelKey(provider, model) {
  return JSON.stringify([provider, model])
}

/**
 * The terminal chunk emitted when a watchdog deadline wins.
 *
 * `code: 'TIMEOUT'` is the code the agent loop and the provider retry policies
 * already classify as retryable, so the existing retry behaviour follows. This
 * plugin never retries on its own.
 *
 * @param {'first token' | 'stream idle'} kind which deadline expired.
 * @param {number} ms the budget that expired.
 * @returns {{type: 'finish', reason: {kind: 'error', failure: {message: string, code: string}}}} a terminal stream chunk.
 */
function timeoutChunk(kind, ms) {
  return {
    type: 'finish',
    reason: {
      kind: 'error',
      failure: {
        message: `watchdog: ${kind} timeout after ${ms} ms`,
        code: 'TIMEOUT',
      },
    },
  }
}

/**
 * Whether a chunk proves the provider has started answering.
 *
 * @param {unknown} chunk one stream chunk.
 * @returns {boolean} true when the chunk carries model output.
 */
function hasOutput(chunk) {
  if (!chunk || typeof chunk !== 'object') return false
  if (chunk.type === 'text-delta' || chunk.type === 'reasoning-delta') {
    return typeof chunk.text === 'string' && chunk.text !== ''
  }
  if (chunk.type === 'tool-call-delta') {
    return chunk.argumentsDelta !== '' || chunk.name !== undefined
  }
  // A completed block proves the provider produced content even when no delta
  // was observed for it, which some adapters do.
  if (chunk.type === 'block-end') return true
  return false
}

/**
 * Wrap one model-call stream with a first-token and an idle deadline.
 *
 * One timer covers exactly one outstanding provider read. It is armed before the
 * read and cleared the moment the read settles, so consumer think time between
 * reads is never counted; the native adapters' idle watchdog has the same
 * semantics. The wrapper forwards every chunk unchanged and never swallows a
 * source error.
 *
 * @param {AsyncIterable<object>} source the adapter stream produced by the next waterfall listener.
 * @param {number} firstMs first-token budget in milliseconds.
 * @param {number} idleMs stream-idle budget in milliseconds.
 * @returns {AsyncIterable<object>} the guarded stream.
 */
function guarded(source, firstMs, idleMs) {
  const iterator = source[Symbol.asyncIterator]()
  return (async function* () {
    let sawOutput = false
    let expired = false
    let timer
    let wake = () => {}

    const disarm = () => {
      if (timer !== undefined) {
        clearTimeout(timer)
        timer = undefined
      }
    }

    try {
      while (!expired) {
        const budget = sawOutput ? idleMs : firstMs
        const read = iterator.next().then(value => ({ value }), error => ({ error }))
        const timed = new Promise(resolve => {
          wake = () => resolve({ timeout: true })
          timer = setTimeout(() => {
            expired = true
            wake()
          }, budget)
        })
        const result = await Promise.race([read, timed])
        disarm()
        if (result.timeout) break
        if (result.error !== undefined) throw result.error
        if (result.value.done) return
        const chunk = result.value.value
        if (hasOutput(chunk)) sawOutput = true
        yield chunk
      }
      if (expired) {
        yield timeoutChunk(sawOutput ? 'stream idle' : 'first token', sawOutput ? idleMs : firstMs)
      }
    } finally {
      disarm()
      // Close the adapter stream so an abandoned provider connection is
      // released, but never wait for it: after a timeout the source is by
      // definition stuck, and awaiting its shutdown would delay this stream's
      // own completion for as long as the provider stays silent — the exact
      // hang the deadline exists to end.
      try {
        const closing = iterator.return?.()
        if (closing && typeof closing.then === 'function') {
          void closing.then(undefined, () => {})
        }
      } catch {
        // The source already settled or failed; nothing left to release.
      }
    }
  })()
}

/**
 * Configuration schema. Fields are volatile so saving the page updates the
 * running middleware in place instead of restarting the plugin.
 */
export const Config = z.object({
  enabled: z.boolean()
    .default(false)
    .description('Arm the deadlines. Off leaves model requests untouched.')
    .volatile(),
  firstTokenTimeoutMs: z.number()
    .min(1)
    .max(MAX_TIMEOUT_MS)
    .default(DEFAULT_CONFIG.firstTokenTimeoutMs)
    .description('Global first-token deadline in milliseconds.')
    .volatile(),
  streamIdleTimeoutMs: z.number()
    .min(1)
    .max(MAX_TIMEOUT_MS)
    .default(DEFAULT_CONFIG.streamIdleTimeoutMs)
    .description('Global stream-idle deadline in milliseconds.')
    .volatile(),
  modelOverrides: z.dict(z.object({
    firstTokenTimeoutMs: z.number().min(1).max(MAX_TIMEOUT_MS)
      .description('Overrides the global first-token deadline.'),
    streamIdleTimeoutMs: z.number().min(1).max(MAX_TIMEOUT_MS)
      .description('Overrides the global stream-idle deadline.'),
  }))
    .default({})
    .description('Per-model deadlines keyed by JSON.stringify([provider, model]).')
    .volatile(),
})

/**
 * Arm the deadlines and claim the bundle's own Settings page.
 *
 * @param {object} ctx the plugin context.
 * @param {object} config the volatile configuration fields.
 */
export function apply(ctx, config) {
  // This bundle draws its own page, so the generic auto-generated Settings form
  // is suppressed when that service is present. It stays optional so a profile
  // without the Settings UI still mounts the middleware.
  ctx.inject(['settings'], scope => {
    scope.effect(
      () => scope.settings.configure({ auto: false }, ctx.fiber),
      'watchdog: custom settings page',
    )
  })

  const getConfig = () => normalize({
    enabled: config.enabled.get(),
    firstTokenTimeoutMs: config.firstTokenTimeoutMs.get(),
    streamIdleTimeoutMs: config.streamIdleTimeoutMs.get(),
    modelOverrides: config.modelOverrides.get(),
  })

  ctx.on('llm/stream', (options, next) => {
    const current = getConfig()
    if (!current.enabled) return next()

    const override = current.modelOverrides[modelKey(options.provider, options.model)]
    const first = finitePositive(override?.firstTokenTimeoutMs, current.firstTokenTimeoutMs)
    const idle = finitePositive(override?.streamIdleTimeoutMs, current.streamIdleTimeoutMs)

    return guarded(next(), first, idle)
  })
}
