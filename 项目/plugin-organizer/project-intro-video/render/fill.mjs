import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const HTML_DIR = path.resolve(import.meta.dirname, '..', 'html');
const FRAMES_DIR = path.resolve(import.meta.dirname, 'frames');
const EXPECTED_MS = 145090;
const FPS = 30;
const W = 1920;
const H = 1080;

const MIME = {
  '.html': 'text/html;charset=utf-8',
  '.js': 'text/javascript;charset=utf-8',
  '.css': 'text/css;charset=utf-8',
  '.json': 'application/json;charset=utf-8',
};

function startServer() {
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent((req.url || '/').split('?')[0]);
    const f = path.join(HTML_DIR, u === '/' ? 'index.html' : u);
    if (!f.startsWith(HTML_DIR)) { res.writeHead(403); res.end('forbidden'); return; }
    fs.readFile(f, (e, b) => {
      if (e) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(b);
    });
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve(srv)));
}

function pngSize(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}
const framePath = (i) => path.join(FRAMES_DIR, 'f' + String(i).padStart(5, '0') + '.png');
const fmt = (ms) => (ms / 1000).toFixed(1) + 's';

async function main() {
  const args = process.argv.slice(2);
  const rangesArg = args[args.indexOf('--ranges') + 1];
  if (!rangesArg) throw new Error('need --ranges "a-b,c-d"');
  const specs = rangesArg.split(',').map((s) => { const p = s.split('-').map(Number); return { a: p[0], b: p[1] }; });

  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  const srv = await startServer();
  const port = srv.address().port;
  const url = 'http://127.0.0.1:' + port + '/index.html';
  console.log('[server] ' + url + ' root=' + HTML_DIR);

  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--force-color-profile=srgb',
           '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  });

  const pages = [], cdps = [], durations = [];
  for (let k = 0; k < specs.length; k++) {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.log('[page' + k + '] pageerror: ' + String(e).slice(0, 200)));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) console.log('[page' + k + '] console-err: ' + m.text().slice(0, 200)); });
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction('window.__ready === true && typeof window.__duration === "number"', null, { timeout: 30000 });
    durations.push(await page.evaluate(() => window.__duration));
    pages.push(page);
    cdps.push(await page.context().newCDPSession(page));
  }

  const timingsCT = (await fetch(url.replace('index.html', 'timings.json'))).headers.get('content-type');
  const tj = await (await fetch(url.replace('index.html', 'timings.json'))).json();
  console.log('[assert] window.__duration = ' + JSON.stringify(durations) + ' | expected ' + EXPECTED_MS);
  console.log('[assert] served timings.json content-type = ' + timingsCT + ' | scenes=' + tj.length + ' lastEnd=' + tj[tj.length - 1].end);
  if (durations.length !== specs.length || durations.some((d) => d !== EXPECTED_MS)) {
    await browser.close(); srv.close();
    throw new Error('ABORT: __duration !== ' + EXPECTED_MS + ' -> ' + JSON.stringify(durations));
  }

  console.log('[plan] ' + specs.map((r, k) => 'w' + k + ':' + r.a + '..' + r.b + '(' + (r.b - r.a + 1) + ')').join('  '));
  const t0 = Date.now();
  let shot = 0;

  const capture = async (page, cdp, i) => {
    const t = Math.round((i * 1000) / FPS);
    await page.evaluate((tt) => new Promise((res) => {
      window.__seek(tt);
      requestAnimationFrame(() => requestAnimationFrame(() => res(1)));
    }), t);
    const r = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, captureBeyondViewport: false });
    return Buffer.from(r.data, 'base64');
  };

  const results = await Promise.all(specs.map(async (r, k) => {
    const page = pages[k], cdp = cdps[k];
    const st = Date.now();
    let n = 0;
    for (let i = r.a; i <= r.b; i++) {
      const buf = await capture(page, cdp, i);
      const sz = pngSize(buf);
      if (!sz || sz.w !== W || sz.h !== H || buf.length < 10000) throw new Error('frame ' + i + ' invalid png ' + JSON.stringify(sz) + ' bytes=' + buf.length);
      fs.writeFileSync(framePath(i), buf);
      n++; shot++;
      if (n % 100 === 0) console.log('[w' + k + '] ' + n + '/' + (r.b - r.a + 1) + ', ' + (n / ((Date.now() - st) / 1000)).toFixed(1) + ' fps, ' + fmt(Date.now() - st));
    }
    return { worker: k, range: r.a + '-' + r.b, captured: n, ms: Date.now() - st };
  }));

  const elapsed = Date.now() - t0;
  await browser.close();
  srv.close();
  console.log('[done] captured=' + shot + ' elapsed=' + fmt(elapsed));
  console.log('[per-worker] ' + JSON.stringify(results));
}

main().catch((e) => { console.error('FATAL: ' + ((e && e.stack) || e)); process.exit(1); });
