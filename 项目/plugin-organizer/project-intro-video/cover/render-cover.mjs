import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const dir = path.resolve(import.meta.dirname);
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--force-color-profile=srgb'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror', String(e)));
await page.goto('file://' + path.join(dir, 'cover.html'));
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500);
const outDir = path.resolve(dir, '..', 'output');
const out = path.join(outDir, 'cover-1920x1080.png');
fs.writeFileSync(out, await page.screenshot({ type: 'png' }));
console.log('saved', out, fs.statSync(out).size, 'bytes');
const fontOk = await page.evaluate(() => document.fonts.check('700 40px "Noto Sans CJK SC"'));
console.log('cjk font:', fontOk);
console.log('scroll', await page.evaluate(() => document.documentElement.scrollWidth + 'x' + document.documentElement.scrollHeight));
await browser.close();
