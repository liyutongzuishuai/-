#!/usr/bin/env node
/* ==========================================================================
   apple-film 渲染器
   沿用 project-intro-video 已验证的骨架：静态服务 → __seek(t) → 双 rAF →
   CDP 截图 → PNG 尺寸校验。新增：画幅/DPR/时长参数化、单帧预览、断点续渲。
   ========================================================================== */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');

/* ---------- 参数 ---------- */
const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};
const flag = (name) => argv.includes('--' + name);

const VW = Number(opt('vw', 1920));
const VH = Number(opt('vh', 1080));
const DPR = Number(opt('dpr', 2));
const FPS = Number(opt('fps', 30));
const DURATION = Number(opt('duration', 26000));
const WORKERS = Number(opt('workers', 3));
const OUT = path.resolve(ROOT, opt('out', 'frames16x9'));
const RESUME = flag('resume');
const STILLS = opt('stills', '');
const ONLY = opt('only', '');
const PAGE = opt('page', 'index.html');

const TOTAL = Math.round((DURATION / 1000) * FPS);
const PW_H = Math.round(VH * DPR);
const PW_W = Math.round(VW * DPR);

/* ---------- 静态服务 ---------- */
const MIME = {
  '.html': 'text/html;charset=utf-8',
  '.js': 'text/javascript;charset=utf-8',
  '.css': 'text/css;charset=utf-8',
  '.json': 'application/json;charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.wav': 'audio/wav',
};

function startServer() {
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent((req.url || '/').split('?')[0]);
    const f = path.join(ROOT, u === '/' ? 'index.html' : u);
    if (!f.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
    fs.readFile(f, (e, buf) => {
      if (e) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, {
        'content-type': MIME[path.extname(f)] || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      res.end(buf);
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}

/* ---------- 工具 ---------- */
function pngSize(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}
const framePath = (i) => path.join(OUT, 'f' + String(i).padStart(5, '0') + '.png');

/* ---------- playwright-core 解析 ---------- */
async function loadPlaywright() {
  const candidates = [
    process.env.PW_CORE,
    '/home/lancetfish/.dsh/profiles/web/node_modules/playwright-core/index.mjs',
    path.join(ROOT, 'node_modules/playwright-core/index.mjs'),
    path.join(ROOT, '..', 'node_modules/playwright-core/index.mjs'),
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return import(pathToFileURL(c).href);
  }
  throw new Error('playwright-core 未找到，可用 PW_CORE=/abs/path/index.mjs 指定');
}

/* ---------- 主流程 ---------- */
async function main() {
  const { chromium } = await loadPlaywright();
  const srv = await startServer();
  const port = srv.address().port;
  const url = `http://127.0.0.1:${port}/${PAGE}`;

  const t0 = Date.now();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--use-gl=swiftshader',
      '--font-render-hinting=none',
      '--force-color-profile=srgb',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--disable-lcd-text',
    ],
  });

  const openPage = async () => {
    const page = await browser.newPage({
      viewport: { width: VW, height: VH },
      deviceScaleFactor: DPR,
    });
    page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 300)));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon/.test(m.text()))
        console.log('[console] ' + m.text().slice(0, 300));
    });
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction('window.__ready === true && typeof window.__duration === "number"', null, { timeout: 60000 });
    return page;
  };

  /* ---------- 单帧预览 ---------- */
  if (STILLS || ONLY) {
    const times = (STILLS || ONLY).split(',').map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n));
    fs.mkdirSync(OUT, { recursive: true });
    const page = await openPage();
    const cdp = await page.context().newCDPSession(page);
    const fonts = await page.evaluate(() => window.__fonts);
    const dur = await page.evaluate(() => window.__duration);
    console.log('[fonts] ' + JSON.stringify(fonts));
    console.log('[duration] ' + dur + '  [grid] ' + VW + 'x' + VH + ' dpr' + DPR + ' -> ' + PW_W + 'x' + PW_H);

    for (const t of times) {
      const st = Date.now();
      await page.evaluate((tt) => new Promise((res) => {
        window.__seek(tt);
        requestAnimationFrame(() => requestAnimationFrame(() => res(1)));
      }), t);
      const buf = await page.screenshot({ type: 'png', animations: 'disabled', caret: 'hide' });
      const sz = pngSize(buf);
      if (!sz || sz.w !== PW_W || sz.h !== PW_H) throw new Error(`still ${t} bad png ${JSON.stringify(sz)}`);
      const fp = path.join(OUT, `still-${String(t).padStart(5, '0')}.png`);
      fs.writeFileSync(fp, buf);
      console.log(`[still] t=${t}ms -> ${path.relative(ROOT, fp)} (${buf.length} B, ${Date.now() - st} ms)`);
    }
    await browser.close();
    srv.close();
    console.log('[done] stills in ' + (Date.now() - t0) + ' ms');
    return;
  }

  /* ---------- 全量渲染 ---------- */
  fs.mkdirSync(OUT, { recursive: true });
  const pages = [], cdps = [];
  for (let k = 0; k < WORKERS; k += 1) {
    const page = await openPage();
    const dur = await page.evaluate(() => window.__duration);
    if (dur !== DURATION) {
      await browser.close(); srv.close();
      throw new Error(`ABORT: __duration=${dur} != ${DURATION}`);
    }
    pages.push(page);
    cdps.push(await page.context().newCDPSession(page));
  }

  const per = Math.ceil(TOTAL / WORKERS);
  const ranges = [];
  for (let k = 0; k < WORKERS; k += 1) {
    const a = k * per;
    const b = Math.min(TOTAL - 1, a + per - 1);
    if (a <= b) ranges.push({ k, a, b });
  }
  console.log(`[plan] total=${TOTAL} frames, ${WORKERS} workers :: ` +
    ranges.map((r) => `w${r.k}:${r.a}..${r.b}`).join('  '));

  let shot = 0, skipped = 0;
  const tStart = Date.now();

  const capture = async (page, cdp, i) => {
    const t = Math.round((i * 1000) / FPS);
    await page.evaluate((tt) => new Promise((res) => {
      window.__seek(tt);
      requestAnimationFrame(() => requestAnimationFrame(() => res(1)));
    }), t);
    // 走 Playwright 的截图通道：它按 deviceScaleFactor 输出真实设备像素
    return page.screenshot({ type: 'png', animations: 'disabled', caret: 'hide' });
  };

  const results = await Promise.all(ranges.map(async (r) => {
    const page = pages[r.k], cdp = cdps[r.k];
    const st = Date.now();
    let n = 0, sk = 0;
    for (let i = r.a; i <= r.b; i += 1) {
      const fp = framePath(i);
      if (RESUME) {
        try {
          const old = fs.readFileSync(fp);
          const sz = pngSize(old);
          if (sz && sz.w === PW_W && sz.h === PW_H && old.length > 20000) { sk += 1; skipped += 1; continue; }
        } catch (e) { /* 缺帧则重渲 */ }
      }
      const buf = await capture(page, cdp, i);
      const sz = pngSize(buf);
      if (!sz || sz.w !== PW_W || sz.h !== PW_H) {
        throw new Error(`frame ${i} invalid png ${JSON.stringify(sz)} bytes=${buf.length}`);
      }
      fs.writeFileSync(fp, buf);
      n += 1; shot += 1;
      if (n % 120 === 0) {
        const el = (Date.now() - st) / 1000;
        console.log(`[w${r.k}] ${n}/${r.b - r.a + 1 - sk}  ${(n / el).toFixed(2)} fps  ${el.toFixed(0)}s`);
      }
    }
    return { worker: r.k, range: `${r.a}-${r.b}`, captured: n, skipped: sk, ms: Date.now() - st };
  }));

  await browser.close();
  srv.close();
  const el = Date.now() - tStart;
  console.log(`[done] captured=${shot} skipped=${skipped} elapsed=${(el / 1000).toFixed(1)}s`);
  console.log('[SUMMARY] ' + JSON.stringify({ vw: VW, vh: VH, dpr: DPR, total: TOTAL, workers: WORKERS, captured: shot, elapsedMs: el, per: results }));
}

main().catch((e) => {
  console.error('FATAL: ' + ((e && e.stack) || e));
  process.exit(1);
});
