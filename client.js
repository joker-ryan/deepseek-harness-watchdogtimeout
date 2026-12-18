/**
 * Browser half of the watchdog: the settings page in the left sidebar.
 *
 * @module dsh-watchdog-timeout/client
 */
window.__ModuleLoader__.load({
  id: 'dsh-watchdog-timeout',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Locale namespace for every string this page renders. */
    const NS = 'watchdogTimeout'
    /** Panel key; it equals the patch row id so the sidebar button opens this page. */
    const PANEL = 'watchdog-timeout'
    /** Maximum whole seconds a deadline field accepts. */
    const MAX_SECONDS = 2_147_000

    const DICTS = {
      en: {
        title: 'Watchdog timeout settings',
        subtitle: 'Set first-token and stream-idle deadlines, globally and per model.',
        back: 'Back to conversation',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Saved. The next model request uses the new values.',
        saveFailed: 'Could not save. Your edits were kept.',
        invalid: 'Enter whole seconds between 1 and 2147000.',

        statusTitle: 'Status',
        enabled: 'Enforce the deadlines',
        enabledHint: 'On: a model request fails with a retryable TIMEOUT when it stays silent past its deadline. Tool execution and your own reading time are not counted.',
        disabledHint: 'Off: this plugin does not touch any model request.',
        activePill: 'Active',
        idlePill: 'Standby',

        globalTitle: 'Global deadlines',
        first: 'First-token deadline',
        idle: 'Stream-idle deadline',
        seconds: 'seconds',
        globalHint: 'Applies to every model without its own override.',

        overrideTitle: 'Per-model overrides',
        overrideHint: 'A model listed here ignores the matching global deadline.',
        empty: 'No overrides. Every model uses the global deadlines.',
        provider: 'Provider',
        model: 'Model',
        firstShort: 'First token',
        idleShort: 'Stream idle',
        add: 'Add override',
        remove: 'Remove',
        inherited: 'global',
        pickModel: 'Choose a model',
        duplicate: 'That model already has an override.',
        noModels: 'No models are available right now.',
        loadError: 'Could not load the model list',
        retry: 'Retry',
        loading: 'Loading models…',
      },
      zh: {
        title: '看门狗超时设置',
        subtitle: '设置首 token 与流空闲期限，可全局配置，也可按模型单独覆盖。',
        back: '返回对话',
        save: '保存',
        saving: '保存中…',
        saved: '已保存。下一次模型请求将使用新值。',
        saveFailed: '保存失败。你编辑的内容已保留。',
        invalid: '请输入 1 到 2147000 之间的整数秒。',

        statusTitle: '状态',
        enabled: '启用这些期限',
        enabledHint: '开启时：模型请求超过期限仍无输出，会以可重试的 TIMEOUT 失败。工具执行与你自己阅读的时间不计入。',
        disabledHint: '关闭时：此插件不会影响任何模型请求。',
        activePill: '已启用',
        idlePill: '未启用',

        globalTitle: '全局期限',
        first: '首 token 期限',
        idle: '流空闲期限',
        seconds: '秒',
        globalHint: '对所有没有单独覆盖的模型生效。',

        overrideTitle: '单模型覆盖',
        overrideHint: '列在这里的模型不再使用对应的全局期限。',
        empty: '暂无覆盖，所有模型都使用全局期限。',
        provider: '供应商',
        model: '模型',
        firstShort: '首 token',
        idleShort: '流空闲',
        add: '添加覆盖',
        remove: '移除',
        inherited: '全局',
        pickModel: '选择模型',
        duplicate: '该模型已有覆盖。',
        noModels: '当前没有可用模型。',
        loadError: '无法加载模型列表',
        retry: '重试',
        loading: '正在加载模型…',
      },
    }

    const CSS = `
.wdt-page{height:100%;overflow:auto;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
.wdt-wrap{max-width:820px;margin:0 auto;padding:28px 24px 64px}
.wdt-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:20px}
.wdt-title{font-size:20px;font-weight:600;margin:0;line-height:1.35}
.wdt-sub{margin:6px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px}
.wdt-actions{display:flex;align-items:center;gap:8px}
.wdt-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:18px 20px;margin:0 0 16px}
.wdt-card h2{font-size:14px;font-weight:600;margin:0 0 4px}
.wdt-card-sub{margin:0 0 14px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.wdt-switch{display:flex;align-items:center;gap:10px;font-size:14px;font-weight:500;cursor:pointer}
.wdt-switch input{width:16px;height:16px;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}
.wdt-pill{margin-left:auto;font-size:11px;padding:2px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.wdt-pill.on{background:var(--dsw-alias-state-success-soft,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-state-success-primary)}
.wdt-note{margin:12px 0 0;font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.6}
.wdt-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin-top:16px}
.wdt-field label{display:block;font-size:12px;font-weight:500;margin-bottom:6px}
.wdt-input{display:flex;align-items:center;gap:8px}
.wdt-input input,.wdt-select{width:100%;box-sizing:border-box;padding:7px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
.wdt-input input:focus,.wdt-select:focus{outline:none;border-color:var(--dsw-alias-brand-primary)}
.wdt-unit{font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.wdt-table{width:100%;border-collapse:collapse;font-size:13px}
.wdt-table th{text-align:left;font-weight:500;font-size:11px;color:var(--dsw-alias-label-secondary);padding:0 8px 8px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.wdt-table td{padding:9px 8px 9px 0;border-bottom:1px solid var(--dsw-alias-border-l1);vertical-align:middle}
.wdt-table tr:last-child td{border-bottom:none}
.wdt-mono{font-family:var(--dsw-alias-font-code,ui-monospace,monospace);font-size:12px}
.wdt-muted{color:var(--dsw-alias-label-secondary)}
.wdt-add{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 108px 108px auto;gap:8px;align-items:end;margin-top:14px}
.wdt-btn{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);padding:7px 12px;font:inherit;font-size:13px;cursor:pointer;white-space:nowrap}
.wdt-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2))}
.wdt-btn:disabled{opacity:.5;cursor:default}
.wdt-btn-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);font-weight:500}
.wdt-btn-danger{border-color:transparent;background:transparent;color:var(--dsw-alias-label-secondary);padding:6px 8px}
.wdt-btn-danger:hover:not(:disabled){color:var(--dsw-alias-state-error-primary);background:var(--dsw-alias-bg-layer-2)}
.wdt-feedback{font-size:12px;margin:0 0 14px;min-height:18px}
.wdt-ok{color:var(--dsw-alias-state-success-primary)}
.wdt-err{color:var(--dsw-alias-state-error-primary)}
.wdt-empty{font-size:13px;color:var(--dsw-alias-label-secondary);padding:12px 0}
@media(max-width:680px){
  .wdt-wrap{padding:20px 14px 48px}
  .wdt-add{grid-template-columns:1fr 1fr;margin-top:12px}
  .wdt-add .wdt-field:nth-child(3),.wdt-add .wdt-field:nth-child(4){grid-column:span 1}
  .wdt-add .wdt-btn{grid-column:span 2}
  .wdt-table th:nth-child(1),.wdt-table td:nth-child(1){display:none}
}`

    /** Parse a whole-seconds field into milliseconds, or NaN when unusable. */
    function parseSeconds(text) {
      const trimmed = String(text).trim()
      if (trimmed === '') return NaN
      const value = Number(trimmed)
      if (!Number.isSafeInteger(value) || value < 1 || value > MAX_SECONDS) return NaN
      return value * 1000
    }

    /** Render a stored millisecond value as whole seconds for an input. */
    function toSeconds(ms, fallback) {
      const value = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : fallback
      return String(Math.round(value / 1000))
    }

    /** Identity of one override entry; it must match the Host's `modelKey`. */
    function keyOf(provider, model) {
      return JSON.stringify([provider, model])
    }

    /** A labelled numeric input in seconds. */
    function NumberField({ label, value, onChange, id }) {
      return h('div', { className: 'wdt-field' },
        h('label', { htmlFor: id }, label),
        h('div', { className: 'wdt-input' },
          h('input', {
            id,
            type: 'number',
            inputMode: 'numeric',
            min: 1,
            step: 1,
            value,
            onChange: event => onChange(event.target.value),
          }),
          h('span', { className: 'wdt-unit' }, DICTS.en.seconds)))
    }

    function WatchdogPage(props) {
      const { layout, form, remote, locale } = props
      const t = locale

      const [catalog, setCatalog] = React.useState(null)
      const [catalogStatus, setCatalogStatus] = React.useState('loading')
      const [catalogError, setCatalogError] = React.useState('')

      const [enabled, setEnabled] = React.useState(false)
      const [globalFirst, setGlobalFirst] = React.useState('300')
      const [globalIdle, setGlobalIdle] = React.useState('300')
      const [overrides, setOverrides] = React.useState([])

      const [draftProvider, setDraftProvider] = React.useState('')
      const [draftModel, setDraftModel] = React.useState('')
      const [draftFirst, setDraftFirst] = React.useState('')
      const [draftIdle, setDraftIdle] = React.useState('')
      const [draftError, setDraftError] = React.useState('')

      const [busy, setBusy] = React.useState(false)
      const [message, setMessage] = React.useState('')
      const [error, setError] = React.useState('')

      const snapshot = form
        ? form.getSnapshot()
        : { status: 'unavailable', value: null, writable: false, revision: 0 }
      const ready = snapshot.status === 'ready'
      const writable = ready && snapshot.writable === true

      // Mirror the Host form into local state; the form is the single source of
      // truth, so a save or an external config change re-renders this page.
      React.useEffect(() => {
        if (!form) return undefined
        const sync = () => {
          const current = form.getSnapshot()
          if (current.status !== 'ready' || !current.value) return
          const value = current.value
          setEnabled(value.enabled === true)
          setGlobalFirst(toSeconds(value.firstTokenTimeoutMs, 300_000))
          setGlobalIdle(toSeconds(value.streamIdleTimeoutMs, 300_000))
          const stored = value.modelOverrides && typeof value.modelOverrides === 'object'
            ? value.modelOverrides
            : {}
          setOverrides(Object.entries(stored).map(([key, item]) => {
            let provider = ''
            let model = ''
            try {
              const parsed = JSON.parse(key)
              provider = String(parsed[0] ?? '')
              model = String(parsed[1] ?? '')
            } catch {
              provider = key
            }
            return {
              key,
              provider,
              model,
              first: typeof item?.firstTokenTimeoutMs === 'number' ? item.firstTokenTimeoutMs : null,
              idle: typeof item?.streamIdleTimeoutMs === 'number' ? item.streamIdleTimeoutMs : null,
            }
          }).sort((a, b) => a.provider.localeCompare(b.provider) || a.model.localeCompare(b.model)))
        }
        sync()
        return form.subscribe(sync)
      }, [form])

      const loadCatalog = React.useCallback(async () => {
        setCatalogStatus('loading')
        setCatalogError('')
        try {
          const response = await remote.models.catalog()
          if (!response.ok) throw new Error(response.error.message)
          const groups = (response.value.groups || [])
            .map(group => ({ id: group.id, name: group.name || group.id, models: group.models || [] }))
            .filter(group => group.models.length > 0)
          setCatalog(groups)
          setCatalogStatus('ready')
          setDraftProvider(previous => {
            const keep = groups.find(group => group.id === previous)
            return keep ? previous : groups[0]?.id ?? ''
          })
        } catch (cause) {
          setCatalogStatus('error')
          setCatalogError(String(cause?.message || cause))
        }
      }, [remote])

      React.useEffect(() => { void loadCatalog() }, [loadCatalog])

      /**
       * Clear the previous result banner when the user edits something.
       *
       * This runs from the edit handlers rather than from an effect on state:
       * the form sync below replaces the override list after a successful save,
       * and an effect keyed on that list would erase the "Saved" message the
       * save itself just produced.
       */
      const touch = () => {
        setMessage('')
        setError('')
        setDraftError('')
      }

      const groups = catalog || []
      const draftGroup = groups.find(group => group.id === draftProvider)
      const draftModels = draftGroup?.models || []

      React.useEffect(() => {
        if (draftModels.some(model => model.id === draftModel)) return
        setDraftModel(draftModels[0]?.id ?? '')
      }, [draftProvider, catalog])

      /** Human-readable provider/model label for one stored override. */
      const labelFor = (provider, model) => {
        const group = groups.find(candidate => candidate.id === provider)
        const named = group?.models.find(candidate => candidate.id === model)
        return {
          provider: group?.name || provider,
          model: named?.name || model,
        }
      }

      const saveAll = async (nextEnabled, nextFirst, nextIdle, nextOverrides) => {
        const firstMs = parseSeconds(nextFirst)
        const idleMs = parseSeconds(nextIdle)
        if (!Number.isFinite(firstMs) || !Number.isFinite(idleMs)) {
          setError(t('invalid'))
          setMessage('')
          return
        }
        const ops = [
          { op: 'set', path: ['enabled'], value: nextEnabled },
          { op: 'set', path: ['firstTokenTimeoutMs'], value: firstMs },
          { op: 'set', path: ['streamIdleTimeoutMs'], value: idleMs },
        ]
        // Write the whole override dictionary: removing the last entry for a
        // model must clear the key rather than leave an empty object behind.
        const dictionary = {}
        for (const entry of nextOverrides) {
          const item = {}
          if (typeof entry.first === 'number') item.firstTokenTimeoutMs = entry.first
          if (typeof entry.idle === 'number') item.streamIdleTimeoutMs = entry.idle
          if (Object.keys(item).length > 0) dictionary[entry.key] = item
        }
        ops.push({ op: 'set', path: ['modelOverrides'], value: dictionary })

        setBusy(true)
        setError('')
        setMessage('')
        try {
          const accepted = await form.mutate(ops, form.getSnapshot().revision)
          if (!accepted) throw new Error('the Host rejected the update')
          setMessage(t('saved'))
        } catch (cause) {
          setError(t('saveFailed'))
          setMessage('')
          // Keep the user's edits on screen: local state was already updated.
          void cause
        } finally {
          setBusy(false)
        }
      }

      const addOverride = () => {
        if (!draftProvider || !draftModel) return
        const key = keyOf(draftProvider, draftModel)
        if (overrides.some(entry => entry.key === key)) {
          setDraftError(t('duplicate'))
          return
        }
        const firstMs = draftFirst.trim() === '' ? null : parseSeconds(draftFirst)
        const idleMs = draftIdle.trim() === '' ? null : parseSeconds(draftIdle)
        if (firstMs !== null && !Number.isFinite(firstMs)) { setDraftError(t('invalid')); return }
        if (idleMs !== null && !Number.isFinite(idleMs)) { setDraftError(t('invalid')); return }
        if (firstMs === null && idleMs === null) { setDraftError(t('invalid')); return }
        setDraftError('')
        const next = [...overrides, { key, provider: draftProvider, model: draftModel, first: firstMs, idle: idleMs }]
        setDraftFirst('')
        setDraftIdle('')
        void saveAll(enabled, globalFirst, globalIdle, next)
      }

      const removeOverride = key => {
        const next = overrides.filter(entry => entry.key !== key)
        void saveAll(enabled, globalFirst, globalIdle, next)
      }

      const feedback = message
        ? h('p', { className: 'wdt-feedback wdt-ok' }, message)
        : error
          ? h('p', { className: 'wdt-feedback wdt-err' }, error)
          : null

      return h('div', { className: 'wdt-page' },
        h('style', null, CSS),
        h('main', { className: 'wdt-wrap' },
          h('header', { className: 'wdt-head' },
            h('div', null,
              h('h1', { className: 'wdt-title' }, t('title')),
              h('p', { className: 'wdt-sub' }, t('subtitle'))),
            h('div', { className: 'wdt-actions' },
              h('button', {
                type: 'button',
                className: 'wdt-btn',
                onClick: () => layout.selectPanel(null),
              }, t('back')),
              h('button', {
                type: 'button',
                className: 'wdt-btn wdt-btn-primary',
                disabled: busy || !writable,
                onClick: () => { void saveAll(enabled, globalFirst, globalIdle, overrides) },
              }, busy ? t('saving') : t('save')))),
          feedback,

          h('section', { className: 'wdt-card' },
            h('h2', null, t('statusTitle')),
            h('label', { className: 'wdt-switch' },
              h('input', {
                type: 'checkbox',
                checked: enabled,
                disabled: !writable,
                onChange: event => { touch(); setEnabled(event.target.checked) },
              }),
              t('enabled'),
              h('span', { className: `wdt-pill${enabled ? ' on' : ''}` }, enabled ? t('activePill') : t('idlePill'))),
            h('p', { className: 'wdt-note' }, enabled ? t('enabledHint') : t('disabledHint'))),

          h('section', { className: 'wdt-card' },
            h('h2', null, t('globalTitle')),
            h('p', { className: 'wdt-card-sub' }, t('globalHint')),
            h('div', { className: 'wdt-grid' },
              h(NumberField, {
                id: 'wdt-global-first',
                label: t('first'),
                value: globalFirst,
                onChange: value => { touch(); setGlobalFirst(value) },
              }),
              h(NumberField, {
                id: 'wdt-global-idle',
                label: t('idle'),
                value: globalIdle,
                onChange: value => { touch(); setGlobalIdle(value) },
              }))),

          h('section', { className: 'wdt-card' },
            h('h2', null, t('overrideTitle')),
            h('p', { className: 'wdt-card-sub' }, t('overrideHint')),
            overrides.length === 0
              ? h('p', { className: 'wdt-empty' }, t('empty'))
              : h('table', { className: 'wdt-table' },
                h('thead', null,
                  h('tr', null,
                    h('th', null, t('provider')),
                    h('th', null, t('model')),
                    h('th', null, t('firstShort')),
                    h('th', null, t('idleShort')),
                    h('th', null, ''))),
                h('tbody', null, ...overrides.map(entry => {
                  const names = labelFor(entry.provider, entry.model)
                  return h('tr', { key: entry.key },
                    h('td', { className: 'wdt-muted' }, names.provider),
                    h('td', { className: 'wdt-mono' }, names.model),
                    h('td', null, typeof entry.first === 'number'
                      ? h('span', null, Math.round(entry.first / 1000))
                      : h('span', { className: 'wdt-muted' }, t('inherited'))),
                    h('td', null, typeof entry.idle === 'number'
                      ? h('span', null, Math.round(entry.idle / 1000))
                      : h('span', { className: 'wdt-muted' }, t('inherited'))),
                    h('td', { style: { textAlign: 'right' } },
                      h('button', {
                        type: 'button',
                        className: 'wdt-btn wdt-btn-danger',
                        disabled: busy || !writable,
                        'aria-label': `${t('remove')} ${names.model}`,
                        onClick: () => removeOverride(entry.key),
                      }, t('remove'))))
                }))),

            catalogStatus === 'loading' ? h('p', { className: 'wdt-note' }, t('loading')) : null,
            catalogStatus === 'error'
              ? h('div', { className: 'wdt-note' },
                h('span', { className: 'wdt-err' }, `${t('loadError')}: ${catalogError}`),
                h('button', {
                  type: 'button',
                  className: 'wdt-btn',
                  style: { marginLeft: '10px' },
                  onClick: () => { void loadCatalog() },
                }, t('retry')))
              : null,
            catalogStatus === 'ready' && groups.length === 0
              ? h('p', { className: 'wdt-note' }, t('noModels'))
              : null,
            catalogStatus === 'ready' && groups.length > 0
              ? h('div', { className: 'wdt-add' },
                h('div', { className: 'wdt-field' },
                  h('label', { htmlFor: 'wdt-add-provider' }, t('provider')),
                  h('select', {
                    id: 'wdt-add-provider',
                    className: 'wdt-select',
                    value: draftProvider,
                    onChange: event => { touch(); setDraftProvider(event.target.value) },
                  }, ...groups.map(group => h('option', { key: group.id, value: group.id }, group.name)))),
                h('div', { className: 'wdt-field' },
                  h('label', { htmlFor: 'wdt-add-model' }, t('model')),
                  h('select', {
                    id: 'wdt-add-model',
                    className: 'wdt-select',
                    value: draftModel,
                    onChange: event => { touch(); setDraftModel(event.target.value) },
                  }, ...draftModels.map(model => h('option', { key: model.id, value: model.id }, model.name || model.id)))),
                h(NumberField, {
                  id: 'wdt-add-first',
                  label: t('firstShort'),
                  value: draftFirst,
                  onChange: value => { touch(); setDraftFirst(value) },
                }),
                h(NumberField, {
                  id: 'wdt-add-idle',
                  label: t('idleShort'),
                  value: draftIdle,
                  onChange: value => { touch(); setDraftIdle(value) },
                }),
                h('button', {
                  type: 'button',
                  className: 'wdt-btn',
                  disabled: busy || !writable || !draftModel,
                  onClick: addOverride,
                }, t('add')))
              : null,
            draftError ? h('p', { className: 'wdt-note wdt-err' }, draftError) : null))
        )
    }

    /** Sidebar icon: a shield outline with a clock hand. */
    function SidebarIcon({ size }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': true,
      },
      h('path', {
        d: 'M12 3.2 19.2 6v5.1c0 4.7-2.9 7.5-7.2 8.9-4.3-1.4-7.2-4.2-7.2-8.9V6L12 3.2Z',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M12 7.6v4.1l2.9 1.7',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
      }))
    }

    return {
      inject: ['slots', 'locale', 'layout', 'remote', 'remote.models', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en: DICTS.en, zh: DICTS.zh }), 'watchdog: locale')
        const translate = ctx.locale.bind(NS)
        const t = key => {
          try {
            const value = translate(key)
            if (typeof value === 'string' && value !== '') return value
          } catch {
            // Fall through to the embedded dictionary.
          }
          return DICTS.en[key] ?? key
        }

        let form
        try {
          form = ctx.configForms.get(PANEL)
        } catch {
          form = undefined
        }

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL,
          locale: NS,
          inject: () => ({ layout: ctx.layout, form, remote: ctx.remote, locale: t }),
        }, WatchdogPage))

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL,
          order: 12,
          label: () => t('title'),
          locale: NS,
        }, SidebarIcon))
      },
    }
  },
})
