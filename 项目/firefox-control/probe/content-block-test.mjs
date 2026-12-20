/**
 * Regression test for the firefox_screenshot image content block.
 *
 * The bug this pins down: the plugin used to wrap a whole image content block
 * inside the `attachment` field, producing
 *
 *   { type: 'image', attachment: { type: 'image', attachment: { attachmentId: … } } }
 *
 * The harness reads `attachment.attachmentId`, so it saw `undefined`, threw
 * `Attachment reference is invalid.`, and — because the bad block is persisted
 * into the session log — every later turn *and* compaction of that session
 * failed with the same error.
 *
 * Two layers of checking:
 *   1. exact block shape, plus the harness's own reference rule;
 *   2. when the harness packages are resolvable, the real
 *      `LocalAttachmentStore.readImage()` validator is run over the block —
 *      and over the old broken shape, which must still be rejected, so the
 *      test can actually detect a regression.
 *
 * Run: node probe/content-block-test.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { imageRefFromValue, screenshotContent } from '../plugin/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const results = [];
const check = (label, ok, detail = '') => {
  results.push({ label, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
};

/** The rule dsh-attachment-local applies in ensureReference(). */
const ID_PATTERN = /^sha256:([a-f0-9]{64})$/;
const idOk = (ref) => ID_PATTERN.exec(String(ref?.attachmentId))?.[1] !== undefined;

const REF = {
  attachmentId: `sha256:${'a'.repeat(64)}`,
  mediaType: 'image/png',
  bytes: 113294,
  width: 930,
  height: 883,
  name: 'firefox-1791699475230.png',
};

// ---------------------------------------------------------------------------
// 1. Shape of the block the model actually receives
// ---------------------------------------------------------------------------
const blocks = screenshotContent({ envelope: '<path>/x.png</path>', image: REF });
check('content: envelope text block first', blocks[0]?.type === 'text' && blocks[0].text.includes('/x.png'));
check('content: exactly two blocks (text + image)', blocks.length === 2 && blocks[1]?.type === 'image');
check('content: image block carries a plain reference', blocks[1]?.attachment?.attachmentId === REF.attachmentId);
check(
  'content: reference is not nested inside another block',
  blocks[1]?.attachment?.attachment === undefined && blocks[1]?.attachment?.type === undefined,
  JSON.stringify(blocks[1]?.attachment ?? null).slice(0, 120),
);
check('content: reference passes the harness rule', idOk(blocks[1]?.attachment));
check(
  'content: survives the session-log JSON round trip',
  idOk(JSON.parse(JSON.stringify(blocks[1].attachment))),
);
check(
  'content: metadata preserved (mediaType/bytes/width/height/name)',
  blocks[1]?.attachment?.mediaType === 'image/png' &&
    blocks[1]?.attachment?.bytes === 113294 &&
    blocks[1]?.attachment?.width === 930 &&
    blocks[1]?.attachment?.height === 883 &&
    blocks[1]?.attachment?.name === 'firefox-1791699475230.png',
);

// The stored tool value must already hold the plain reference: the harness
// validates the value against the output schema and persists it as-is.
check('value: imageRefFromValue returns a plain reference', imageRefFromValue(REF)?.attachmentId === REF.attachmentId);
check(
  'value: a nested block is unwrapped, never re-nested',
  (() => {
    const unwrapped = imageRefFromValue({ type: 'image', attachment: REF });
    return unwrapped?.attachmentId === REF.attachmentId && unwrapped.attachment === undefined;
  })(),
);
check('value: downscaling metadata is carried through', (() => {
  const ref = imageRefFromValue({ ...REF, originalDimensions: { width: 1860, height: 1766 } });
  return ref?.originalDimensions?.width === 1860 && ref?.originalDimensions?.height === 1766;
})());
check(
  'value: no reference means no image block',
  screenshotContent({ envelope: 'no image' }).length === 1,
);
check('value: unusable references are refused', imageRefFromValue({ attachmentId: '' }) === null && imageRefFromValue(null) === null);

// ---------------------------------------------------------------------------
// 2. The harness's real validator, when its packages can be resolved
// ---------------------------------------------------------------------------
function resolveHarnessPackage(spec) {
  try {
    return createRequire(import.meta.url).resolve(spec);
  } catch {
    /* not resolvable from here; look in the npx checkout */
  }
  const npxRoot = path.join(os.homedir(), '.npm', '_npx');
  let entries = [];
  try {
    entries = fs.readdirSync(npxRoot);
  } catch {
    return null;
  }
  for (const entry of entries) {
    const candidate = path.join(npxRoot, entry, 'node_modules', spec);
    if (fs.existsSync(candidate)) {
      return createRequire(path.join(npxRoot, entry, 'noop.js')).resolve(spec);
    }
  }
  return null;
}

const pngPath = path.join(HERE, 'it-example.png');
const storeEntry = resolveHarnessPackage('@deepseek-ai/dsh-attachment-local');
const cordisEntry = resolveHarnessPackage('@deepseek-ai/cordis');

if (storeEntry === null || cordisEntry === null || !fs.existsSync(pngPath)) {
  console.log(
    `SKIP  harness validator — ${storeEntry === null ? 'attachment package' : cordisEntry === null ? 'cordis package' : 'probe/it-example.png'} not available`,
  );
} else {
  const tmpHome = path.join(HERE, '.tmp-attachments');
  fs.rmSync(tmpHome, { recursive: true, force: true });
  const { Context } = await import(cordisEntry);
  const { LocalAttachmentStore } = await import(storeEntry);
  const store = new LocalAttachmentStore(new Context(), { dshHome: tmpHome });
  try {
    const data = fs.readFileSync(pngPath);
    const ref = await store.saveImage({ data, mediaType: 'image/png', name: path.basename(pngPath) });
    const live = screenshotContent({ envelope: 'live', image: ref });
    const stored = live.find((block) => block.type === 'image');

    let readOk = false;
    let readError = '';
    try {
      const read = await store.readImage(stored.attachment);
      readOk = read?.data?.length === data.length || read?.bytes === data.length;
    } catch (error) {
      readError = String(error?.message ?? error);
    }
    check('harness: readImage() accepts the block the plugin emits', readOk, readError || `${data.length} bytes verified`);

    // The old, broken shape must still be rejected — otherwise this test
    // could not have caught the bug in the first place.
    let legacyError = '';
    try {
      await store.readImage({ type: 'image', attachment: stored.attachment });
    } catch (error) {
      legacyError = String(error?.message ?? error);
    }
    check(
      'harness: the old nested shape is still rejected',
      legacyError === 'Attachment reference is invalid.',
      legacyError,
    );
  } catch (error) {
    check('harness: saveImage()/readImage() usable', false, String(error?.message ?? error));
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
fs.writeFileSync(path.join(HERE, 'content-block-results.json'), `${JSON.stringify(results, null, 2)}\n`);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length === 0 ? 0 : 1);
