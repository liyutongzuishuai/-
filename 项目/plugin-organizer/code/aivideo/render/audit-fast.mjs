#!/usr/bin/env node
/* 快节奏版版面审计：每个镜头抽中帧，检查越界 / 溢出 / 文字重叠。
   用法：node render/audit-fast.mjs --vw 1920 --vh 1080 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const VW = Number(opt('vw', 1920)), VH = Number(opt('vh', 1080));
const CUTS = [[0, 1600], [1600, 3200], [3200, 4800], [4800, 6400],
              [6400, 8000], [8000, 9600], [9600, 10800], [10800, 12000]];
const TIMES = CUTS.map(([a, b]) => Math.round((a + b) / 2));

const MIME = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript;charset=utf-8',
  '.css': 'text/css;charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2' };

function server() {
  const s = http.createServer((req, res) => {
    const u = decodeURIComponent((req.url || '/').split('?')[0]);
    const f = path.join(ROOT, u === '/' ? 'index.html' : u);
    fs.readFile(f, (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  return new Promise((r) => s.listen(0, '127.0.0.1', () => r(s)));
}

async function main() {
  const { chromium } = await import(pathToFileURL('/home/lancetfish/.dsh/profiles/web/node_modules/playwright-core/index.mjs').href);
  const srv = await server();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--use-gl=swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
  await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 60000 });

  const frames = [];
  for (const t of TIMES) {
    await page.evaluate((tt) => new Promise((res) => {
      window.__seek(tt);
      requestAnimationFrame(() => requestAnimationFrame(() => res(1)));
    }), t);
    const rep = await page.evaluate(() => {
      const vw = innerWidth, vh = innerHeight;
      const R = (e) => { const b = e.getBoundingClientRect(); return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), right: +b.right.toFixed(1), bottom: +b.bottom.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
      const shown = (e) => { const s = getComputedStyle(e); return parseFloat(s.opacity) > 0.05 && s.display !== 'none'; };
      const inside = (r, tol = 3) => r.x >= -tol && r.y >= -tol && r.right <= vw + tol && r.bottom <= vh + tol;
      const issues = [];
      const active = Array.from(document.querySelectorAll('.cut')).find((c) => c.classList.contains('on'));
      const activeId = active ? active.id : 'none';

      // 所有可见文本块必须在视口内
      active.querySelectorAll('*').forEach((e) => {
        if (!shown(e)) return;
        if (e.children.length > 0) return;          // 只看叶子
        const txt = (e.textContent || '').trim();
        if (!txt) return;
        const r = R(e);
        if (r.w < 1 || r.h < 1) return;
        if (!inside(r)) issues.push({ k: 'off-viewport', sel: e.className || e.tagName, txt: txt.slice(0, 20), r });
        if (e.scrollWidth > e.clientWidth + 2) issues.push({ k: 'text-clipped', sel: e.className, txt: txt.slice(0, 20) });
      });

      // 行不能溢出面板
      const panel = active.querySelector('.glass');
      if (panel && shown(panel)) {
        const pr = R(panel);
        active.querySelectorAll('.fRow').forEach((row, i) => {
          if (!shown(row)) return;
          const r = R(row);
          if (r.x < pr.x - 3 || r.right > pr.right + 3 || r.bottom > pr.bottom + 3) {
            issues.push({ k: 'row-out-of-panel', i, r, pr });
          }
        });
      }

      // 竖屏大字必须水平居中（JS 每帧会覆盖 transform，容易退化）
      // 只检查当前激活镜头内的元素：隐藏 .cut 里的 rect 全为 0，会误报
      if (vw < vh) {
        ['#hugeMess', '#countNum'].forEach((sel) => {
          const e = document.querySelector(sel);
          if (!e || !shown(e) || !active.contains(e)) return;
          const r = R(e);
          const center = (r.x + r.right) / 2;
          if (Math.abs(center - vw / 2) > 12) {
            issues.push({ k: 'big-text-not-centered', sel, center: +center.toFixed(1), vw });
          }
          // 大字不能与底部字幕带重叠（竖屏字幕 bottom:220px）
          const subR = R(document.querySelector('#sub'));
          if (shown(document.querySelector('#sub')) && r.bottom > subR.y - 20) {
            issues.push({ k: 'big-text-overlaps-sub', sel, r, subY: subR.y });
          }
        });
      }

      // 字幕不与面板重叠
      const sub = document.querySelector('#sub');
      if (sub && shown(sub) && panel && shown(panel)) {
        const a = R(sub), b = R(panel);
        const ow = Math.min(a.right, b.right) - Math.max(a.x, b.x);
        const oh = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
        if (ow > 4 && oh > 4) issues.push({ k: 'sub-covers-panel', ov: { w: +ow.toFixed(1), h: +oh.toFixed(1) } });
      }
      return { activeId, issues };
    });
    frames.push({ t, ...rep });
  }

  await browser.close(); srv.close();
  const total = frames.reduce((n, f) => n + f.issues.length, 0);
  console.log(JSON.stringify({ vw: VW, vh: VH, totalIssues: total, frames }, null, 2));
  if (total > 0) process.exitCode = 2;
}

main().catch((e) => { console.error('FATAL', e.stack || e); process.exit(1); });
