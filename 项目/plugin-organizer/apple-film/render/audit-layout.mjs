#!/usr/bin/env node
/* 结构审计：直接读 DOM 的 getBoundingClientRect，检查越界 / 溢出 / 重叠。
   比看图可靠，且两种画幅同一套断言。
   用法：node render/audit-layout.mjs --vw 1080 --vh 1920 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const VW = Number(opt('vw', 1920));
const VH = Number(opt('vh', 1080));
const TIMES = (opt('times', '5600,9500,13000,18100,20900,24100')).split(',').map(Number);
// 16:9 的 S2（5600/9500）刻意让最后一行溢出面板，表现"装得太多"；非缺陷。
const IGNORE = (k, i, t) => k === 'row-out-of-panel' && i === 12 && (t === 5600 || t === 9500);

const MIME = {
  '.html': 'text/html;charset=utf-8', '.js': 'text/javascript;charset=utf-8',
  '.css': 'text/css;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.json': 'application/json',
};

function server() {
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent((req.url || '/').split('?')[0]);
    const f = path.join(ROOT, u === '/' ? 'index.html' : u);
    fs.readFile(f, (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
}

const PW = '/home/lancetfish/.dsh/profiles/web/node_modules/playwright-core/index.mjs';

async function main() {
  const { chromium } = await import(pathToFileURL(PW).href);
  const srv = await server();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--use-gl=swiftshader', '--force-color-profile=srgb'],
  });
  const page = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 60000 });

  const all = [];
  for (const t of TIMES) {
    await page.evaluate((tt) => new Promise((res) => {
      window.__seek(tt);
      requestAnimationFrame(() => requestAnimationFrame(() => res(1)));
    }), t);

    const rep = await page.evaluate(() => {
      const vw = innerWidth, vh = innerHeight;
      const R = (el) => {
        const b = el.getBoundingClientRect();
        return {
          x: +b.x.toFixed(1), y: +b.y.toFixed(1),
          w: +b.width.toFixed(1), h: +b.height.toFixed(1),
          right: +b.right.toFixed(1), bottom: +b.bottom.toFixed(1),
        };
      };
      const shown = (el) => {
        const s = getComputedStyle(el);
        return parseFloat(s.opacity) > 0.05 && s.visibility !== 'hidden' && s.display !== 'none';
      };
      const issues = [];
      const note = (k, extra) => issues.push({ k, ...extra });

      const inside = (r, box, tol = 2) =>
        r.x >= box.x - tol && r.y >= box.y - tol && r.right <= box.right + tol && r.bottom <= box.bottom + tol;

      const overlap = (a, b) => {
        const w = Math.min(a.right, b.right) - Math.max(a.x, b.x);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
        return w > 4 && h > 4 ? { w: +w.toFixed(1), h: +h.toFixed(1) } : null;
      };

      const vp = { x: 0, y: 0, right: vw, bottom: vh };

      // 1. 面板与行
      const panel = document.querySelector('#panel');
      const panelLayer = document.querySelector('#panelLayer');
      const panelShown = shown(panel) && parseFloat(getComputedStyle(panelLayer).opacity) > 0.05;
      if (panelShown) {
        const pr = R(panel);
        if (!inside(pr, vp)) note('panel-off-viewport', { r: pr });

        const visibleRows = [];
        document.querySelectorAll('.pRow').forEach((row, i) => {
          if (!shown(row)) return;
          const r = R(row);
          visibleRows.push({ i, r });
          if (!inside(r, pr)) note('row-out-of-panel', { i, r, pr });
          const tx = row.querySelector('.tx');
          if (tx && tx.scrollWidth > tx.clientWidth + 1) {
            note('row-text-overflow', { i, sw: tx.scrollWidth, cw: tx.clientWidth });
          }
        });

        // 行之间重叠（可见行）
        for (let a = 0; a < visibleRows.length; a += 1) {
          for (let b = a + 1; b < visibleRows.length; b += 1) {
            const ov = overlap(visibleRows[a].r, visibleRows[b].r);
            if (ov && ov.h > 6) {
              note('row-overlap', { a: visibleRows[a].i, b: visibleRows[b].i, ov });
            }
          }
        }

        const div = document.querySelector('#pDivider');
        if (shown(div)) {
          const dr = R(div);
          if (!inside(dr, pr)) note('divider-out-of-panel', { r: dr, pr });
          const tag = R(document.querySelector('#pTag'));
          // 标签允许压在分割线上，但不能盖住行文字
          visibleRows.forEach(({ i, r }) => {
            const ov = overlap(tag, r);
            if (ov && ov.h > 8) note('tag-covers-row', { i, ov });
          });
        }
      }

      // 2. 大字 / 产品名 / 关键词 / 落款
      const textBlocks = [
        ['#bigTitle', 'bigTitle'], ['#pname', 'pname'], ['#pcode', 'pcode'],
        ['#pmark', 'pmark'], ['#kwRow', 'kwRow'], ['#tail', 'tail'],
      ];
      const rects = {};
      textBlocks.forEach(([sel, name]) => {
        const el = document.querySelector(sel);
        if (!el || !shown(el)) return;
        const r = R(el);
        rects[name] = r;
        if (!inside(r, vp)) note('text-off-viewport', { name, r });
        if (el.scrollWidth > el.clientWidth + 2 && el.children.length === 0) {
          note('text-clipped', { name, sw: el.scrollWidth, cw: el.clientWidth });
        }
      });

      // 关键字之间不能互相压住
      const kws = ['#kw1', '#kw2', '#kw3'].map((s) => document.querySelector(s)).filter(shown);
      for (let a = 0; a < kws.length; a += 1) {
        for (let b = a + 1; b < kws.length; b += 1) {
          const ov = overlap(R(kws[a]), R(kws[b]));
          if (ov) note('kw-overlap', { a, b, ov });
        }
      }

      // 3. 字幕：必须在视口内，且不压面板
      const sub = document.querySelector('#sub0');
      if (sub && shown(sub)) {
        const sr = R(sub);
        rects.sub = sr;
        if (!inside(sr, vp)) note('sub-off-viewport', { r: sr });
        if (panelShown) {
          const ov = overlap(sr, R(panel));
          if (ov) note('sub-covers-panel', { ov });
        }
        if (sub.scrollWidth > sub.clientWidth + 2) {
          note('sub-text-overflow', { sw: sub.scrollWidth, cw: sub.clientWidth });
        }
      }

      return { issues, rects, vw, vh };
    });

    rep.issues = rep.issues.filter((x) => !IGNORE(x.k, x.i, t));
    all.push({ t, ...rep });
  }

  await browser.close();
  srv.close();

  const total = all.reduce((n, r) => n + r.issues.length, 0);
  console.log(JSON.stringify({ vw: VW, vh: VH, totalIssues: total, frames: all }, null, 2));
  if (total > 0) process.exitCode = 2;
}

main().catch((e) => { console.error('FATAL ' + (e.stack || e)); process.exit(1); });
