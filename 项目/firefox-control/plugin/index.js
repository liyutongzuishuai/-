/**
 * firefox-control — persistent Firefox control for DeepSeek Harness.
 *
 * Drives a real, visible Firefox over its native Marionette protocol
 * (no geckodriver, no Playwright, no npm dependencies).
 *
 * The defining behaviour: **Firefox is never closed after a control
 * operation.** It is launched detached from the long-lived host process, is
 * reused across tool calls, sessions and harness restarts, and is only
 * terminated by an explicit `firefox_close` with `confirm: true`.
 *
 * Screenshots are returned both as a workspace PNG *and* as an inline image
 * content block, so a vision-capable model sees the page without a second
 * `read_image` round trip. The block is built by `screenshotContent()`, which
 * wraps the plain reference from `imageRefFromValue()` exactly once — see the
 * note there for the session-poisoning failure that double wrapping caused.
 *
 * Coordinates work in the model's favour too: Firefox captures in *device*
 * pixels, so on a scaled desktop the image is larger than the CSS-pixel
 * viewport. `firefox_screenshot` measures the real viewport and reports the
 * scale, and `firefox_click` converts coordinates read off the image back to
 * viewport pixels (`toViewportPoint`), so "click what you see" is true rather
 * than a claim that quietly misses by 25%. The envelope text that states the
 * mapping is built by `screenshotEnvelope()` and covered by the probe too.
 *
 * Clicks and keystrokes also wait briefly for a navigation to commit, so the
 * returned URL/title describe the page *after* the action rather than the one
 * the browser has already left.
 *
 * @module @local/firefox-control
 */
import fs from 'node:fs';
import path from 'node:path';
import { FirefoxManager, defaultProfileDir } from './lib/firefox.js';
import { Marionette } from './lib/marionette.js';

export const name = 'firefox-control';
export const inject = ['tools'];

/** The package metadata of the build that is actually answering tool calls. */
const pkg = (() => {
  try {
    return JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
  } catch {
    return { name: '@local/firefox-control', version: 'unknown' };
  }
})();

const ELEMENT_KEY = 'element-6066-11e4-a52e-4f735466cecf';

/** Marionette replies usually wrap their payload in `{value}`; a few do not. */
const unwrap = (res) =>
  res && typeof res === 'object' && !Array.isArray(res) && 'value' in res ? res.value : res;

const elementId = (res) => res?.[ELEMENT_KEY] ?? res?.value?.[ELEMENT_KEY] ?? null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Project a stored image into the exact attachment reference the harness
 * expects inside an image content block.
 *
 * The block shape is `{ type: 'image', attachment: <reference> }`, and the
 * *reference* — not the block — carries `attachmentId`, `mediaType`, `bytes`,
 * `width` and `height`. Wrapping a whole content block inside `attachment`
 * makes the harness read `attachmentId` as `undefined`; reference validation
 * then throws `Attachment reference is invalid.`, which is persisted into the
 * session log and fails every later turn and compaction of that session.
 * This function is the only place a reference is built, and
 * `screenshotContent` is the only place it is wrapped into a block.
 *
 * @param value - an attachment reference, or (tolerated) an image block.
 * @returns the plain reference, or null when there is nothing usable.
 */
export function imageRefFromValue(value) {
  const source =
    value && typeof value === 'object' && value.attachment && typeof value.attachment === 'object'
      ? value.attachment // tolerate a content block by unwrapping it
      : value;
  if (!source || typeof source !== 'object') return null;
  if (typeof source.attachmentId !== 'string' || source.attachmentId === '') return null;
  const ref = {
    attachmentId: source.attachmentId,
    mediaType: source.mediaType,
    bytes: source.bytes,
    width: source.width,
    height: source.height,
  };
  if (source.name !== undefined) ref.name = source.name;
  if (source.originalDimensions !== undefined) {
    ref.originalDimensions = {
      width: source.originalDimensions.width,
      height: source.originalDimensions.height,
    };
  }
  return ref;
}

/**
 * Build the model-facing blocks for a screenshot: the text envelope followed
 * by the image itself, so a vision-capable model sees the page in this same
 * tool result instead of needing a second `read_image` round trip.
 *
 * @param value - the screenshot tool's output value.
 * @returns an array of content blocks; the image block is omitted when no
 *   usable attachment reference is present.
 */
export function screenshotContent(value) {
  const blocks = [{ type: 'text', text: String(value?.envelope ?? JSON.stringify(value, null, 2)) }];
  const ref = imageRefFromValue(value?.image);
  if (ref !== null) blocks.push({ type: 'image', attachment: ref });
  return blocks;
}

/**
 * Map a point the model read off a screenshot onto the CSS-pixel viewport that
 * `firefox_click` actually drives.
 *
 * Firefox captures in *device* pixels: on a 125%-scaled desktop a 930px-wide
 * PNG shows a 744px-wide viewport. Clicking the raw image coordinates would
 * then miss by 25%, so the image→viewport conversion is an explicit, testable
 * step instead of an "it is 1:1" claim in the envelope.
 *
 * @param x - horizontal coordinate, in the chosen space.
 * @param y - vertical coordinate, in the chosen space.
 * @param shot - metrics of the most recent viewport screenshot, or null.
 * @param space - "auto" | "image" | "viewport"; "auto" means image pixels when
 *   a viewport screenshot has been taken, viewport pixels otherwise.
 * @returns the CSS-pixel point plus the scale that was applied, or null when
 *   the input is not a pair of finite numbers.
 */
export function toViewportPoint(x, y, shot, space = 'auto') {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const asImage = space === 'image' || (space === 'auto' && shot !== null && shot !== undefined);
  if (!asImage) return { x, y, space: 'viewport', scaleX: 1, scaleY: 1, ...(shot ? {} : { noShot: true }) };
  if (!shot) return { x, y, space: 'viewport', scaleX: 1, scaleY: 1, noShot: true };
  const scaleX = Number.isFinite(shot.scaleX) && shot.scaleX > 0 ? shot.scaleX : 1;
  const scaleY = Number.isFinite(shot.scaleY) && shot.scaleY > 0 ? shot.scaleY : 1;
  return { x: x / scaleX, y: y / scaleY, space: 'image', scaleX, scaleY };
}

/**
 * Build the model-facing text envelope that accompanies a screenshot image.
 *
 * This is where the plugin tells the model how to turn what it sees into a
 * click. It must never claim a 1:1 mapping unless the measured scale really is
 * 1, because a false 1:1 claim is what made coordinate clicks miss.
 *
 * @param value - the screenshot tool's output value.
 * @param options.isViewportShot - false for full-page/element captures, whose
 *   pixels are not clickable coordinates.
 * @returns the envelope text.
 */
export function screenshotEnvelope(value, options = {}) {
  const isViewportShot = options.isViewportShot !== false;
  const lines = [
    `<path>${value.path}</path>`,
    '<type>image</type>',
    '<content>',
    `image/png screenshot, ${value.width}x${value.height} px, ${value.bytes} bytes`,
    '</content>',
  ];
  const vp = value.viewport;
  if (isViewportShot && vp) {
    const oneToOne = Math.abs(vp.scaleX - 1) < 0.01 && Math.abs(vp.scaleY - 1) < 0.01;
    if (oneToOne) {
      lines.push(
        `The image is 1:1 with the ${vp.width}x${vp.height} CSS px viewport: pass x/y read off this image straight to firefox_click.`,
      );
    } else {
      lines.push(
        `The image is ${vp.imageWidth}x${vp.imageHeight} px while the viewport is ${Math.round(vp.width)}x${Math.round(vp.height)} CSS px (scale ${vp.scaleX.toFixed(3)}x / ${vp.scaleY.toFixed(3)}y). firefox_click expects coordinates in THIS IMAGE's pixels by default and divides by that scale, so pass the numbers you read off the image unchanged; add space:"viewport" to give CSS pixels instead.`,
      );
    }
  } else if (!isViewportShot) {
    lines.push(
      'This capture is not the viewport (full page or a single element), so its pixels are not clickable coordinates; take a plain viewport screenshot before clicking by x/y, or click by selector/text.',
    );
  }
  if (value.downscaled) {
    lines.push(
      `Note: the attached image was downscaled from ${value.width}x${value.height} px for transmission; coordinates are still measured in the attached image's pixels and firefox_click accounts for that.`,
    );
  }
  return lines.join('\n');
}

/** PNG IHDR gives the true pixel size without decoding the image. */
function pngSize(buffer) {  if (buffer.length < 24) return null;
  const isPng = buffer.readUInt32BE(0) === 0x89504e47;
  if (!isPng) return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

/** W3C/WebDriver Unicode private-use codes for non-printable keys. */
const SPECIAL_KEYS = {
  NULL: '\uE000',
  CANCEL: '\uE001',
  HELP: '\uE002',
  BACKSPACE: '\uE003',
  TAB: '\uE004',
  CLEAR: '\uE005',
  RETURN: '\uE006',
  ENTER: '\uE007',
  SHIFT: '\uE008',
  CONTROL: '\uE009',
  CTRL: '\uE009',
  ALT: '\uE00A',
  PAUSE: '\uE00B',
  ESCAPE: '\uE00C',
  ESC: '\uE00C',
  SPACE: '\uE00D',
  PAGEUP: '\uE00E',
  PAGEDOWN: '\uE00F',
  END: '\uE010',
  HOME: '\uE011',
  LEFT: '\uE012',
  ARROWLEFT: '\uE012',
  UP: '\uE013',
  ARROWUP: '\uE013',
  RIGHT: '\uE014',
  ARROWRIGHT: '\uE014',
  DOWN: '\uE015',
  ARROWDOWN: '\uE015',
  INSERT: '\uE016',
  DELETE: '\uE017',
  SEMICOLON: '\uE018',
  EQUALS: '\uE019',
  NUMPAD0: '\uE01A',
  F1: '\uE031',
  F2: '\uE032',
  F3: '\uE033',
  F4: '\uE034',
  F5: '\uE035',
  F6: '\uE036',
  F7: '\uE037',
  F8: '\uE038',
  F9: '\uE039',
  F10: '\uE03A',
  F11: '\uE03B',
  F12: '\uE03C',
  META: '\uE03D',
  CMD: '\uE03D',
  COMMAND: '\uE03D',
  SUPER: '\uE03D',
  WIN: '\uE03D',
  ZENKAKUHANKAKU: '\uE040',
};

const MODIFIER_KEYS = new Set(['\uE008', '\uE009', '\uE00A', '\uE03D']);

/** Turn one chord such as "Ctrl+Shift+T" into W3C key actions. */
function chordActions(chord) {
  const parts = chord
    .split('+')
    .map((p) => p.trim())
    .filter((p) => p !== '');
  if (parts.length === 0) throw new Error(`Empty key chord: "${chord}"`);

  const codes = parts.map((part) => {
    const upper = part.toUpperCase();
    if (Object.prototype.hasOwnProperty.call(SPECIAL_KEYS, upper)) return SPECIAL_KEYS[upper];
    if ([...part].length === 1) return part;
    throw new Error(
      `Unknown key "${part}" in chord "${chord}". Use single characters or names like Enter, Tab, Escape, Backspace, Delete, ArrowUp, Home, End, PageUp, PageDown, F1-F12, Space, Ctrl, Shift, Alt, Meta.`,
    );
  });

  const modifiers = codes.filter((c) => MODIFIER_KEYS.has(c));
  const primary = codes.filter((c) => !MODIFIER_KEYS.has(c));
  const actions = [];
  for (const m of modifiers) actions.push({ type: 'keyDown', value: m });
  for (const k of primary) actions.push({ type: 'keyDown', value: k });
  for (const k of [...primary].reverse()) actions.push({ type: 'keyUp', value: k });
  for (const m of [...modifiers].reverse()) actions.push({ type: 'keyUp', value: m });
  return actions;
}

function keyboardPayload(chords) {
  const actions = chords.flatMap((chord) => chordActions(chord));
  return [{ type: 'key', id: 'keyboard', actions }];
}

/** True when a whitespace-separated token can stand alone as one chord. */
function isChordLike(token) {
  if (token.includes('+')) return true;
  if (Object.prototype.hasOwnProperty.call(SPECIAL_KEYS, token.toUpperCase())) return true;
  return [...token].length === 1;
}

/**
 * Split "Ctrl+L, Return" (or "Ctrl+L Return") into individual chords.
 * Commas/semicolons are always separators; whitespace separates only when
 * every token is independently a valid chord, so "Ctrl+L" stays intact.
 */
function splitChords(input) {
  const raw = String(input).trim();
  if (raw === '') return [];
  if (/[,;]/.test(raw)) {
    return raw
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter((s) => s !== '');
  }
  const tokens = raw.split(/\s+/).filter((s) => s !== '');
  if (tokens.length > 1 && tokens.every(isChordLike)) return tokens;
  return [raw];
}

function xpathLiteral(value) {
  if (!value.includes('"')) return `"${value}"`;
  if (!value.includes("'")) return `'${value}'`;
  const parts = value.split('"').map((p) => `"${p}"`);
  return `concat(${parts.join(`, '"', `)})`;
}

function resolveWorkspacePath(cwd, target) {
  return path.isAbsolute(target) ? target : path.resolve(cwd ?? process.cwd(), target);
}

function jsonSafe(value, depth = 0) {
  if (value === undefined) return null;
  if (value === null) return null;
  const t = typeof value;
  if (t === 'string' || t === 'number' || t === 'boolean') return value;
  if (t === 'bigint') return String(value);
  if (t === 'function') return '[function]';
  if (depth > 6) return '[deep]';
  if (Array.isArray(value)) return value.slice(0, 500).map((v) => jsonSafe(v, depth + 1));
  if (t === 'object') {
    if (value[ELEMENT_KEY]) return { [ELEMENT_KEY]: String(value[ELEMENT_KEY]) };
    const out = {};
    let n = 0;
    for (const [k, v] of Object.entries(value)) {
      if (n++ >= 200) break;
      out[k] = jsonSafe(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

const text = (value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }];

export function apply(ctx, config) {
  const cfg = config ?? {};
  const log = (message) => {
    try {
      ctx.logger?.debug?.(`[firefox-control] ${message}`);
    } catch {
      /* logging is best-effort */
    }
  };
  const manager = new FirefoxManager({ ...cfg, log });
  const marionette = new Marionette({
    host: manager.host,
    port: manager.port,
    timeoutMs: Number(cfg.commandTimeoutMs ?? 30_000),
    log,
  });

  const toolCwd = (exec) => exec?.agent?.session?.header?.cwd;
  const screenshotDir = cfg.screenshotDir ?? 'browser-screenshots';

  /**
   * IMPORTANT: on unload we only drop the socket. Firefox keeps running —
   * that is the whole point of this plugin. Do not add a quit here.
   */
  ctx.effect(
    () => () => {
      marionette.dispose();
    },
    'firefox-control: detach Marionette client (Firefox is deliberately left running)',
  );

  /** Attach to (or start) Firefox and make sure a Marionette session exists. */
  async function ensure() {
    const info = await manager.launch({});
    await marionette.connect();
    return info;
  }

  async function currentUrlTitle() {
    const url = unwrap(await marionette.send('WebDriver:GetCurrentURL', {}));
    const title = unwrap(await marionette.send('WebDriver:GetTitle', {}));
    return { url: typeof url === 'string' ? url : '', title: typeof title === 'string' ? title : '' };
  }

  /**
   * CSS-pixel viewport facts. A screenshot comes back in device pixels, so this
   * is what turns the pixels the model sees into the pixels a click needs.
   */
  async function viewportMetrics() {
    const res = await marionette.send('WebDriver:ExecuteScript', {
      script:
        'return { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio, scrollX: window.scrollX, scrollY: window.scrollY };',
      args: [],
    });
    const value = jsonSafe(unwrap(res));
    if (!value || typeof value !== 'object' || !Number.isFinite(value.width) || value.width <= 0) return null;
    return value;
  }

  /** Metrics of the most recent viewport screenshot, used to map click points. */
  let lastViewportShot = null;

  /** Current URL, or null while a navigation is in flight (Marionette throws). */
  async function currentUrlSafe() {
    try {
      const url = unwrap(await marionette.send('WebDriver:GetCurrentURL', {}));
      return typeof url === 'string' && url !== '' ? url : null;
    } catch {
      return null;
    }
  }

  /** Best-effort wait for the current document to finish loading. */
  async function waitForDocumentReady(timeoutMs = 2500) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      try {
        const res = await marionette.send('WebDriver:ExecuteScript', {
          script: 'return document.readyState;',
          args: [],
        });
        if (unwrap(res) === 'complete') return true;
      } catch {
        /* the document is being replaced right now */
      }
      await sleep(150);
    }
    return false;
  }

  /**
   * Give a click a moment to commit a navigation, so the result describes the
   * page after the click instead of the one the browser has already left.
   *
   * A fixed wait is wrong in both directions: too short and a real navigation
   * is reported as "nothing happened", too long and every non-navigating click
   * stalls. So this watches the two signals that actually mean a navigation is
   * under way — the URL changing, or Marionette refusing to answer because the
   * old document is being unloaded — and gives up early only once the page is
   * demonstrably quiet.
   *
   * @param before - URL observed before the click, or null when unknown.
   * @param waitMs - overall budget; 0 returns immediately.
   * @returns whether the URL changed, the previous URL, and how long it waited.
   */
  async function settleNavigation(before, waitMs = 5000) {
    const budget = Number.isFinite(waitMs) ? Math.min(30_000, Math.max(0, waitMs)) : 5000;
    if (before === null || budget === 0) return { changed: false, waitedMs: 0 };
    const started = Date.now();
    const quietMs = 700;
    let sawUnload = false;
    while (Date.now() - started < budget) {
      await sleep(120);
      let now = null;
      let unloading = false;
      try {
        const url = unwrap(await marionette.send('WebDriver:GetCurrentURL', {}));
        now = typeof url === 'string' && url !== '' ? url : null;
      } catch {
        unloading = true;
      }
      if (unloading) {
        sawUnload = true;
        continue;
      }
      if (now !== null && now !== before) {
        await waitForDocumentReady();
        return { changed: true, from: before, waitedMs: Date.now() - started };
      }
      if (!sawUnload && Date.now() - started >= quietMs) {
        return { changed: false, waitedMs: Date.now() - started };
      }
    }
    return { changed: false, waitedMs: Date.now() - started };
  }

  async function findElement(using, value) {
    const res = await marionette.send('WebDriver:FindElement', { using, value });
    const id = elementId(res);
    if (!id) throw new Error(`Element not found (${using}: ${value})`);
    return id;
  }

  async function clickByText(query) {
    const literal = xpathLiteral(query);
    const interactive =
      "self::a or self::button or self::summary or self::label or @role='button' or @role='link' or @role='tab' or @role='menuitem' or @role='option' or (self::input and (@type='submit' or @type='button' or @type='reset'))";
    const candidates = [
      `//*[(${interactive}) and normalize-space(.)=${literal}]`,
      `//*[(${interactive}) and contains(normalize-space(.), ${literal})]`,
      `//*[normalize-space(.)=${literal}]`,
      `//*[contains(normalize-space(.), ${literal})]`,
    ];
    for (const xpath of candidates) {
      try {
        return await findElement('xpath', xpath);
      } catch {
        /* try the next strategy */
      }
    }
    throw new Error(
      `No element matching text ${JSON.stringify(query)} was found. Try a CSS selector instead (use firefox_get_html to inspect the page).`,
    );
  }

  async function performActions(actions) {
    await marionette.send('WebDriver:PerformActions', { actions });
    try {
      await marionette.send('WebDriver:ReleaseActions', {});
    } catch {
      /* release is best-effort */
    }
  }

  // ---------------------------------------------------------------------
  // firefox_status
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_status',
    description:
      'Report whether the persistent Firefox is running, plus its pid, profile, current page and tab count. Never starts or stops Firefox. Use it to check the browser is still alive.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: {
      schema: { type: 'object', properties: {} },
      render: (_args, value) => text(value),
    },
    isConcurrencySafe: () => true,
    async execute() {
      const portOpen = await manager.isPortOpen();
      const marker = manager.readMarker();
      const base = {
        running: portOpen,
        controllable: false,
        plugin: { name: pkg.name, version: pkg.version },
        pid: manager.markerPidAlive() ?? marker?.pid ?? null,
        port: manager.port,
        host: manager.host,
        profileDir: manager.profileDir,
        logFile: manager.logFile,
        executable: marker?.executable ?? manager.resolveExecutable(),
        startedAt: marker?.startedAt ?? null,
        detachMode: marker?.mode ?? manager.detach,
        unit: marker?.unit ?? null,
        display: marker?.display ?? {
          DISPLAY: process.env.DISPLAY ?? null,
          WAYLAND_DISPLAY: process.env.WAYLAND_DISPLAY ?? null,
          XDG_SESSION_TYPE: process.env.XDG_SESSION_TYPE ?? null,
        },
      };
      if (!portOpen) return base;
      try {
        await marionette.connect();
        const { url, title } = await currentUrlTitle();
        const handles = unwrap(await marionette.send('WebDriver:GetWindowHandles', {}));
        return {
          ...base,
          controllable: true,
          url,
          title,
          tabs: Array.isArray(handles) ? handles.length : null,
        };
      } catch (error) {
        return { ...base, controllable: false, error: String(error?.message ?? error) };
      }
    },
  });

  // ---------------------------------------------------------------------
  // firefox_open
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_open',
    description:
      'Open Firefox, or attach to the one already running, and optionally navigate to a URL. Firefox is launched as a persistent visible window and is NOT closed afterwards. Returns pid, profile and the current page.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL to open (optional; leaves the current page when omitted)' },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', properties: {} },
      render: (_args, value) => text(value),
    },
    async execute(args) {
      const info = await ensure();
      let page = { url: '', title: '' };
      if (args.url) {
        await marionette.send('WebDriver:Navigate', { url: args.url });
        page = await currentUrlTitle();
      } else {
        page = await currentUrlTitle();
      }
      return {
        open: true,
        launched: info.launched === true,
        reused: info.reused === true,
        pid: info.pid ?? null,
        port: info.port,
        profileDir: info.profileDir,
        detachMode: info.mode ?? null,
        url: page.url,
        title: page.title,
        note: 'Firefox stays running after this call. Do not close it when finished.',
      };
    },
  });

  // ---------------------------------------------------------------------
  // firefox_navigate
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_navigate',
    description:
      'Navigate the current Firefox tab to a URL (starting Firefox first if needed). Set newTab to open it in a fresh tab. Returns the new title and URL.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL to navigate to' },
        newTab: { type: 'boolean', description: 'Open the URL in a new tab (default false)' },
      },
      required: ['url'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', properties: {} },
      render: (_args, value) => text(value),
    },
    async execute(args) {
      await ensure();
      if (args.newTab === true) {
        await marionette.send('WebDriver:NewWindow', { type: 'tab' });
      }
      await marionette.send('WebDriver:Navigate', { url: args.url });
      const page = await currentUrlTitle();
      return { ...page, newTab: args.newTab === true };
    },
  });

  // ---------------------------------------------------------------------
  // firefox_screenshot
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_screenshot',
    description:
      'Capture the Firefox page as a PNG and return the image itself (a vision-capable model sees it directly), plus its file path. Coordinates read off the image can be passed straight to firefox_click, which applies the device-pixel scale for you. Use fullPage for the whole scrollable page, or selector to capture one element.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Output PNG path (absolute or workspace-relative; default auto-generated under browser-screenshots/)' },
        fullPage: { type: 'boolean', description: 'Capture the full scrollable page instead of the viewport (default false)' },
        selector: { type: 'string', description: 'CSS selector of a single element to capture' },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          image: {
            type: 'object',
            properties: {
              attachmentId: { type: 'string' },
              mediaType: { type: 'string' },
              bytes: { type: 'integer' },
              width: { type: 'integer' },
              height: { type: 'integer' },
              name: { type: 'string' },
              originalDimensions: {
                type: 'object',
                properties: { width: { type: 'integer' }, height: { type: 'integer' } },
              },
            },
          },
        },
      },
      render: (_args, value) => screenshotContent(value),
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      await ensure();
      const params = { full: args.fullPage === true, hash: false };
      if (args.selector) params.id = await findElement('css selector', args.selector);

      const shot = await marionette.send('WebDriver:TakeScreenshot', params);
      const base64 = unwrap(shot);
      if (typeof base64 !== 'string' || base64 === '') throw new Error('Firefox returned an empty screenshot');
      const buffer = Buffer.from(base64, 'base64');

      const cwd = toolCwd(exec);
      let target;
      if (args.path) {
        target = resolveWorkspacePath(cwd, args.path);
      } else {
        const dir = resolveWorkspacePath(cwd, screenshotDir);
        fs.mkdirSync(dir, { recursive: true });
        target = path.join(dir, `firefox-${Date.now()}.png`);
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, buffer);

      const size = pngSize(buffer) ?? { width: 0, height: 0 };
      const value = {
        path: target,
        width: size.width,
        height: size.height,
        bytes: buffer.length,
        mediaType: 'image/png',
      };

      // Only a plain viewport capture maps onto click coordinates; a full-page
      // or single-element capture does not.
      const isViewportShot = args.fullPage !== true && !args.selector;
      let metrics = null;
      if (isViewportShot) {
        try {
          metrics = await viewportMetrics();
        } catch {
          metrics = null;
        }
      }
      if (metrics) {
        value.viewport = {
          width: metrics.width,
          height: metrics.height,
          devicePixelRatio: Number.isFinite(metrics.dpr) ? metrics.dpr : null,
          scrollX: metrics.scrollX ?? 0,
          scrollY: metrics.scrollY ?? 0,
        };
      }

      const attachments = ctx.get('attachments');
      if (attachments) {
        try {
          const ref = await attachments.saveImage({
            data: buffer,
            mediaType: 'image/png',
            name: path.basename(target),
          });
          const imageRef = imageRefFromValue(ref);
          if (imageRef === null) {
            value.imageError = `the attachment service returned an unusable reference for ${path.basename(target)}; use the read_image tool on the returned path`;
          } else {
            value.image = imageRef;
            if (ref.originalDimensions !== undefined) value.downscaled = true;
          }
        } catch (error) {
          value.imageError = String(error?.message ?? error);
        }
      } else {
        value.imageError = 'no attachment service is mounted; use the read_image tool on the returned path';
      }

      // The model reads coordinates off the image it was *sent*, which may be a
      // downscaled copy of the PNG, so the click scale is measured against the
      // attached image rather than the file.
      const shownWidth = value.image?.width ?? size.width;
      const shownHeight = value.image?.height ?? size.height;
      const shownScaleX = metrics && metrics.width > 0 ? shownWidth / metrics.width : 1;
      const shownScaleY = metrics && metrics.height > 0 ? shownHeight / metrics.height : 1;
      if (metrics) {
        value.viewport = {
          ...value.viewport,
          imageWidth: shownWidth,
          imageHeight: shownHeight,
          scaleX: Number(shownScaleX.toFixed(4)),
          scaleY: Number(shownScaleY.toFixed(4)),
        };
      }
      if (isViewportShot && metrics) {
        lastViewportShot = {
          imageWidth: shownWidth,
          imageHeight: shownHeight,
          viewportWidth: metrics.width,
          viewportHeight: metrics.height,
          scaleX: shownScaleX,
          scaleY: shownScaleY,
          scrollX: metrics.scrollX ?? 0,
          scrollY: metrics.scrollY ?? 0,
          at: new Date().toISOString(),
        };
      }

      value.envelope = screenshotEnvelope(value, { isViewportShot });
      return value;
    },
  });

  // ---------------------------------------------------------------------
  // firefox_click
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_click',
    description:
      'Click in Firefox. Give a CSS selector, or visible link/button text, or x/y coordinates read off a firefox_screenshot (image pixels by default — the scale to the real viewport is applied automatically, and the applied mapping is echoed back under "click"). Waits briefly for a navigation to commit, so the returned URL is the page after the click.',
    parameters: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector of the element to click' },
        text: { type: 'string', description: 'Visible text of a link/button to click (alternative to selector)' },
        x: { type: 'number', description: 'Horizontal coordinate (use with y)' },
        y: { type: 'number', description: 'Vertical coordinate (use with x)' },
        space: {
          type: 'string',
          enum: ['image', 'viewport'],
          description:
            'Coordinate space of x/y: "image" (pixels of the last viewport screenshot, the default when one exists) or "viewport" (CSS pixels).',
        },
        waitMs: {
          type: 'number',
          description:
            'Maximum time to wait for a navigation triggered by the click, in ms (default 5000; returns as soon as the page is quiet, 0 to return immediately).',
        },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', properties: {} },
      render: (_args, value) => text(value),
    },
    async execute(args) {
      await ensure();
      const before = await currentUrlSafe();
      let mapping = null;
      if (args.selector) {
        await marionette.send('WebDriver:ElementClick', { id: await findElement('css selector', args.selector) });
      } else if (args.text) {
        await marionette.send('WebDriver:ElementClick', { id: await clickByText(args.text) });
      } else if (Number.isFinite(args.x) && Number.isFinite(args.y)) {
        const point = toViewportPoint(args.x, args.y, lastViewportShot, args.space ?? 'auto');
        if (point === null) throw new Error('x and y must both be finite numbers.');
        let bounds = null;
        try {
          bounds = await viewportMetrics();
        } catch {
          bounds = null;
        }
        if (bounds && (point.x < 0 || point.y < 0 || point.x > bounds.width || point.y > bounds.height)) {
          const scaleNote =
            point.space === 'image' && lastViewportShot
              ? ` The last viewport screenshot is ${lastViewportShot.imageWidth}x${lastViewportShot.imageHeight} px against a ${Math.round(lastViewportShot.viewportWidth)}x${Math.round(lastViewportShot.viewportHeight)} CSS px viewport (scale ${lastViewportShot.scaleX.toFixed(3)}x / ${lastViewportShot.scaleY.toFixed(3)}y), so image coordinates are already converted.`
              : '';
          throw new Error(
            `Click point (${Math.round(point.x)}, ${Math.round(point.y)}) CSS px is outside the ${bounds.width}x${bounds.height} viewport.${scaleNote} Take a fresh firefox_screenshot and use coordinates read off it.`,
          );
        }
        // Echo the mapping: a silent switch between image and viewport pixels
        // is indistinguishable from a click that simply missed.
        mapping = {
          requested: { x: args.x, y: args.y, space: args.space ?? 'auto' },
          applied: { x: Math.round(point.x), y: Math.round(point.y), space: point.space },
          scaleX: Number(point.scaleX.toFixed(4)),
          scaleY: Number(point.scaleY.toFixed(4)),
        };
        if (point.noShot) {
          mapping.note =
            'No viewport screenshot on record, so x/y were used as CSS pixels. Take a firefox_screenshot first to click in image pixels.';
        }
        await performActions([
          {
            type: 'pointer',
            id: 'mouse',
            parameters: { pointerType: 'mouse' },
            actions: [
              { type: 'pointerMove', x: Math.round(point.x), y: Math.round(point.y), origin: 'viewport', duration: 0 },
              { type: 'pointerDown', button: 0 },
              { type: 'pointerUp', button: 0 },
            ],
          },
        ]);
      } else {
        throw new Error('Provide one of: selector, text, or both x and y.');
      }
      const navigation = await settleNavigation(before, args.waitMs);
      const page = await currentUrlTitle();
      return { ...page, navigation, ...(mapping ? { click: mapping } : {}) };
    },
  });

  // ---------------------------------------------------------------------
  // firefox_type
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_type',
    description:
      'Type text into Firefox. With a selector the element is focused and filled; without one the text goes to whatever is focused. Set submit to press Enter afterwards. Waits briefly for a navigation to commit.',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Text to type' },
        selector: { type: 'string', description: 'CSS selector of the input (optional; types into the focused element when omitted)' },
        submit: { type: 'boolean', description: 'Press Enter after typing (default false)' },
        clear: { type: 'boolean', description: 'Clear the field first (default false; only with selector)' },
        waitMs: { type: 'number', description: 'Maximum time to wait for a navigation, in ms (default 5000; returns as soon as the page is quiet, 0 to return immediately)' },
      },
      required: ['text'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', properties: {} },
      render: (_args, value) => text(value),
    },
    async execute(args) {
      await ensure();
      const before = await currentUrlSafe();
      if (args.selector) {
        const id = await findElement('css selector', args.selector);
        if (args.clear === true) await marionette.send('WebDriver:ElementClear', { id });
        await marionette.send('WebDriver:ElementSendKeys', {
          id,
          text: args.submit === true ? `${args.text}\uE007` : args.text,
        });
      } else {
        // Type into whatever is focused, one code point per key action.
        const actions = [];
        for (const ch of args.text) {
          actions.push({ type: 'keyDown', value: ch }, { type: 'keyUp', value: ch });
        }
        if (args.submit === true) {
          actions.push({ type: 'keyDown', value: '\uE007' }, { type: 'keyUp', value: '\uE007' });
        }
        await performActions([{ type: 'key', id: 'keyboard', actions }]);
      }
      const navigation = await settleNavigation(before, args.waitMs);
      const page = await currentUrlTitle();
      return { ok: true, ...page, navigation };
    },
  });

  // ---------------------------------------------------------------------
  // firefox_keys
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_keys',
    description:
      'Send keyboard shortcuts to Firefox, e.g. "Ctrl+L" (address bar), "Ctrl+T" (new tab), "Escape", or "Ctrl+L, example.com, Return" to navigate. Separate chords with commas or spaces. Waits briefly for a navigation to commit.',
    parameters: {
      type: 'object',
      properties: {
        keys: { type: 'string', description: 'Key chord(s), e.g. "Ctrl+L" or "Ctrl+Shift+T, Return"' },
        waitMs: { type: 'number', description: 'Maximum time to wait for a navigation, in ms (default 5000; returns as soon as the page is quiet, 0 to return immediately)' },
      },
      required: ['keys'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', properties: {} },
      render: (_args, value) => text(value),
    },
    async execute(args) {
      await ensure();
      const before = await currentUrlSafe();
      const chords = splitChords(args.keys);
      if (chords.length === 0) throw new Error('keys must be a non-empty string');
      await performActions(keyboardPayload(chords));
      const navigation = await settleNavigation(before, args.waitMs);
      const page = await currentUrlTitle();
      return { ok: true, sent: chords, ...page, navigation };
    },
  });

  // ---------------------------------------------------------------------
  // firefox_eval
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_eval',
    description:
      'Evaluate JavaScript in the current Firefox page and return the JSON-serialized result. Accepts either a plain expression ("document.title") or a function body ("const x = 1; return x;").',
    parameters: {
      type: 'object',
      properties: {
        script: { type: 'string', description: 'JavaScript expression or function body to evaluate' },
      },
      required: ['script'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', properties: {} },
      render: (_args, value) => text(value),
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      await ensure();
      const script = /\breturn\b/.test(args.script) ? args.script : `return (${args.script});`;
      const res = await marionette.send('WebDriver:ExecuteScript', { script, args: [] });
      return { result: jsonSafe(unwrap(res)) };
    },
  });

  // ---------------------------------------------------------------------
  // firefox_get_text
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_get_text',
    description: 'Read visible text from the Firefox page: the element matching a CSS selector, or the whole body when no selector is given.',
    parameters: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector (optional)' },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', properties: {} },
      render: (_args, value) => text(value),
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      await ensure();
      const script = args.selector
        ? 'try { const el = document.querySelector(arguments[0]); return el ? el.innerText : null; } catch (e) { return { error: String(e) }; }'
        : 'return document.body ? document.body.innerText : "";';
      const res = await marionette.send('WebDriver:ExecuteScript', {
        script,
        args: args.selector ? [args.selector] : [],
      });
      const value = unwrap(res);
      if (value && typeof value === 'object' && value.error) throw new Error(value.error);
      return { text: typeof value === 'string' ? value : '', found: typeof value === 'string' };
    },
  });

  // ---------------------------------------------------------------------
  // firefox_get_html
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_get_html',
    description: 'Read the outer HTML of the element matching a CSS selector, or of the whole document when no selector is given. Truncated to maxLength characters.',
    parameters: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector (optional)' },
        maxLength: { type: 'number', description: 'Truncate to this many characters (default 20000)' },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', properties: {} },
      render: (_args, value) => text(value),
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      await ensure();
      const script = args.selector
        ? 'try { const el = document.querySelector(arguments[0]); return el ? el.outerHTML : null; } catch (e) { return { error: String(e) }; }'
        : 'return document.documentElement.outerHTML;';
      const res = await marionette.send('WebDriver:ExecuteScript', {
        script,
        args: args.selector ? [args.selector] : [],
      });
      const value = unwrap(res);
      if (value && typeof value === 'object' && value.error) throw new Error(value.error);
      const html = typeof value === 'string' ? value : '';
      const max = Math.max(1, Math.min(500_000, Number(args.maxLength ?? 20_000)));
      return { html: html.slice(0, max), truncated: html.length > max, length: html.length };
    },
  });

  // ---------------------------------------------------------------------
  // firefox_tabs
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_tabs',
    description:
      'Manage Firefox tabs: action "list" (default) reports every tab, "new" opens one (optionally at a URL), "switch" focuses one by index or handle, "close" closes the current tab. Closing the last remaining tab is refused so Firefox keeps running.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'new', 'switch', 'close'], description: 'Action to perform (default "list")' },
        index: { type: 'number', description: 'Zero-based tab index for "switch"' },
        handle: { type: 'string', description: 'Tab handle for "switch" (alternative to index)' },
        url: { type: 'string', description: 'URL for "new"' },
        titles: { type: 'boolean', description: 'For "list", include each tab title/URL by briefly focusing it (default true)' },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', properties: {} },
      render: (_args, value) => text(value),
    },
    async execute(args) {
      await ensure();
      const action = args.action ?? 'list';

      const handles = () => marionette.send('WebDriver:GetWindowHandles', {}).then(unwrap);
      const current = () => marionette.send('WebDriver:GetWindowHandle', {}).then(unwrap);

      if (action === 'new') {
        await marionette.send('WebDriver:NewWindow', { type: 'tab' });
        if (args.url) await marionette.send('WebDriver:Navigate', { url: args.url });
        const page = await currentUrlTitle();
        const list = await handles();
        return { ok: true, tabs: list.length, ...page };
      }

      if (action === 'switch') {
        const list = await handles();
        let target = null;
        if (args.handle) target = args.handle;
        else if (Number.isFinite(args.index)) target = list[Math.trunc(args.index)] ?? null;
        if (!target) throw new Error(`No tab matches the requested ${args.handle ? 'handle' : `index ${args.index}`}; there are ${list.length} tabs.`);
        await marionette.send('WebDriver:SwitchToWindow', { handle: target });
        const page = await currentUrlTitle();
        return { ok: true, handle: target, ...page };
      }

      if (action === 'close') {
        const list = await handles();
        if (list.length <= 1) {
          return {
            ok: false,
            closed: false,
            reason:
              'Refused: this is the last tab, and closing it would quit Firefox. This plugin keeps Firefox running by design.',
            tabs: list.length,
          };
        }
        await marionette.send('WebDriver:CloseWindow', {});
        const page = await currentUrlTitle();
        return { ok: true, closed: true, tabs: list.length - 1, ...page };
      }

      // list
      const list = await handles();
      const active = await current();
      const includeTitles = args.titles !== false;
      const tabs = [];
      for (let i = 0; i < list.length; i += 1) {
        const handle = list[i];
        const entry = { index: i, handle, current: handle === active };
        if (includeTitles) {
          try {
            await marionette.send('WebDriver:SwitchToWindow', { handle });
            const page = await currentUrlTitle();
            entry.title = page.title;
            entry.url = page.url;
          } catch {
            entry.title = null;
          }
        }
        tabs.push(entry);
      }
      if (includeTitles && active) {
        try {
          await marionette.send('WebDriver:SwitchToWindow', { handle: active });
        } catch {
          /* restoring focus is best-effort */
        }
      }
      return { tabs, count: tabs.length, activeHandle: active };
    },
  });

  // ---------------------------------------------------------------------
  // firefox_wait
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_wait',
    description: 'Wait a number of milliseconds (for slow pages, animations or lazy content) without touching the browser.',
    parameters: {
      type: 'object',
      properties: { ms: { type: 'number', description: 'Milliseconds to wait (1-60000)' } },
      required: ['ms'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', properties: {} },
      render: (_args, value) => text(value),
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      const ms = Math.min(60_000, Math.max(1, Number(args.ms)));
      await sleep(ms);
      return { ok: true, waitedMs: ms };
    },
  });

  // ---------------------------------------------------------------------
  // firefox_focus
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_focus',
    description:
      'Bring the Firefox window to the front (and optionally maximize it) so a human can watch the automation. On Wayland the compositor may still decide the final placement.',
    parameters: {
      type: 'object',
      properties: { maximize: { type: 'boolean', description: 'Also maximize the window (default false)' } },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', properties: {} },
      render: (_args, value) => text(value),
    },
    async execute(args) {
      await ensure();
      const handle = unwrap(await marionette.send('WebDriver:GetWindowHandle', {}));
      try {
        await marionette.send('WebDriver:SwitchToWindow', { handle });
      } catch {
        /* already focused */
      }
      if (args.maximize === true) {
        try {
          await marionette.send('WebDriver:MaximizeWindow', { handle });
        } catch (error) {
          return { ok: true, maximized: false, warning: String(error?.message ?? error) };
        }
      }
      const page = await currentUrlTitle();
      return { ok: true, maximized: args.maximize === true, ...page };
    },
  });

  // ---------------------------------------------------------------------
  // firefox_close  (explicit only — the one path that may stop Firefox)
  // ---------------------------------------------------------------------
  ctx.tools.register({
    name: 'firefox_close',
    description:
      'ONLY for an explicit user request to shut Firefox down. By default this refuses and explains that Firefox is meant to stay open. Pass confirm=true to actually quit, or tab=true to close just the current tab (refused when it is the last one).',
    parameters: {
      type: 'object',
      properties: {
        confirm: { type: 'boolean', description: 'Must be true to actually quit Firefox' },
        tab: { type: 'boolean', description: 'Close only the current tab instead of the whole browser' },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', properties: {} },
      render: (_args, value) => text(value),
    },
    async execute(args) {
      if (args.tab === true) {
        const list = unwrap(await marionette.send('WebDriver:GetWindowHandles', {}));
        if (!Array.isArray(list) || list.length <= 1) {
          return {
            ok: false,
            closed: false,
            reason: 'Refused: this is the last tab, and closing it would quit Firefox.',
          };
        }
        await marionette.send('WebDriver:CloseWindow', {});
        return { ok: true, closed: true, tabs: list.length - 1 };
      }

      if (args.confirm !== true) {
        return {
          ok: false,
          closed: false,
          reason:
            'Refused: firefox_close requires confirm=true. This plugin deliberately keeps Firefox running after control operations; only call it when the user explicitly asks to shut Firefox down.',
          running: await manager.isPortOpen(),
        };
      }

      await manager.quit({ marionette });
      return { ok: true, closed: true, running: await manager.isPortOpen() };
    },
  });

  log(`ready (port ${manager.port}, profile ${manager.profileDir})`);
}

export { defaultProfileDir };
