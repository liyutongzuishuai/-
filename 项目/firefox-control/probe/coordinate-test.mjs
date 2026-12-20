/**
 * Regression test for screenshot → click coordinate mapping.
 *
 * The bug this pins down: `firefox_screenshot` used to tell the model that
 * "viewport pixels map 1:1 onto firefox_click x/y coordinates". On a scaled
 * desktop that is false — Firefox captures in device pixels, so a 930x883 PNG
 * can show a 744x707 CSS-pixel viewport. A vision model reading a coordinate
 * off the image and clicking it landed 25% away, and `firefox_click` rejected
 * the point as out of bounds instead of clicking it.
 *
 * Run: node probe/coordinate-test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { screenshotEnvelope, toViewportPoint } from '../plugin/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const results = [];
const check = (label, ok, detail = '') => {
  results.push({ label, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
};

/** The live geometry this was found with: 930x883 image, 744x707.2 viewport. */
const SHOT = {
  imageWidth: 930,
  imageHeight: 883,
  viewportWidth: 744,
  viewportHeight: 707.2,
  scaleX: 930 / 744,
  scaleY: 883 / 707.2,
};

const near = (a, b, tol = 0.51) => Math.abs(a - b) <= tol;

// --- the exact coordinate that failed live --------------------------------
const chevron = toViewportPoint(881, 124, SHOT, 'auto');
check(
  'live case: image (881,124) converts into the viewport',
  chevron !== null && chevron.x >= 0 && chevron.y >= 0 && chevron.x <= 744 && chevron.y <= 707.2,
  `→ (${chevron.x.toFixed(1)}, ${chevron.y.toFixed(1)}) CSS px`,
);
check(
  'live case: conversion divides by the device-pixel scale',
  near(chevron.x, 881 / (930 / 744)) && near(chevron.y, 124 / (883 / 707.2)),
  `scale ${chevron.scaleX.toFixed(3)}x / ${chevron.scaleY.toFixed(3)}y`,
);
check('live case: the raw image point would have been out of bounds', 881 > 744 && 124 < 707.2);

// --- 1:1 displays stay untouched ------------------------------------------
const flat = toViewportPoint(100, 200, { imageWidth: 744, imageHeight: 707, viewportWidth: 744, viewportHeight: 707, scaleX: 1, scaleY: 1 }, 'auto');
check('1:1 display: point passes through unchanged', flat.x === 100 && flat.y === 200 && flat.scaleX === 1);

// --- explicit spaces -------------------------------------------------------
const asViewport = toViewportPoint(881, 124, SHOT, 'viewport');
check('space=viewport: never scaled even with a screenshot', asViewport.x === 881 && asViewport.y === 124);
const asImage = toViewportPoint(881, 124, SHOT, 'image');
check('space=image: scaled on request', near(asImage.x, 704.8));
const noShot = toViewportPoint(10, 20, null, 'auto');
check('no screenshot yet: treated as viewport pixels', noShot.x === 10 && noShot.y === 20 && noShot.space === 'viewport' && noShot.noShot === true);
check('auto prefers image pixels once a screenshot exists', chevron.space === 'image');

// --- a downscaled attachment ----------------------------------------------
const half = { imageWidth: 465, imageHeight: 441, viewportWidth: 744, viewportHeight: 707.2, scaleX: 465 / 744, scaleY: 441 / 707.2 };
const halfPoint = toViewportPoint(440, 62, half, 'auto');
check(
  'downscaled attachment: coordinates stay in the sent image’s pixels',
  near(halfPoint.x, 440 / (465 / 744), 1) && near(halfPoint.y, 62 / (441 / 707.2), 1),
  `→ (${halfPoint.x.toFixed(1)}, ${halfPoint.y.toFixed(1)})`,
);

// --- refusals --------------------------------------------------------------
check('non-finite input is refused', toViewportPoint(NaN, 10, SHOT) === null && toViewportPoint(10, Infinity, SHOT) === null);
check(
  'a zero/absent scale cannot divide by zero',
  (() => {
    const p = toViewportPoint(10, 10, { scaleX: 0, scaleY: 0 });
    return p.x === 10 && p.y === 10;
  })(),
);

// --- the envelope must not lie about the mapping ---------------------------
const scaledValue = {
  path: '/tmp/x.png',
  width: 930,
  height: 883,
  bytes: 151627,
  viewport: { width: 744, height: 707.2, imageWidth: 930, imageHeight: 883, scaleX: 930 / 744, scaleY: 883 / 707.2 },
};
const scaledText = screenshotEnvelope(scaledValue, { isViewportShot: true });
check(
  'envelope: a scaled capture never claims a 1:1 mapping',
  !/1:1/.test(scaledText) && /scale 1\.250x/.test(scaledText),
  scaledText.split('\n').pop().slice(0, 90),
);
check('envelope: a scaled capture states the image and viewport sizes', /930x883 px while the viewport is 744x707/.test(scaledText));

const flatValue = {
  path: '/tmp/x.png',
  width: 744,
  height: 707,
  bytes: 1000,
  viewport: { width: 744, height: 707, imageWidth: 744, imageHeight: 707, scaleX: 1, scaleY: 1 },
};
const flatText = screenshotEnvelope(flatValue, { isViewportShot: true });
check('envelope: a genuine 1:1 capture says so', /1:1 with the 744x707 CSS px viewport/.test(flatText));

const fullPageText = screenshotEnvelope({ ...scaledValue, height: 4200 }, { isViewportShot: false });
check(
  'envelope: a full-page capture is declared non-clickable',
  /not the viewport/.test(fullPageText) && !/1:1/.test(fullPageText),
);

const failed = results.filter((r) => !r.ok);
fs.writeFileSync(path.join(HERE, 'coordinate-results.json'), `${JSON.stringify(results, null, 2)}\n`);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length === 0 ? 0 : 1);
