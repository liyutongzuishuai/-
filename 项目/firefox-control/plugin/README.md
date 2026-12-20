# Firefox Control

Persistent **Firefox** control for DeepSeek Harness. The agent drives a real,
visible Firefox window over Firefox's own **Marionette** protocol — no
geckodriver, no Playwright, no npm dependencies.

The defining behaviour: **Firefox is never closed after a control operation.**
It keeps running when the tool call ends, when the agent's turn ends, when the
session ends, and (with the default `auto` detach mode) even when the harness
restarts. The only thing that can stop it is an explicit `firefox_close` with
`confirm: true`.

## Why Marionette

Firefox ships an automation protocol inside the browser. Talking to it
directly over a TCP socket means:

- **No extra runtime** — the plugin is plain ESM and `node:net`.
- **The real Firefox** — the user's installed browser, not a patched build.
- **Nothing to clean up** — dropping the socket leaves Firefox running, so
  "keep it open" is the natural state rather than a special case.

## Install

```
dsh plugin --profile <name> add <this-directory>
```

or use the plugin manager with this package directory. The bundle inserts a
single Host row, `firefox-control`.

## Tools

| Tool | Purpose |
|---|---|
| `firefox_status` | Is Firefox running, its pid, profile, current page and tab count — plus which plugin build is answering |
| `firefox_open` | Start Firefox (or attach to the running one), optionally open a URL |
| `firefox_navigate` | Go to a URL, optionally in a new tab |
| `firefox_screenshot` | Capture the page and return **the image itself** plus a PNG path |
| `firefox_click` | Click by CSS selector, visible text, or x/y read off a screenshot (image pixels by default) |
| `firefox_type` | Type into an element (or the focused element), optionally submit |
| `firefox_keys` | Keyboard shortcuts, e.g. `Ctrl+L`, `Ctrl+T`, `Ctrl+Shift+T` |
| `firefox_eval` | Evaluate JavaScript and return JSON |
| `firefox_get_text` / `firefox_get_html` | Read the page or one element |
| `firefox_tabs` | List, open, switch and close tabs |
| `firefox_wait` | Wait for slow pages or lazy content |
| `firefox_focus` | Raise (and optionally maximize) the window for a human to watch |
| `firefox_close` | Explicit shutdown only — refuses unless `confirm: true` |

### Screenshots feed vision directly

`firefox_screenshot` stores a PNG under `<workspace>/browser-screenshots/` and
returns it as an **inline image content block**, so a vision-capable model sees
the page immediately without a second `read_image` call.

**Coordinates are in the image the model was sent.** Firefox captures in
*device* pixels, so on a scaled desktop the PNG is bigger than the CSS-pixel
viewport — a 930×883 capture of a 744×707 viewport, for example. The tool
measures the live viewport and reports the scale, and `firefox_click` divides
image coordinates by it, so clicking "the numbers you read off the image" lands
on the right element instead of missing by 25%:

```jsonc
// firefox_screenshot value
"viewport": { "width": 744, "height": 707, "devicePixelRatio": 1.25,
              "imageWidth": 930, "imageHeight": 883,
              "scaleX": 1.25, "scaleY": 1.2486, "scrollX": 0, "scrollY": 0 }
```

Pass `space: "viewport"` to `firefox_click` to give CSS pixels instead. A
full-page or single-element capture is not the viewport, so its pixels are not
clickable coordinates and the envelope says so; take a plain viewport
screenshot before clicking by x/y. `toViewportPoint()` is exported and covered
by `probe/coordinate-test.mjs`.

The image block must have exactly this shape, because it is what the harness
reads back out of the session log:

```json
{ "type": "image",
  "attachment": { "attachmentId": "sha256:…", "mediaType": "image/png",
                  "bytes": 113294, "width": 930, "height": 883, "name": "…" } }
```

The **reference** carries `attachmentId`; the block only wraps it. Wrapping a
whole content block inside `attachment` makes the harness read `attachmentId`
as `undefined`, and reference validation then throws
`Attachment reference is invalid.` — which is persisted into the session log
and fails **every later turn and compaction of that session**. `imageRefFromValue()`
builds the reference and `screenshotContent()` wraps it; both are exported and
covered by `probe/content-block-test.mjs`, so this cannot silently regress.

## Configuration

All fields are optional; the defaults work on a normal desktop Linux session.

| Field | Default | Meaning |
|---|---|---|
| `executablePath` | auto-detected | Firefox binary (prefers `/usr/lib64/firefox/firefox` over the `/usr/bin` wrapper) |
| `profileDir` | `~/.local/share/dsh-firefox-control/profile` | Dedicated persistent automation profile |
| `port` | `2828` | Marionette port |
| `headless` | `false` | Run without a window |
| `windowSize` | `1600×1000` | Initial window size |
| `detach` | `auto` | `auto` \| `systemd-run` \| `spawn` (see below) |
| `unitName` | `dsh-firefox-control` | systemd user unit name for `systemd-run` mode |
| `screenshotDir` | `browser-screenshots` | Screenshot directory under the workspace |
| `launchTimeoutMs` | `60000` | How long to wait for Marionette to come up |
| `commandTimeoutMs` | `30000` | Per-command timeout |
| `env` | `{}` | Extra environment for the Firefox process |
| `extraArgs` | `[]` | Extra Firefox command-line arguments |

```yaml
- id: firefox-control
  config:
    windowSize:
      width: 1280
      height: 900
    detach: systemd-run
```

### Detach modes

- **`auto`** (default) — try a transient **systemd user unit** first. The unit
  belongs to the user manager, not the harness, so Firefox survives a full
  harness restart. If the user bus is unreachable (common in containers and
  sandboxes), the plugin logs it and falls back to a plain detached spawn. A
  systemd launch that starts but never comes up is also retried as a spawn, so
  a half-working bus can never leave you without a browser.
- **`spawn`** — always a plain detached, `setsid`-ed child. Survives tool
  calls, turns and sessions; ties to the harness process's lifetime.
- **`systemd-run`** — require the systemd path and fail loudly if unavailable.

## Design notes

**Firefox is never closed by the plugin.** On unload the plugin only drops the
Marionette socket; there is no quit on dispose, no idle timeout, and no
shutdown when a session ends.

**Closing the last tab is refused.** `firefox_tabs` with `action: "close"` and
`firefox_close` with `tab: true` both decline to close the final tab, because
in Firefox that quits the browser.

**Reuse over relaunch.** If a controllable Firefox is already listening, every
tool attaches to it instead of starting a second instance, so tabs and logins
survive across tool calls and harness restarts.

**A dedicated profile.** Firefox is launched with its own persistent profile so
it never collides with the user's everyday Firefox or its single-instance
handling. It is left in place between runs, so sessions persist.

## Verified

Three probes live in `probe/`, and all of them are expected to pass on every change:

- **`content-block-test.mjs`** — 14/14. Pins the exact image block shape, the
  harness's own `attachmentId` rule, JSON round-tripping through the session
  log, unwrapping of a nested block, and the no-reference path. When the
  harness packages are resolvable it goes further and runs the **real**
  `LocalAttachmentStore.readImage()` validator over the emitted block (accepted,
  bytes verified) *and* over the old nested shape (still rejected with
  `Attachment reference is invalid.`), so the test genuinely detects the
  regression it exists to prevent.
- **`coordinate-test.mjs`** — 11/11. Pins the image→viewport conversion: the
  exact 930×883 / 744×707 geometry that failed live, 1:1 displays staying
  untouched, `space: "viewport"` bypassing the scale, a downscaled attachment,
  and the refusal paths. It asserts that the raw image point really would have
  been out of bounds, so it fails if the conversion is ever dropped again.
- **`integration-test.mjs`** — 20/20 against real Firefox 157: launch, session,
  navigation, screenshots, element lookup and text, script evaluation, keyboard
  actions, tab create/switch, form typing, and persistence across a client
  disconnect (the port stays open and a fresh client reattaches to the same
  page with its tabs intact).

Behaviour confirmed against the live harness session:

- A screenshot is returned as a real inline image, and the coordinate read off
  it — (881, 124) on a 930×883 capture of a 744×707 viewport — clicked the
  intended control and dismissed the page's overlay.
- Firefox started in one session is still the same process (`pid 1527630`) in a
  later, unrelated session — the browser outlives the agent session entirely.
- Disabling the plugin (a full unload) left Firefox running: same pid, the
  Marionette port still open, the systemd user unit still `active`.
- `firefox_close` without `confirm: true` refuses; `firefox_tabs` `close` on the
  last tab refuses; Firefox is still running afterwards.
- `firefox_navigate`, `firefox_get_text`, `firefox_eval`, `firefox_click` by
  visible text and `firefox_tabs` all drive the visible window correctly.

> Note for host-plugin development: the harness's HMR ignores
> `**/node_modules`, and a live profile loads an installed plugin from
> `~/.dsh/profiles/<name>/node_modules` — so editing this source does **not**
> reload a running harness on its own, and re-enabling the entry alone re-imports
> the *cached* module. The profile patch therefore adds this package's real
> directory as an extra HMR watch root:
>
> ```yaml
> - id: hmr
>   config:
>     root:
>       - "."
>       - /path/to/firefox-control/plugin
> ```
>
> With that in place a source edit hot-reloads the plugin (and a broken edit is
> rolled back to the previous generation). Without it, restart the harness.
> `firefox_status` reports the loaded build, so the running version is never a
> guess. To undo the watch root, restore
> `probe/cordis.patch.yml.bak` over `~/.dsh/profiles/<name>/cordis.patch.yml`.

