# Per-model TPM limits

Adds a sliding-window tokens-per-minute (and requests-per-minute) budget to every
model request DSH makes, so requests **wait for room** instead of hitting the
provider's rate limit. Each model can have its own budget.

## What it does

The plugin listens on the `llm/stream` waterfall, which surrounds every model call:
the conversation itself, retries, subagents, session-title generation, and
compaction. Before a request is dispatched it:

1. prices the outgoing prompt (shared `tokenMeter`, byte heuristic as fallback),
2. waits until that price fits the model's window,
3. books the attempt, then replaces the estimate with the provider's reported
   `usage` once the call settles.

A caller cancellation ends the stream with the protocol's own `aborted` chunk and
never dispatches. Any other reason to give up pacing (an exhausted `maxWaitMs`, or
the plugin unloading) dispatches **unpaced** — pacing never fails a model call.

## Configure

**Settings → Per-model TPM limits** (its own section in the settings panel, beside
General and Models). The page edits this plugin's Config and saves with one atomic
write; every field is `volatile`, so a change applies to the next request without
restarting the plugin. The same editor also appears on the plugin's row page under
Settings → Plugins.

Models are chosen, not typed: the picker lists the Host's own model catalog, so a
pair can only be added when the Host currently offers it. What you set per model:

- **Tokens per minute / Requests per minute** — that model's budget. A new row
  starts at `0`, which means unlimited, so adding a model never slows it before
  you size it.
- **Advanced** (page-wide) — window length, longest wait, and whether cached
  prompt tokens count.

The defaults at the top govern every model without a row of its own.

| Field | Meaning |
|---|---|
| Tokens per minute | Prompt + completion tokens per window. `0` = unlimited. |
| Requests per minute | Requests per window. `0` = unlimited. |
| Window | Sliding window in ms (default `60000`). |
| Longest wait | Max ms one request waits before it is sent anyway (default `300000`). |
| Count cached prompt tokens | Off by default; most providers count only uncached input and output. |

Per-model rules match on **provider** (`*` or `deepseek-official`, …) and **model**
(exact id, a `prefix*`, or `*`). **The first matching rule wins**, so put specific
rules above broad ones. A model no rule matches uses the defaults; defaults of
`0` leave it unmetered, which is why the plugin ships disabled.

The same values live in the profile's `cordis.patch.yml` under the
`model-tpm-limit` row if you prefer to edit YAML.

## Caveats

- **Do not stack it with another `llm/stream` rate limiter** (for example
  `@zhourenke/dsh-agent-rate-limit`): both delay every request and the waits add up.
  Keep one.
- Estimates for the *current* request are heuristic; the booking is corrected to
  real `usage` as soon as the provider reports it.
- A single request larger than the whole budget is let through rather than
  starving the conversation.

## Layout

| File | Role |
|---|---|
| `index.js` | Host half: the limiter and the `llm/stream` listener. |
| `client.js` | Browser half: the settings section (`settings.section`), its nav icon, the plugin-row page, and the page stylesheet. |
| `cordis.patch.yml` | Inserts the `model-tpm-limit` row. |
| `node_modules/` | Vendored `@deepseek-ai/schemastery` (+ its `cosmokit` and `@standard-schema/spec` deps). A bundle installed from a local directory is linked into the profile and resolves imports from its own real path, so it cannot borrow the profile's tree. |
