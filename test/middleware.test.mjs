/**
 * Host middleware test: loads the real plugin module inside the guest profile's
 * runtime, where @deepseek-ai/schemastery resolves, and exercises the `llm/stream`
 * waterfall against fake adapter streams.
 *
 * Run with the guest profile's Node, cwd = guest profile directory.
 */
import { fileURLToPath, pathToFileURL } from 'node:url'

const PLUGIN = fileURLToPath(new URL('../index.js', import.meta.url))
const results = []
const fail = message => results.push({ ok: false, message })
const pass = message => results.push({ ok: true, message })

const mod = await import(pathToFileURL(PLUGIN).href)

// --- module surface -------------------------------------------------------
if (typeof mod.apply !== 'function') fail('apply is not a function')
if (mod.Config === undefined) fail('Config export is missing')
if (!Array.isArray(mod.inject) || !mod.inject.includes('llm')) fail('inject does not declare llm')

// Schemastery schemas are callable: calling with no argument yields defaults.
// Volatile fields parse into stable references read with `.get()`, which is the
// contract the Host relies on for in-place updates.
const readField = (container, name) => {
  const field = container[name]
  if (field && typeof field.get === 'function') return field.get()
  return field
}
try {
  const parsed = mod.Config({})
  const enabled = readField(parsed, 'enabled')
  const first = readField(parsed, 'firstTokenTimeoutMs')
  const idle = readField(parsed, 'streamIdleTimeoutMs')
  if (enabled !== false) fail(`default enabled should be false, got ${JSON.stringify(enabled)}`)
  else if (first !== 300000) fail(`default first token wrong: ${JSON.stringify(first)}`)
  else if (idle !== 300000) fail(`default stream idle wrong: ${JSON.stringify(idle)}`)
  else pass('schema: defaults parse to 300000 ms, disabled')

  const round = mod.Config({ enabled: true, firstTokenTimeoutMs: 45000, streamIdleTimeoutMs: 90000 })
  if (readField(round, 'enabled') !== true) fail('schema: stored enabled lost')
  else if (readField(round, 'firstTokenTimeoutMs') !== 45000) fail(`schema: stored first lost: ${JSON.stringify(readField(round, 'firstTokenTimeoutMs'))}`)
  else if (readField(round, 'streamIdleTimeoutMs') !== 90000) fail('schema: stored idle lost')
  else pass('schema: stored values round-trip')

  // Out-of-range and negative values must be rejected, not silently clamped.
  let rejected = false
  try { mod.Config({ firstTokenTimeoutMs: -5 }) } catch { rejected = true }
  if (!rejected) fail('schema: a negative deadline was accepted')
  else pass('schema: negative deadline rejected')
} catch (error) {
  fail(`Config does not parse: ${error.message}`)
}

// --- harness ---------------------------------------------------------------
/** Collect the single waterfall listener the plugin registers. */
function mount(config) {
  const listeners = []
  const effects = []
  const services = {}
  const ctx = {
    on(event, handler) { if (event === 'llm/stream') listeners.push(handler) },
    effect(factory) { const dispose = factory(); effects.push(dispose); return dispose },
    inject(names, callback) {
      // The plugin treats Settings as optional; report it as absent here.
      void names
      void callback
      return () => {}
    },
    get(name) { return services[name] },
    fiber: { entry: undefined },
  }
  // Volatile fields expose .get(); plain values stay as-is.
  const box = value => ({ get: () => value })
  const fields = {
    enabled: box(config.enabled),
    firstTokenTimeoutMs: box(config.firstTokenTimeoutMs),
    streamIdleTimeoutMs: box(config.streamIdleTimeoutMs),
    modelOverrides: box(config.modelOverrides ?? {}),
  }
  mod.apply(ctx, fields)
  if (listeners.length !== 1) throw new Error(`expected one llm/stream listener, got ${listeners.length}`)
  return listeners[0]
}

/** A fake adapter stream that emits the given chunks with the given delays. */
async function* fakeStream(step, options = {}) {
  const { delayMs = 5, beforeFirstMs = 0, hangAfterIndex = -1 } = options
  if (beforeFirstMs > 0) await new Promise(r => setTimeout(r, beforeFirstMs))
  for (let index = 0; index < step.length; index += 1) {
    if (index === hangAfterIndex) await new Promise(r => setTimeout(r, 10_000))
    await new Promise(r => setTimeout(r, delayMs))
    yield step[index]
  }
}

const textDelta = text => ({ type: 'text-delta', index: 0, text })

async function collect(iterable) {
  const out = []
  for await (const chunk of iterable) out.push(chunk)
  return out
}

/** Run one guarded call and classify the outcome. */
async function run(listener, { provider, model }, step, options, config) {
  const iterator = listener(
    { provider, model },
    () => fakeStream(step, options),
  )
  const chunks = await collect(iterator)
  const finish = chunks.find(c => c.type === 'finish')
  return { chunks, finish }
}

const baseConfig = {
  enabled: true,
  firstTokenTimeoutMs: 120,
  streamIdleTimeoutMs: 120,
  modelOverrides: {},
}

// --- 1. disabled leaves the stream untouched -------------------------------
{
  const listener = mount({ ...baseConfig, enabled: false })
  const started = Date.now()
  const { chunks } = await run(listener, { provider: 'p', model: 'm' }, [textDelta('a'), textDelta('b')], {})
  const elapsed = Date.now() - started
  const texts = chunks.filter(c => c.type === 'text-delta').map(c => c.text).join('')
  if (texts !== 'ab') fail(`disabled: forwarded text was ${JSON.stringify(texts)}`)
  else pass('disabled: chunks pass through unchanged')
  if (chunks.some(c => c.type === 'finish')) fail('disabled: stream should not be terminated by the watchdog')
  else pass('disabled: no watchdog finish chunk')
  void elapsed
}

// --- 2. normal fast stream completes with no watchdog -----------------------
{
  const listener = mount(baseConfig)
  const { chunks, finish } = await run(listener, { provider: 'p', model: 'm' }, [textDelta('hello')], { delayMs: 1 })
  const texts = chunks.filter(c => c.type === 'text-delta').map(c => c.text).join('')
  if (texts !== 'hello') fail(`fast stream text lost: ${JSON.stringify(texts)}`)
  else pass('fast stream: all chunks forwarded')
  if (finish) fail(`fast stream: unexpected finish ${JSON.stringify(finish)}`)
  else pass('fast stream: no watchdog termination')
}

// --- 3. first-token timeout ------------------------------------------------
{
  // The provider never produces anything; collect() must still finish promptly.
  const listener = mount({ ...baseConfig, firstTokenTimeoutMs: 120 })
  const started = Date.now()
  const { finish } = await run(listener, { provider: 'p', model: 'm' }, [textDelta('late')], { beforeFirstMs: 8000 })
  const elapsed = Date.now() - started
  if (!finish) fail('first-token: no finish chunk emitted')
  else if (finish.reason?.failure?.code !== 'TIMEOUT') fail(`first-token: wrong code ${finish.reason?.failure?.code}`)
  else if (!/first token/.test(finish.reason.failure.message)) fail(`first-token: wrong message ${finish.reason.failure.message}`)
  else if (elapsed > 2000) fail(`first-token: stream did not complete promptly (${elapsed}ms)`)
  else pass(`first-token: TIMEOUT and clean completion after ${elapsed}ms (budget 120ms)`)
}

// --- 4. stream-idle timeout ------------------------------------------------
{
  const listener = mount({ ...baseConfig, firstTokenTimeoutMs: 8000, streamIdleTimeoutMs: 120 })
  const started = Date.now()
  const { finish } = await run(
    listener,
    { provider: 'p', model: 'm' },
    [textDelta('one'), textDelta('two')],
    { delayMs: 1, hangAfterIndex: 1 },
  )
  const elapsed = Date.now() - started
  if (!finish) fail('idle: no finish chunk emitted')
  else if (finish.reason?.failure?.code !== 'TIMEOUT') fail(`idle: wrong code ${finish.reason?.failure?.code}`)
  else if (!/stream idle/.test(finish.reason.failure.message)) fail(`idle: wrong message ${finish.reason.failure.message}`)
  else if (elapsed > 2000) fail(`idle: stream did not complete promptly (${elapsed}ms)`)
  else pass(`idle: TIMEOUT as stream idle, clean completion after ${elapsed}ms`)
}

// --- 5. consumer think time is NOT charged to the idle budget ---------------
{
  // Budget 150ms; the consumer sleeps 300ms between the first and second read.
  // A correct implementation must not time out, because the timer only runs
  // while a provider read is outstanding.
  const listener = mount({ ...baseConfig, firstTokenTimeoutMs: 5000, streamIdleTimeoutMs: 150 })
  const stream = listener({ provider: 'p', model: 'm' }, () => fakeStream(
    [textDelta('a'), textDelta('b')],
    { delayMs: 1 },
  ))
  const chunks = []
  let index = 0
  for await (const chunk of stream) {
    chunks.push(chunk)
    if (index === 0) await new Promise(r => setTimeout(r, 300))
    index += 1
  }
  const finish = chunks.find(c => c.type === 'finish')
  if (finish) fail(`think-time: watchdog fired during consumer think time: ${JSON.stringify(finish.reason)}`)
  else pass('think-time: slow consumer did not trigger the idle deadline')
}

// --- 6. slow consumer with a genuinely stalled provider still times out -----
{
  const listener = mount({ ...baseConfig, firstTokenTimeoutMs: 5000, streamIdleTimeoutMs: 150 })
  const stream = listener({ provider: 'p', model: 'm' }, () => fakeStream(
    [textDelta('a'), textDelta('b')],
    { delayMs: 1, hangAfterIndex: 1 },
  ))
  const chunks = []
  let index = 0
  for await (const chunk of stream) {
    chunks.push(chunk)
    if (index === 0) await new Promise(r => setTimeout(r, 250))
    index += 1
  }
  const finish = chunks.find(c => c.type === 'finish')
  if (finish?.reason?.failure?.code !== 'TIMEOUT') fail('stall-after-think: provider stall was not detected')
  else pass('stall-after-think: provider stall still times out despite a slow consumer')
}

// --- 7. per-model override is honoured -------------------------------------
{
  const listener = mount({
    ...baseConfig,
    firstTokenTimeoutMs: 10_000,
    streamIdleTimeoutMs: 10_000,
    modelOverrides: { '["p","slow"]': { firstTokenTimeoutMs: 120 } },
  })
  const started = Date.now()
  const { finish } = await run(listener, { provider: 'p', model: 'slow' }, [textDelta('x')], { beforeFirstMs: 8000 })
  const elapsed = Date.now() - started
  if (finish?.reason?.failure?.code !== 'TIMEOUT') fail('override: matching model did not use its override')
  else if (elapsed > 2000) fail(`override: did not complete promptly (${elapsed}ms)`)
  else pass(`override: model-specific budget applied (${elapsed}ms)`)

  const other = await run(listener, { provider: 'p', model: 'fast' }, [textDelta('x')], { beforeFirstMs: 400 })
  if (other.finish) fail('override: a model without an override should keep the global budget')
  else pass('override: other models keep the global budget')
}

// --- 8. a source error is rethrown unchanged -------------------------------
{
  const listener = mount(baseConfig)
  const boom = new Error('provider exploded')
  async function* failing() {
    await new Promise(r => setTimeout(r, 1))
    yield textDelta('partial')
    throw boom
  }
  let thrown
  try {
    for await (const _chunk of listener({ provider: 'p', model: 'm' }, () => failing())) { /* drain */ }
  } catch (error) {
    thrown = error
  }
  if (thrown !== boom) fail(`error: source error was replaced (${thrown?.message})`)
  else pass('error: source error is rethrown unchanged')
}

// --- 9. early consumer stop closes the source ------------------------------
{
  const listener = mount(baseConfig)
  let closed = false
  async function* endless() {
    try {
      for (;;) {
        await new Promise(r => setTimeout(r, 1))
        yield textDelta('tick')
      }
    } finally {
      closed = true
    }
  }
  const stream = listener({ provider: 'p', model: 'm' }, () => endless())
  for await (const chunk of stream) {
    if (chunk.type === 'text-delta') break
  }
  await new Promise(r => setTimeout(r, 50))
  if (!closed) fail('early stop: source iterator was not closed')
  else pass('early stop: source iterator closed on early return')
}

const failures = results.filter(r => !r.ok)
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.message}`)
console.log(`\n${results.length - failures.length}/${results.length} passed`)
process.exit(failures.length === 0 ? 0 : 1)
