#!/usr/bin/env node
/**
 * chrome.mjs — 专属常驻 Chrome 的纯客户端控制器。
 *
 * 架构（对应 chrome.json 的 policy）：
 *   · serve 命令 = 唯一会启动浏览器的入口，且必须作为【受管后台作业】常驻前台。
 *   · 其余所有命令 = 纯客户端，只连 127.0.0.1:<port> 发 CDP，绝不 spawn Chrome。
 *   · 浏览器不随任何单条命令结束而被杀；只有 stop / job_kill 才结束它。
 *
 * 零依赖：Node >= 22 原生 fetch + WebSocket。
 * 用法：node chrome.mjs <command> [args...]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR    = path.dirname(fileURLToPath(import.meta.url));
const CFG    = JSON.parse(fs.readFileSync(path.join(DIR, 'chrome.json'), 'utf8'));
const P      = p => path.resolve(DIR, p);                 // 配置里的相对路径都相对脚本目录
const PROFILE= P(CFG.profileDir);
const LOG    = P(CFG.logFile);
const STATE  = P(CFG.stateFile);
const PORT   = CFG.port;
const BASE   = `http://${CFG.bind}:${PORT}`;
const CHROME = process.env.CHROME_BIN || CFG.binary;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const out   = o => console.log(o === undefined ? '' : (typeof o === 'string' ? o : JSON.stringify(o, null, 2)));
const die   = m => { console.error('✗ ' + m); process.exit(1); };
const flag  = n => argv.includes(n) && (argv.splice(argv.indexOf(n), 1), true);

const [cmd, ...rest] = process.argv.slice(2);
const argv = rest.slice();

/* ---------------- CDP HTTP ---------------- */
async function api(p, init) {
  const r = await fetch(BASE + p, init);
  if (!r.ok) throw new Error(`${init?.method || 'GET'} ${p} -> HTTP ${r.status}`);
  const t = await r.text();
  try { return JSON.parse(t); } catch { return t; }
}
const alive = async () => { try { return await api('/json/version'); } catch { return null; } };
// /json/list 按「最近激活」排序，序号会漂移；按 id 排序 => 稳定编号（≈创建顺序）
const tabs  = async () => (await api('/json/list')).filter(t => t.type === 'page').sort((a, b) => a.id.localeCompare(b.id));

/** 纯客户端：只检查连接，绝不启动。这是与旧版最根本的区别。 */
async function requireLive() {
  const v = await alive();
  if (!v) die(`专属 Chrome 没在跑（${BASE} 连不上）。\n启动方式（二选一，都是【沙箱外/常驻】）：\n  1) 受管后台作业：node chrome.mjs serve   ← 推荐，用 run_in_background 跑\n  2) 桌面终端：    ./start.sh\n之后所有命令都只是连上去，不再启动。`);
  return v;
}

function allowed(url) {
  if (!CFG.allowlist?.enabled) return true;
  let h; try { h = new URL(/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : 'https://' + url).hostname; } catch { return false; }
  return CFG.allowlist.domains.some(d => h === d || h.endsWith('.' + d));
}

async function pick(explicit) {
  const list = await tabs();
  if (!list.length) return null;
  let t;
  if (explicit) {
    if (/^\d+$/.test(explicit) && +explicit >= 1 && +explicit <= list.length) t = list[+explicit - 1];
    else t = list.find(x => x.id.startsWith(explicit)) || list.find(x => x.url.includes(explicit));
    if (!t) die(`找不到标签「${explicit}」，先跑 tabs 看看`);
  } else {
    const saved = fs.existsSync(STATE) ? fs.readFileSync(STATE, 'utf8').trim() : '';
    t = list.find(x => x.id === saved) || list[0];
  }
  await api('/json/activate/' + t.id).catch(() => {});
  fs.writeFileSync(STATE, t.id);
  return t;
}

/* ---------------- CDP WebSocket 会话 ---------------- */
async function session(wsUrl) {
  const url = wsUrl.replace('localhost', CFG.bind);
  const ws = new WebSocket(url);
  await new Promise((res, rej) => {
    const to = setTimeout(() => rej(new Error('WebSocket 连接超时')), 10000);
    ws.onopen  = () => { clearTimeout(to); res(); };
    ws.onerror = () => { clearTimeout(to); rej(new Error('WebSocket 失败: ' + url)); };
  });
  let seq = 0; const pending = new Map();
  ws.onmessage = ev => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (!m.id || !pending.has(m.id)) return;
    const p = pending.get(m.id); pending.delete(m.id);
    m.error ? p.rej(new Error(m.error.message || JSON.stringify(m.error))) : p.res(m.result);
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq;
    const timer = setTimeout(() => { if (pending.delete(id)) rej(new Error('CDP 超时: ' + method)); }, 30000);
    // 拿到响应就清掉定时器，否则它会吊住 Node 事件循环让进程多挂 30s
    pending.set(id, {
      res: v => { clearTimeout(timer); res(v); },
      rej: e => { clearTimeout(timer); rej(e); },
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
  return { send, close: () => { try { ws.close(); } catch {} for (const p of pending.values()) p.rej(new Error('会话已关闭')); pending.clear(); } };
}

async function ev(s, expression, awaitPromise = false) {
  const r = await s.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise, userGesture: true });
  if (r.exceptionDetails) die('JS 异常: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}
async function waitLoad(s, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if (await ev(s, 'document.readyState') === 'complete') return; } catch {}
    await sleep(200);
  }
}
async function navigate(t, url) {
  if (!allowed(url)) die(`域名不在白名单: ${url}\n允许: ${CFG.allowlist.domains.join(', ')}`);
  const s = await session(t.webSocketDebuggerUrl);
  try {
    await s.send('Page.enable');
    await s.send('Page.navigate', { url: /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : 'https://' + url });
    await sleep(300); await waitLoad(s);
  } finally { s.close(); }
}
async function click(s, sel) {
  const box = await ev(s, `(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center',inline:'center'});const r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  if (!box) die('未找到元素: ' + sel);
  const p = { x: box.x, y: box.y, button: 'left', clickCount: 1 };
  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
  await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p, buttons: 1 });
  await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p, buttons: 0 });
}
const KEYMAP = {
  Enter:     { key: 'Enter',     code: 'Enter',      windowsVirtualKeyCode: 13, text: '\r' },
  Tab:       { key: 'Tab',       code: 'Tab',        windowsVirtualKeyCode: 9 },
  Escape:    { key: 'Escape',    code: 'Escape',     windowsVirtualKeyCode: 27 },
  Backspace: { key: 'Backspace', code: 'Backspace',  windowsVirtualKeyCode: 8 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown',  windowsVirtualKeyCode: 40 },
  ArrowUp:   { key: 'ArrowUp',   code: 'ArrowUp',    windowsVirtualKeyCode: 38 },
  Space:     { key: ' ',         code: 'Space',      windowsVirtualKeyCode: 32, text: ' ' },
};

/* ---------------- 状态展示 ---------------- */
async function showStatus(v) {
  const list = await tabs();
  const active = fs.existsSync(STATE) ? fs.readFileSync(STATE, 'utf8').trim() : '';
  out(`● ${v.Browser}  |  CDP ${BASE}  |  profile ${PROFILE}`);
  out(`  配置: ${CFG.name} · 白名单 ${CFG.allowlist?.enabled ? 'ON [' + CFG.allowlist.domains.join(', ') + ']' : 'OFF'} · 窗口 ${CFG.window.width}×${CFG.window.height}`);
  out(`  标签页 ${list.length} 个（* = 当前操作目标）`);
  list.forEach((t, i) => out(`  ${t.id === active ? '*' : ' '} ${i + 1}. ${t.title || '(无标题)'}\n      ${t.url}\n      id=${t.id}`));
}

/* ---------------- serve：唯一启动入口（常驻前台，跑成受管后台作业）---------------- */
async function serve() {
  fs.mkdirSync(path.dirname(PROFILE), { recursive: true });
  let v = await alive();
  let child = null, owned = false;
  if (v) {
    out(`↻ ${BASE} 已有实例，serve 仅接管保活（不重复启动）`);
  } else {
    const fd = fs.openSync(LOG, 'a');
    const args = [
      `--remote-debugging-port=${PORT}`,
      `--remote-debugging-address=${CFG.bind}`,
      '--remote-allow-origins=*',
      `--user-data-dir=${PROFILE}`,
      ...(CFG.flags || []),
      `--window-size=${CFG.window.width},${CFG.window.height}`,
      `--window-position=${CFG.window.x},${CFG.window.y}`,
      ...(CFG.startupTabs?.length ? CFG.startupTabs : ['about:blank']),
    ];
    // 关键：不做 detached、不 unref —— Chrome 是本常驻进程的子进程，
    // 只要 serve 活着（后台作业不结束），Chrome 就活着。
    child = spawn(CHROME, args, { stdio: ['ignore', fd, fd] });
    owned = true;
    out(`→ 启动 ${CHROME}  pid=${child.pid}  args=${args.slice(0, 4).join(' ')} …`);
    for (let i = 0; i < 80 && !(v = await alive()); i++) await sleep(250);
    if (!v) die(`Chrome 启动失败。日志: ${LOG}\n${fs.readFileSync(LOG, 'utf8').slice(-1200)}`);
    out(`✓ ${v.Browser} 已就绪  ${BASE}`);
    // 打开配置里的起始页（第一个由命令行带上了）
    try {
      const t = (await tabs())[0];
      if (t) { await api('/json/activate/' + t.id).catch(() => {}); fs.writeFileSync(STATE, t.id); }
    } catch {}
  }

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return; stopping = true;
    if (owned) {
      const cur = await alive();
      if (cur) { try { const s = await session(cur.webSocketDebuggerUrl); s.send('Browser.close').catch(() => {}); await sleep(400); s.close(); } catch {} }
      try { child?.kill('SIGTERM'); } catch {}
    }
    out('■ serve 结束，专属 Chrome 已按策略关闭');
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  child?.on('exit', c => { if (!stopping) { out(`Chrome 进程退出 (code=${c})`); shutdown(); } });

  // 保活：进程不退出 + 每秒探测，端口消失则自行收尾
  setInterval(async () => { if (stopping) return; if (!(await alive())) { out('CDP 端口消失'); shutdown(); } }, 1000);
  out('· 常驻中（这是受管后台作业；用 stop 或 job_kill 结束）');
}

/* ---------------- 命令分派 ---------------- */
async function main() {
  if (cmd === 'serve') return serve();
  if (cmd === 'start') { out('start 已废弃：控制器不再启动浏览器。请用受管后台作业跑 `node chrome.mjs serve`，或桌面终端跑 ./start.sh'); return; }

  const v = await requireLive();

  switch (cmd) {
    case 'stop': {
      try { const s = await session(v.webSocketDebuggerUrl); s.send('Browser.close').catch(() => {}); await sleep(500); s.close(); } catch {}
      out('✓ 已通过 CDP 关闭专属 Chrome（serve 后台作业会随之自行结束）'); return;
    }
    case 'status': case 'tabs': await showStatus(v); return;
    case 'new': {
      const t = await api('/json/new?' + encodeURIComponent(argv[0] || 'about:blank'), { method: 'PUT' });
      await api('/json/activate/' + t.id).catch(() => {});
      fs.writeFileSync(STATE, t.id);
      out(`✓ 新标签并设为目标: ${t.url}  (id=${t.id})`); return;
    }
    case 'use':   { const t = await pick(argv[0]); out(`✓ 目标已切换: ${t.title}\n  ${t.url}`); return; }
    case 'close': { const t = await pick(argv[0]); await api('/json/close/' + t.id); out(`✓ 已关闭标签: ${t.url}`); return; }
    case 'nav': case 'goto': {
      const t = await pick(); if (!t) die('没有标签页，先 new');
      await navigate(t, argv[0] || die('用法: nav <url>')); out(`✓ 已打开: ${argv[0]}`); return;
    }
    default: break;
  }

  const t = await pick();
  if (!t) { if (['url','eval','text','html','links','title'].includes(cmd)) return out(''); die('没有可用标签页，先 new'); }
  const s = await session(t.webSocketDebuggerUrl);
  try {
    await s.send('Page.enable'); await s.send('Runtime.enable');
    switch (cmd) {
      case 'url':   out(await ev(s, 'location.href')); break;
      case 'eval': case 'js': {
        let expr = argv.join(' ');
        if (cmd === 'js' || expr.startsWith('@')) {
          const f = cmd === 'js' ? argv[0] : expr.slice(1);
          if (!f) die('用法: js <file.js>');
          expr = fs.readFileSync(path.resolve(f), 'utf8');
        }
        out(await ev(s, expr, true)); break;
      }
      case 'text':  out(await ev(s, 'document.body ? document.body.innerText : ""')); break;
      case 'html':  out(await ev(s, argv[0] ? `document.querySelector(${JSON.stringify(argv[0])})?.outerHTML ?? null` : 'document.documentElement.outerHTML')); break;
      case 'links': out(await ev(s, `[...document.querySelectorAll('a[href]')].map(a=>({text:a.innerText.trim().slice(0,120),href:a.href}))`)); break;
      case 'title': out(await ev(s, 'document.title')); break;
      case 'click': await click(s, argv[0] || die('用法: click <selector>')); out(`✓ 已点击: ${argv[0]}`); break;
      case 'type': {
        const [sel, ...r] = argv; const text = r.join(' ');
        if (!sel) die('用法: type <selector> <text>');
        await click(s, sel); await s.send('Input.insertText', { text });
        out(`✓ 已输入到 ${sel}: ${text}`); break;
      }
      case 'fill': {
        const [sel, ...r] = argv; const val = r.join(' ');
        const ok = await ev(s, `(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;const d=Object.getOwnPropertyDescriptor(e.constructor.prototype,'value');d&&d.set?d.set.call(e,${JSON.stringify(val)}):e.value=${JSON.stringify(val)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
        if (!ok) die('未找到元素: ' + sel);
        out(`✓ 已填充: ${sel}`); break;
      }
      case 'key': {
        const k = KEYMAP[argv[0]] || die('支持按键: ' + Object.keys(KEYMAP).join(', '));
        await s.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
        await s.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
        out(`✓ 按键: ${argv[0]}`); break;
      }
      case 'scroll': { const dy = +argv[0] || 600; await s.send('Input.dispatchMouseEvent', { type:'mouseWheel', x:600, y:400, deltaX:0, deltaY:dy }); out(`✓ 滚动 ${dy}px`); break; }
      case 'wait': {
        const a = argv[0] || '1000';
        if (/^\d+$/.test(a)) { await sleep(+a); out(`✓ 等待 ${a}ms`); }
        else { const end = Date.now() + 20000; while (Date.now() < end) { if (await ev(s, `!!document.querySelector(${JSON.stringify(a)})`)) return out(`✓ 元素出现: ${a}`); await sleep(200); } die('等待超时: ' + a); }
        break;
      }
      case 'shot': {
        const full = flag('--full');
        const r = await s.send('Page.captureScreenshot', { format:'png', captureBeyondViewport:full, fromSurface:true });
        const f = path.resolve(argv.find(a => !a.startsWith('--')) || P(`.chrome-agent/shot-${Date.now()}.png`));
        fs.mkdirSync(path.dirname(f), { recursive:true }); fs.writeFileSync(f, Buffer.from(r.data,'base64'));
        out(`✓ 截图: ${f}`); break;
      }
      case 'pdf': {
        const r = await s.send('Page.printToPDF', { printBackground:true });
        const f = path.resolve(argv[0] || P(`.chrome-agent/page-${Date.now()}.pdf`));
        fs.writeFileSync(f, Buffer.from(r.data,'base64')); out(`✓ PDF: ${f}`); break;
      }
      default:
        out(`chrome.mjs — 专属常驻 Chrome 控制器（读 chrome.json，纯客户端，${BASE}）

【启动/停止】
  serve               ★唯一启动入口，必须跑成受管后台作业（run_in_background）
  stop                关闭这个专属 Chrome（唯一会关它的命令）
  status / tabs       浏览器与标签页（* = 当前目标）

【标签】
  new <url>           新开标签并设为目标
  use <序号|id|片段>  切换目标
  close [目标]        关标签（不是关浏览器）
  nav|goto <url>      导航并等待加载（受白名单约束）

【页面】
  url / title         地址 / 标题
  eval <JS> · js <file>  执行 JS（支持 Promise/@文件）
  text / html [sel] · links  文本 / outerHTML / 全部链接
  click <sel> · type <sel> <text> · fill <sel> <val> · key <Enter|…>
  scroll <px> · wait <ms|selector> · shot [path] [--full] · pdf [path]

每次调用：连上 → 执行 → 断开，浏览器一直留在桌面上。
配置: chrome.json  |  profile: ${PROFILE}`);
    }
  } finally { s.close(); }
}

main().catch(e => die(e.message));
