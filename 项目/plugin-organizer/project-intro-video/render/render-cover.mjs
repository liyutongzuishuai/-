import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const here = path.resolve(import.meta.dirname);
const rel = process.argv[2] || '../cover/cover.html';
const name = process.argv[3] || 'cover';
const w = Number(process.argv[4] || 1920);
const h = Number(process.argv[5] || 1080);

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--force-color-profile=srgb'],
});
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror', String(e)));
await page.goto('file://' + path.resolve(here, rel));
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(450);
const out = path.join(here, '..', 'output', name + '.png');
fs.writeFileSync(out, await page.screenshot({ type: 'png' }));
const scroll = await page.evaluate(() => document.documentElement.scrollWidth + 'x' + document.documentElement.scrollHeight);
console.log(name + ' -> ' + w + 'x' + h + '  bytes=' + fs.statSync(out).size + '  scroll=' + scroll);
await browser.close();
