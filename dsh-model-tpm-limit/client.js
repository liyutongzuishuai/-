/**
 * Settings page for per-model tokens-per-minute limits, browser half.
 *
 * The page is a first-class settings section (and also fills the plugin row page
 * in the Plugins list). Models are not typed here: the editor reads the Host's
 * model catalog through `remote.session.modelCatalog()` and offers every
 * provider/model pair as a choice, then asks only for that model's budget.
 *
 * Every edit is staged locally and written with one atomic `mutate` on Save,
 * fenced by the revision the page read, so a concurrent edit elsewhere leaves
 * the draft in place instead of overwriting it.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-model-tpm-limit',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Row the bundle's patch inserts; the row page's key is `<package>#<row id>`. */
    const BUNDLE = '@local/dsh-model-tpm-limit'
    const ROW_ID = 'model-tpm-limit'
    const ENTRY_KEY = `${BUNDLE}#${ROW_ID}`
    /** Settings namespace: the profile entry id, which is the row id this bundle inserts. */
    const NAMESPACE = ROW_ID
    /** Dictionary namespace owned by this plugin. */
    const NS = 'settings.tpmLimit'

    const en = {
      title: 'Per-model TPM limits',
      description: 'Paces model requests so each model stays inside its tokens-per-minute budget.',
      summary: 'Give each model its own tokens-per-minute budget; requests wait for room instead of being rejected.',
      defaults: 'Models without their own budget',
      defaultsHint: 'Any model you do not list below uses these values.',
      rules: 'Per-model budgets',
      rulesEmpty: 'No model has its own budget yet, so every model uses the values above.',
      chooseModel: 'Choose a model to limit',
      addModel: 'Add',
      remove: 'Remove',
      tpm: 'Tokens per minute',
      rpm: 'Requests per minute',
      window: 'Window',
      windowHint: 'Sliding window in milliseconds; 60000 is one minute.',
      maxWait: 'Longest wait',
      maxWaitHint: 'Milliseconds one request may wait for room before it is sent anyway.',
      tpmHint: 'Prompt and completion tokens. 0 leaves the model unlimited.',
      rpmHint: '0 leaves the number of requests unlimited.',
      includeCacheRead: 'Count cached prompt tokens',
      includeCacheReadHint: 'Off by default, because provider token limits usually count only uncached input and output.',
      advanced: 'Advanced',
      loadingModels: 'Loading the model list…',
      modelsFailed: 'Could not read the model list, so no model can be added right now.',
      retryModels: 'Retry',
      noModels: 'The model list is empty, so there is nothing to limit yet.',
      alreadyListed: 'That model is already listed.',
      fromDefaults: 'Uses the values above',
      missingModel: 'Not in the current model list',
      save: 'Save',
      saving: 'Saving…',
      discard: 'Discard',
      readOnly: 'This deployment stores settings read-only.',
      loading: 'Loading the current budgets…',
      unavailable: 'The limits plugin is not loaded, so it cannot be configured right now.',
      saveFailed: 'The deployment did not accept these values; they were left for you to correct.',
      invalidNumber: 'Enter a whole number, 0 or greater.',
      invalidWindow: 'Enter a whole number from 1000 to 86400000.',
      invalidMaxWait: 'Enter a whole number from 0 to 3600000.',
      unsaved: 'Unsaved changes',
      crashed: 'This page hit an error and could not render.',
    }

    const zh = {
      title: '模型 TPM 限流',
      description: '按滑动窗口为每个模型排队请求，使每个模型都留在自己的每分钟 token 预算内。',
      summary: '为每个模型单独设置每分钟 token 预算；请求会排队等待额度，而不是被拒绝。',
      defaults: '未单独设置预算的模型',
      defaultsHint: '下面没有列出的模型都使用这组数值。',
      rules: '各模型预算',
      rulesEmpty: '还没有单独设置模型预算，所有模型都使用上面的数值。',
      chooseModel: '选择要限流的模型',
      addModel: '添加',
      remove: '删除',
      tpm: '每分钟 token',
      rpm: '每分钟请求数',
      window: '窗口',
      windowHint: '滑动窗口长度，单位毫秒；60000 即一分钟。',
      maxWait: '最长等待',
      maxWaitHint: '单个请求最多等待多久，超过后仍然照常发出，单位毫秒。',
      tpmHint: '输入与输出 token 合计。0 表示该模型不限流。',
      rpmHint: '0 表示不限制请求条数。',
      includeCacheRead: '把缓存命中的提示词计入',
      includeCacheReadHint: '默认关闭，因为提供方的每分钟 token 上限通常只统计未缓存输入与输出。',
      advanced: '高级',
      loadingModels: '正在加载模型列表…',
      modelsFailed: '无法读取模型列表，暂时不能添加模型。',
      retryModels: '重试',
      noModels: '模型列表为空，暂时没有可以限流的模型。',
      alreadyListed: '该模型已经在列表里了。',
      fromDefaults: '沿用上面的数值',
      missingModel: '不在当前模型列表中',
      save: '保存',
      saving: '保存中…',
      discard: '放弃修改',
      readOnly: '当前部署的设置为只读。',
      loading: '正在读取当前预算…',
      unavailable: '限流插件当前未加载，暂时无法配置。',
      saveFailed: '当前部署没有接受这些值，已保留供你修改。',
      invalidNumber: '请填 0 或更大的整数。',
      invalidWindow: '请填 1000 到 86400000 之间的整数。',
      invalidMaxWait: '请填 0 到 3600000 之间的整数。',
      unsaved: '有未保存的修改',
      crashed: '这个页面出错了，无法渲染。',
    }

    const DICTS = { en, zh }

    /** Translation binding with a plain-dictionary fallback before the service resolves. */
    function bindDict(ctx) {
      const locale = ctx.get ? ctx.get('locale') : ctx.locale
      if (locale !== undefined && locale !== null && typeof locale.bind === 'function') {
        const off = locale.register(NS, DICTS)
        return { t: locale.bind(NS), off }
      }
      return { t: english, off: () => {} }
    }

    /** Read one English entry, used before the locale service is available. */
    function english(key, params) {
      const text = DICTS.en[key] ?? key
      return params === undefined ? text : text.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''))
    }

    /**
     * The Host's model catalog, reduced to the pairs this page can limit.
     * The read is supplied by `connect` from a context that has injected
     * `remote.session` — cordis refuses to expose that namespace to a context
     * that did not declare it, so the read cannot be reached through `ctx.get`.
     * @returns a snapshot store over `{ status, models, error }`.
     */
    function createModelDirectory() {
      let snapshot = { status: 'idle', models: [], error: null }
      const listeners = new Set()
      let inflight
      let read
      const publish = (next) => {
        snapshot = next
        for (const listener of [...listeners]) listener()
      }
      return {
        /** Supply the catalog read once a context that injected it is available. */
        connect(source) { read = source },
        getSnapshot: () => snapshot,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        load() {
          try {
            if (inflight !== undefined) return inflight
            if (snapshot.status === 'ready') return Promise.resolve()
            if (read === undefined) {
              publish({ status: 'error', models: [], error: 'no session remote' })
              return Promise.resolve()
            }
            publish({ status: 'loading', models: snapshot.models, error: null })
            inflight = Promise.resolve()
              .then(() => read())
              .then((response) => {
                inflight = undefined
                if (!response.ok) {
                  publish({ status: 'error', models: [], error: `${response.error.code}: ${response.error.message}` })
                  return
                }
                const models = []
                for (const group of response.value.groups ?? []) {
                  for (const model of group.models ?? []) {
                    models.push({
                      provider: group.id,
                      providerName: group.name ?? group.id,
                      model: model.id,
                      modelName: model.name ?? model.id,
                    })
                  }
                }
                publish({ status: 'ready', models, error: null })
              }, (error) => {
                inflight = undefined
                publish({ status: 'error', models: [], error: String(error?.message ?? error) })
              })
            return inflight
          } catch (error) {
            publish({ status: 'error', models: [], error: String(error?.message ?? error) })
            return Promise.resolve()
          }
        },
      }
    }

    /** Default shape of one budget; keys the page does not show are preserved on save. */
    function budgetOf(value) {
      return value !== null && typeof value === 'object' ? value : {}
    }

    /** Read a numeric field as text for an input. */
    function textOf(value) {
      return typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
    }

    /** Parse a whole number in a range; `ok: false` when the text is not one. */
    function intIn(text, min, max) {
      const trimmed = text.trim()
      if (trimmed === '') return { value: undefined, ok: true }
      if (!/^\d+$/.test(trimmed)) return { value: undefined, ok: false }
      const value = Number(trimmed)
      return value >= min && value <= max ? { value, ok: true } : { value: undefined, ok: false }
    }

    /** One rule entry, carrying the fields the page edits plus the ones it must round-trip. */
    function ruleOf(rule, fallback) {
      const item = budgetOf(rule)
      return {
        provider: typeof item.provider === 'string' ? item.provider : '*',
        model: typeof item.model === 'string' ? item.model : '*',
        tpm: textOf(item.tpm),
        rpm: textOf(item.rpm),
        windowMs: textOf(item.windowMs ?? fallback.windowMs),
        maxWaitMs: textOf(item.maxWaitMs ?? fallback.maxWaitMs),
        rest: { ...item },
      }
    }

    /** Build the page's draft from the accepted config. */
    function draftOf(value) {
      const config = budgetOf(value)
      const defaultLimit = budgetOf(config.defaultLimit)
      const fallback = {
        windowMs: defaultLimit.windowMs ?? 60000,
        maxWaitMs: defaultLimit.maxWaitMs ?? 300000,
      }
      return {
        defaultTpm: textOf(defaultLimit.tpm),
        defaultRpm: textOf(defaultLimit.rpm),
        windowMs: textOf(fallback.windowMs),
        maxWaitMs: textOf(fallback.maxWaitMs),
        includeCacheRead: config.includeCacheRead === true,
        rules: (Array.isArray(config.rules) ? config.rules : []).map(rule => ruleOf(rule, fallback)),
      }
    }

    /** Structural equality for two drafts. */
    function sameDraft(left, right) {
      return JSON.stringify(left) === JSON.stringify(right)
    }

    /** The catalog entry for one rule, when the model is still offered. */
    function catalogEntry(models, rule) {
      return models.find(entry => entry.provider === rule.provider && entry.model === rule.model)
    }

    /** One labelled numeric input with validation feedback. */
    function NumberField(props) {
      const { id, label, hint, value, onEdit, invalidLabel, disabled } = props
      const check = intIn(value, props.min, props.max)
      return h('div', { className: 'tpm-field' },
        h('label', { htmlFor: id, className: 'tpm-label' }, label),
        h('input', {
          id, type: 'text', inputMode: 'numeric', value, disabled,
          className: check.ok ? 'tpm-input' : 'tpm-input tpm-invalid',
          'aria-invalid': check.ok ? undefined : true,
          onChange: event => { onEdit(event.target.value) },
        }),
        !check.ok ? h('p', { className: 'tpm-error', role: 'status' }, invalidLabel) : null,
        hint !== undefined ? h('p', { className: 'tpm-hint' }, hint) : null)
    }

    /**
     * Stand-ins for a missing form or model directory. A section must render a
     * message rather than throw: an exception blanks the whole slot entry.
     */
    const SAFE_FORM = {
      getSnapshot: () => ({ status: 'unavailable', value: undefined, base: undefined, user: undefined, revision: undefined, writable: false }),
      subscribe: () => () => {},
      mutate: async () => false,
    }
    const SAFE_DIRECTORY = {
      getSnapshot: () => ({ status: 'idle', models: [], error: null }),
      subscribe: () => () => {},
      load: () => Promise.resolve(),
    }

    /** Follow a settings form as the `{ state, mutate }` shape the panel takes. */
    function useConfigForm(source) {
      const form = source ?? SAFE_FORM
      const subscribe = React.useCallback ? React.useCallback(listener => form.subscribe(listener), [form]) : undefined
      const read = React.useCallback ? React.useCallback(() => form.getSnapshot(), [form]) : () => form.getSnapshot()
      const snapshot = React.useSyncExternalStore
        ? React.useSyncExternalStore(subscribe, read, read)
        : form.getSnapshot()
      const mutate = React.useCallback
        ? React.useCallback((ops, revision) => form.mutate(ops, revision), [form])
        : (ops, revision) => form.mutate(ops, revision)
      return { state: snapshot, mutate }
    }

    /** Follow the model directory and load it once. */
    function useModelDirectory(source) {
      const directory = source ?? SAFE_DIRECTORY
      const subscribe = React.useCallback ? React.useCallback(listener => directory.subscribe(listener), [directory]) : undefined
      const read = React.useCallback ? React.useCallback(() => directory.getSnapshot(), [directory]) : () => directory.getSnapshot()
      const snapshot = React.useSyncExternalStore
        ? React.useSyncExternalStore(subscribe, read, read)
        : directory.getSnapshot()
      React.useEffect(() => { directory.load() }, [directory])
      return snapshot
    }

    /**
     * Contain a render failure so the settings section shows a message instead
     * of a blank content column, which is what an uncaught render error leaves.
     */
    function createBoundary() {
      const Base = React.Component
      if (typeof Base !== 'function') return (props) => (props ? props.children : null)
      return class PanelBoundary extends Base {
        constructor(props) {
          super(props)
          this.state = { error: null }
        }

        static getDerivedStateFromError(error) {
          return { error }
        }

        render() {
          if (this.state.error !== null) {
            return h('div', { className: 'tpm-panel' },
              h('p', { className: 'tpm-error' }, this.props.t('crashed')),
              h('p', { className: 'tpm-hint' }, String((this.state.error && this.state.error.message) || this.state.error)))
          }
          return this.props.children
        }
      }
    }

    /**
     * Gate between the form's lifecycle and the editable panel. It calls no
     * hooks, so the panel below can own a stable hook order even while the form
     * is still loading.
     */
    function SettingsRow(props) {
      const { t, form, models } = props
      if (form === undefined) return h('div', { className: 'tpm-panel' }, t('unavailable'))
      if (form.state.status === 'unavailable') return h('div', { className: 'tpm-panel' }, t('unavailable'))
      if (form.state.value === undefined) return h('div', { className: 'tpm-panel' }, t('loading'))
      return h(PanelBoundary, { t }, h(SettingsPanel, { form, t, models }))
    }

    /** The editable panel: default budget, per-model budgets, and the save bar. */
    function SettingsPanel(props) {
      const { t, models: directory } = props
      const form = props.form
      const state = form.state
      const catalog = useModelDirectory(directory)
      const accepted = draftOf(state.value)
      const [draft, setDraft] = React.useState(accepted)
      const [saving, setSaving] = React.useState(false)
      const [failed, setFailed] = React.useState(false)
      const [choice, setChoice] = React.useState('')
      const [notice, setNotice] = React.useState(null)
      // A new accepted value from elsewhere replaces an untouched draft and
      // leaves a dirty one alone, so a refresh cannot silently discard edits.
      const seen = React.useRef(accepted)
      React.useEffect(() => {
        if (!sameDraft(seen.current, draft)) return
        seen.current = accepted
        setDraft(accepted)
      }, [JSON.stringify(accepted)])
      const dirty = !sameDraft(draft, accepted)
      const disabled = !state.writable || saving
      const available = catalog.models
      const edit = (patch) => { setDraft(current => ({ ...current, ...patch })) }
      const editRule = (index, patch) => {
        setDraft(current => ({
          ...current,
          rules: current.rules.map((rule, at) => at === index ? { ...rule, ...patch } : rule),
        }))
      }
      const compile = () => {
        const tpm = intIn(draft.defaultTpm, 0, 100000000)
        const rpm = intIn(draft.defaultRpm, 0, 100000)
        const windowMs = intIn(draft.windowMs, 1000, 86400000)
        const maxWaitMs = intIn(draft.maxWaitMs, 0, 3600000)
        if (!tpm.ok || !rpm.ok || !windowMs.ok || !maxWaitMs.ok) return undefined
        const rules = []
        for (const rule of draft.rules) {
          const ruleTpm = intIn(rule.tpm, 0, 100000000)
          const ruleRpm = intIn(rule.rpm, 0, 100000)
          const ruleWindow = intIn(rule.windowMs, 1000, 86400000)
          const ruleWait = intIn(rule.maxWaitMs, 0, 3600000)
          if (!ruleTpm.ok || !ruleRpm.ok || !ruleWindow.ok || !ruleWait.ok) return undefined
          rules.push({
            ...rule.rest,
            provider: rule.provider,
            model: rule.model,
            tpm: ruleTpm.value ?? 0,
            rpm: ruleRpm.value ?? 0,
            windowMs: ruleWindow.value ?? 60000,
            maxWaitMs: ruleWait.value ?? 300000,
          })
        }
        return {
          ...state.value,
          defaultLimit: {
            ...(state.value.defaultLimit ?? {}),
            tpm: tpm.value ?? 0,
            rpm: rpm.value ?? 0,
            windowMs: windowMs.value ?? 60000,
            maxWaitMs: maxWaitMs.value ?? 300000,
          },
          includeCacheRead: draft.includeCacheRead,
          rules,
        }
      }
      const valid = compile() !== undefined
      const save = async () => {
        const next = compile()
        if (next === undefined) return
        setSaving(true)
        setFailed(false)
        try {
          const ok = await form.mutate([{ op: 'set', path: [], value: next }], state.revision)
          if (!ok) setFailed(true)
        } catch {
          setFailed(true)
        } finally {
          setSaving(false)
        }
      }
      const discard = () => {
        setDraft(accepted)
        setFailed(false)
        setNotice(null)
      }
      const addModel = () => {
        const at = choice.indexOf('\u0000')
        if (at <= 0) return
        const provider = choice.slice(0, at)
        const model = choice.slice(at + 1)
        setNotice(null)
        setChoice('')
        if (draft.rules.some(rule => rule.provider === provider && rule.model === model)) {
          setNotice(t('alreadyListed'))
          return
        }
        setDraft(current => ({
          ...current,
          rules: [...current.rules, {
            provider,
            model,
            // A new model starts unlimited, so adding one never slows a model
            // the user has not sized yet; the row is editable right away.
            tpm: '0',
            rpm: '0',
            windowMs: current.windowMs,
            maxWaitMs: current.maxWaitMs,
            rest: { provider, model },
          }],
        }))
      }
      const listed = draft.rules.map(rule => `${rule.provider}\u0000${rule.model}`)
      const options = available.filter(entry => !listed.includes(`${entry.provider}\u0000${entry.model}`))
      const ruleRow = (rule, index) => {
        const entry = catalogEntry(available, rule)
        const label = entry === undefined
          ? `${rule.model} (${rule.provider})`
          : `${entry.modelName} (${entry.providerName})`
        return h('li', { key: `${rule.provider}\u0000${rule.model}`, className: 'tpm-rule' },
          h('div', { className: 'tpm-ruleHead' },
            h('span', { className: 'tpm-ruleName', title: `${rule.provider} / ${rule.model}` }, label),
            entry === undefined
              ? h('span', { className: 'tpm-hint' }, t('missingModel'))
              : null,
            h('button', {
              type: 'button', className: 'tpm-link tpm-remove', disabled,
              onClick: () => {
                setDraft(current => ({
                  ...current,
                  rules: current.rules.filter((_, at) => at !== index),
                }))
              },
            }, t('remove'))),
          h('div', { className: 'tpm-ruleGrid' },
            h(NumberField, {
              id: `tpm-rule-tpm-${index}`, label: t('tpm'), value: rule.tpm, min: 0, max: 100000000, disabled,
              invalidLabel: t('invalidNumber'), onEdit: text => { editRule(index, { tpm: text }) },
            }),
            h(NumberField, {
              id: `tpm-rule-rpm-${index}`, label: t('rpm'), value: rule.rpm, min: 0, max: 100000, disabled,
              invalidLabel: t('invalidNumber'), onEdit: text => { editRule(index, { rpm: text }) },
            })))
      }
      return h('div', { className: 'tpm-panel' },
        h('section', { className: 'tpm-section', 'aria-labelledby': 'tpm-defaults' },
          h('h4', { id: 'tpm-defaults', className: 'tpm-title' }, t('defaults')),
          h('p', { className: 'tpm-hint' }, t('defaultsHint')),
          h('div', { className: 'tpm-grid' },
            h(NumberField, {
              id: 'tpm-default-tpm', label: t('tpm'), hint: t('tpmHint'), min: 0, max: 100000000,
              value: draft.defaultTpm, disabled, invalidLabel: t('invalidNumber'),
              onEdit: text => { edit({ defaultTpm: text }) },
            }),
            h(NumberField, {
              id: 'tpm-default-rpm', label: t('rpm'), hint: t('rpmHint'), min: 0, max: 100000,
              value: draft.defaultRpm, disabled, invalidLabel: t('invalidNumber'),
              onEdit: text => { edit({ defaultRpm: text }) },
            }))),
        h('section', { className: 'tpm-section', 'aria-labelledby': 'tpm-rules' },
          h('h4', { id: 'tpm-rules', className: 'tpm-title' }, t('rules')),
          catalog.status === 'error'
            ? h('div', { className: 'tpm-notice', role: 'status' },
              h('span', null, t('modelsFailed')),
              h('button', { type: 'button', className: 'tpm-link', onClick: () => { directory.load() } }, t('retryModels')))
            : catalog.status === 'ready' && available.length === 0
              ? h('p', { className: 'tpm-empty' }, t('noModels'))
              : h('div', { className: 'tpm-add' },
                h('label', { className: 'tpm-label', htmlFor: 'tpm-model-choice' }, t('chooseModel')),
                h('div', { className: 'tpm-addRow' },
                  h('select', {
                    id: 'tpm-model-choice', className: 'tpm-input tpm-select', disabled,
                    value: choice,
                    onChange: event => { setChoice(event.target.value); setNotice(null) },
                  },
                  h('option', { value: '' }, catalog.status === 'ready' ? t('chooseModel') : t('loadingModels')),
                  options.map(entry => h('option', {
                    key: `${entry.provider}\u0000${entry.model}`,
                    value: `${entry.provider}\u0000${entry.model}`,
                  }, `${entry.modelName} · ${entry.providerName}`))),
                  h('button', {
                    type: 'button', className: 'tpm-button', disabled: disabled || choice === '',
                    onClick: addModel,
                  }, t('addModel')))),
          notice !== null ? h('p', { className: 'tpm-hint' }, notice) : null,
          draft.rules.length === 0
            ? h('p', { className: 'tpm-empty' }, t('rulesEmpty'))
            : h('ol', { className: 'tpm-list' }, draft.rules.map(ruleRow))),
        h('details', { className: 'tpm-advanced' },
          h('summary', { className: 'tpm-title' }, t('advanced')),
          h('div', { className: 'tpm-grid' },
            h(NumberField, {
              id: 'tpm-default-window', label: t('window'), hint: t('windowHint'), min: 1000, max: 86400000,
              value: draft.windowMs, disabled, invalidLabel: t('invalidWindow'),
              onEdit: text => { edit({ windowMs: text }) },
            }),
            h(NumberField, {
              id: 'tpm-default-wait', label: t('maxWait'), hint: t('maxWaitHint'), min: 0, max: 3600000,
              value: draft.maxWaitMs, disabled, invalidLabel: t('invalidMaxWait'),
              onEdit: text => { edit({ maxWaitMs: text }) },
            })),
          h('label', { className: 'tpm-toggle' },
            h('input', {
              type: 'checkbox', checked: draft.includeCacheRead, disabled,
              onChange: event => { edit({ includeCacheRead: event.target.checked }) },
            }),
            h('span', null, t('includeCacheRead')),
            h('span', { className: 'tpm-hint' }, t('includeCacheReadHint')))),
        !state.writable ? h('p', { className: 'tpm-hint' }, t('readOnly')) : null,
        failed ? h('p', { className: 'tpm-error', role: 'status' }, t('saveFailed')) : null,
        h('div', { className: 'tpm-actions' },
          dirty ? h('span', { className: 'tpm-hint' }, t('unsaved')) : null,
          h('button', {
            type: 'button', className: 'tpm-button', disabled: !dirty || disabled, onClick: discard,
          }, t('discard')),
          h('button', {
            type: 'button', className: 'tpm-button tpm-primary',
            disabled: !dirty || disabled || !valid, onClick: save,
          }, saving ? t('saving') : t('save'))))
    }

    /** Row seat wrapper: the page owner passes the form; `summary` is the row's one-liner. */
    function Page(props) {
      const { t } = props
      if (props.view === 'summary') return t('summary')
      return h(SettingsRow, { form: props.form, t, models: props.models })
    }

    /**
     * Settings-panel section. The shell supplies the page frame and the nav
     * label; this body owns its form and model list, which arrive through the
     * registration's `inject` face.
     */
    function SectionPage(props) {
      const form = useConfigForm(props.form)
      return h(SettingsRow, { form, t: props.t, models: props.models })
    }

    /** The one boundary class shared by every seat. */
    const PanelBoundary = createBoundary()

    /** Nav glyph for the settings section, drawn in `currentColor` so it follows the row state. */
    function SectionIcon(props) {
      const size = typeof props.size === 'number' && props.size > 0 ? props.size : 18
      return h('svg', {
        width: size, height: size, viewBox: '0 0 36 36', fill: 'none',
        'aria-hidden': true, style: { display: 'block' },
      },
      h('rect', { x: 6, y: 9, width: 24, height: 18, rx: 4, stroke: 'currentColor', strokeWidth: 2.2 }),
      h('rect', { x: 10.5, y: 18.5, width: 3.2, height: 5.5, rx: 1.6, fill: 'currentColor' }),
      h('rect', { x: 16.4, y: 16, width: 3.2, height: 8, rx: 1.6, fill: 'currentColor', fillOpacity: 0.75 }),
      h('rect', { x: 22.3, y: 13.5, width: 3.2, height: 10.5, rx: 1.6, fill: 'currentColor', fillOpacity: 0.5 }))
    }

    /**
     * Page styles. The plugin cannot import the host's component package, so it
     * ships its own sheet and references only theme tokens; disposal removes the
     * element with the plugin.
     */
    const STYLES = `
.tpm-panel { display: flex; flex-direction: column; gap: 24px; color: var(--dsw-alias-label-primary); }
.tpm-section { display: flex; flex-direction: column; gap: 10px; }
.tpm-title { margin: 0; font-size: 14px; font-weight: 500; line-height: 20px; }
.tpm-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; }
.tpm-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.tpm-label { font-size: 13px; color: var(--dsw-alias-label-primary); }
.tpm-input { box-sizing: border-box; width: 100%; height: 34px; padding: 0 12px; font: inherit; font-size: 13px;
  color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-3);
  border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md); }
.tpm-input:focus-visible { outline: none; border-color: var(--dsw-alias-state-business-primary); }
.tpm-input:disabled { color: var(--dsw-alias-label-tertiary); cursor: default; }
.tpm-input.tpm-invalid { border-color: var(--dsw-alias-state-error-primary); }
.tpm-select { appearance: auto; cursor: pointer; }
.tpm-hint { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
.tpm-error { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }
.tpm-add { display: flex; flex-direction: column; gap: 6px; }
.tpm-addRow { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.tpm-addRow .tpm-select { flex: 1 1 220px; min-width: 0; }
.tpm-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.tpm-rule { display: flex; flex-direction: column; gap: 10px; padding: 12px 16px;
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); }
.tpm-ruleHead { display: flex; align-items: center; gap: 8px; }
.tpm-ruleName { flex: 1; min-width: 0; font-size: 13px; font-weight: 500;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tpm-ruleGrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
.tpm-empty { margin: 0; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
.tpm-notice { display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
  font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }
.tpm-advanced { display: flex; flex-direction: column; gap: 12px; }
.tpm-advanced > summary { cursor: pointer; color: var(--dsw-alias-label-secondary); }
.tpm-toggle { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13px; line-height: 1.5; }
.tpm-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; }
.tpm-actions .tpm-hint { flex: 1; min-width: 0; }
.tpm-button { height: 32px; padding: 0 14px; font: inherit; font-size: 13px; cursor: pointer;
  color: var(--dsw-alias-label-primary); background: transparent;
  border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md); }
.tpm-button:disabled { opacity: 0.5; cursor: default; }
.tpm-button.tpm-primary { color: #FFFFFF; background: var(--dsw-alias-state-business-primary); border-color: transparent; }
.tpm-link { align-self: flex-start; height: 28px; padding: 0 8px; font: inherit; font-size: 13px; cursor: pointer;
  color: var(--dsw-alias-link); background: transparent; border: 0; border-radius: var(--dsw-radius-md); }
.tpm-ruleHead .tpm-link { align-self: center; }
.tpm-link:disabled { opacity: 0.5; cursor: default; }
@media (hover: hover) {
  .tpm-button:not(:disabled):hover { background: var(--dsw-alias-interactive-bg-hover); }
  .tpm-link:not(:disabled):hover { text-decoration: underline; }
}
`

    /** Mount the stylesheet once, keyed so a reload replaces rather than duplicates it. */
    function injectStyles() {
      const TAG = '@local/dsh-model-tpm-limit/styles'
      const existing = document.querySelector(`style[data-plugin-css=${JSON.stringify(TAG)}]`)
      if (existing !== null) return () => {}
      const style = document.createElement('style')
      style.dataset.plugin = BUNDLE
      style.dataset.pluginCss = TAG
      style.textContent = STYLES
      document.head.appendChild(style)
      return () => { style.remove() }
    }

    return {
      // Only the slot and locale services are required to load: `remote.session`
      // is injected in a child so a profile that does not mount it still shows
      // the page with a retryable model-list failure.
      inject: ['slots', 'locale'],
      apply(ctx) {
        const bound = bindDict(ctx)
        ctx.effect(() => () => { bound.off() }, 'model-tpm-limit: dictionaries')
        ctx.effect(() => injectStyles(), 'model-tpm-limit: styles')
        const models = createModelDirectory()
        // `remote.session` must be injected before its namespace is readable; a
        // profile without it keeps the page usable and reports the failure.
        ctx.inject(['remote', 'remote.session'], (child) => {
          models.connect(() => child.remote.session.modelCatalog())
        })
        // Resolved once and also used as the components' fallback, so a slot
        // that does not deliver the injected face still renders the same page.
        let ownForm
        try {
          const forms = ctx.get ? ctx.get('configForms') : undefined
          ownForm = forms && typeof forms.get === 'function' ? forms.get(NAMESPACE) : undefined
        } catch {
          ownForm = undefined
        }
        const withDefaults = (props) => ({
          // Keep every prop the slot already passed (`view`, `close`, …) and only
          // fill in what it may not have delivered.
          ...(props ?? {}),
          form: (props && props.form) ?? ownForm,
          t: (props && props.t) ?? bound.t,
          models: (props && props.models) ?? models,
        })
        // The settings panel: the primary place these budgets are edited.
        ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: NAMESPACE, order: 17, label: bound.t('title'),
          inject: () => ({ form: ownForm, t: bound.t, models }),
        }, (props) => h(SectionPage, withDefaults(props)))), 'model-tpm-limit: settings section')
        ctx.effect(() => ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon', id: NAMESPACE, order: 17,
        }, SectionIcon)), 'model-tpm-limit: settings section icon')
        // The plugin row page: the Plugins list's own configuration seat.
        ctx.effect(() => ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config', key: ENTRY_KEY,
        }, (props) => h(Page, withDefaults(props)))), 'model-tpm-limit: row page')
      },
    }
  },
})
