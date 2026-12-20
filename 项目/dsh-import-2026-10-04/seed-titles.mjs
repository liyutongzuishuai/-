/**
 * Seed durable projection-cache checkpoints for imported sessions.
 *
 * The session list reads titles and list metadata from the projection cache and
 * never folds a cold log, so an imported log without a checkpoint would list as
 * "Untitled". Each seeded row is a genuine checkpoint: its value is the fold at
 * exactly the seq recorded beside it, taken from the migrated log.
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import {
  sessionFormatCatalog,
  historicalSessionFormatCatalog,
  createSessionFormatCatalogWithChildren,
} from '@deepseek-ai/dsh-session-format-catalog';
import { historicalChildCatalogSource } from '@deepseek-ai/dsh-session-format-v3-to-v4';

const [sessionsRoot, cacheRoot] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const APPLY = process.argv.includes('--apply');
if (!sessionsRoot || !cacheRoot) throw new Error('usage: seed-titles.mjs <sessionsRoot> <projcacheRoot> [--apply]');

const TITLE_STATE_VERSION = 1;
const LIST_METADATA_STATE_VERSION = 1;

function scanZstdFrames(buffer) {
  const ZSTD_MAGIC = 0xfd2fb528;
  const frames = [];
  let offset = 0;
  while (offset < buffer.length) {
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) throw new Error(`invalid frame magic at ${offset}`);
    const start = offset;
    offset += 4;
    const descriptor = buffer.readUInt8(offset);
    offset += 1;
    if ((descriptor & 24) !== 0) throw new Error('reserved frame-header bit');
    const contentSizeFlag = descriptor >>> 6;
    const singleSegment = (descriptor & 32) !== 0;
    const checksum = (descriptor & 4) !== 0;
    const dictionaryFlag = descriptor & 3;
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag;
    const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag;
    offset += (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes;
    for (;;) {
      const blockHeader = buffer.readUIntLE(offset, 3);
      offset += 3;
      const lastBlock = (blockHeader & 1) !== 0;
      const blockType = (blockHeader >>> 1) & 3;
      const blockSize = blockHeader >>> 3;
      if (blockType === 3) throw new Error('reserved block type');
      offset += blockType === 1 ? 1 : blockSize;
      if (lastBlock) break;
    }
    if (checksum) offset += 4;
    frames.push({ start, end: offset });
  }
  return frames;
}

function readLog(path) {
  const bytes = readFileSync(path);
  const frames = scanZstdFrames(bytes);
  const headerText = zstdDecompressSync(bytes.subarray(frames[0].start, frames[0].end)).toString('utf8');
  if (headerText.indexOf('\n') !== headerText.length - 1) throw new Error('first frame is not exactly one header line');
  let bodyText = '';
  for (let i = 1; i < frames.length; i++) bodyText += zstdDecompressSync(bytes.subarray(frames[i].start, frames[i].end)).toString('utf8');
  return {
    header: JSON.parse(headerText),
    body: bodyText.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)),
  };
}

// ---- read every stored log ----
const sessions = [];
for (const proj of readdirSync(sessionsRoot, { withFileTypes: true }).filter((d) => d.isDirectory())) {
  for (const sess of readdirSync(join(sessionsRoot, proj.name), { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const dir = join(sessionsRoot, proj.name, sess.name);
    const files = readdirSync(dir).filter((f) => /^session(\.v\d+)?\.jsonl(\.zstd)?$/.test(f));
    if (!files.length) continue;
    sessions.push({ dir, id: sess.name, ...readLog(join(dir, files[0])) });
  }
}

// ---- real child evidence, mirroring the persistence backend ----
const childrenOf = new Map();
for (const s of sessions) {
  if (s.header.origin !== 'subagent' || !s.header.parentSession) continue;
  const list = childrenOf.get(s.header.parentSession) ?? [];
  list.push(s);
  childrenOf.set(s.header.parentSession, list);
}
const factCache = new Map();
function factsFor(id) {
  if (factCache.has(id)) return factCache.get(id);
  const facts = [];
  for (const kid of childrenOf.get(id) ?? []) {
    try {
      const r = historicalSessionFormatCatalog.createRestore(structuredClone(kid.header), { recovery: 'recoverable', validation: 'current' });
      for (const row of structuredClone(kid.body)) r.decodeRow(row);
      facts.push({ ...historicalChildCatalogSource(r.finish()), sourcePath: kid.dir });
    } catch {
      facts.push({ childId: kid.header.id, childCreatedAt: kid.header.createdAt, descriptorCount: 0, descriptor: null, sourcePath: kid.dir });
    }
  }
  factCache.set(id, facts);
  return facts;
}

/** The translated current-format header the session list reports for this log. */
function currentHeader(rawHeader) {
  const result = sessionFormatCatalog.readHeader(rawHeader);
  if (result.status !== 'current' && result.status !== 'migration-required') throw new Error(`header is not readable: ${result.status}`);
  return result.header;
}

const report = [];
for (const s of sessions) {
  const target = join(cacheRoot, 'sessions', `${s.id}.json`);
  const existed = existsSync(target);
  if (existed && !process.argv.includes('--force')) {
    report.push({ id: s.id, status: 'skipped-existing', existed, title: null });
    continue;
  }
  let status = 'seeded';
  let title = null;
  let error = null;
  try {
    const restore = createSessionFormatCatalogWithChildren(factsFor(s.id))
      .createRestore(structuredClone(s.header), { recovery: 'recoverable', validation: 'transformed' });
    for (const row of structuredClone(s.body)) restore.decodeRow(row);
    const artifact = restore.finish();
    const header = currentHeader(s.header);

    // title: the latest session/title event, at its own seq in the current sequence space
    let titleRow;
    for (const event of artifact.events) {
      const value = event.data?.title;
      if (event.type === 'session/title' && typeof value === 'string' && value.length > 0) {
        titleRow = { ver: TITLE_STATE_VERSION, seq: event.seq, val: value };
      }
    }
    // sessionListMetadata: exactly the fold the list projection applies
    let blank = true;
    let lastPromptAt = null;
    for (const event of artifact.events) {
      if (event.type === 'turn/start') blank = false;
      if (event.type === 'user/message' && event.data.source?.kind === 'user') lastPromptAt = event.time;
    }
    const rows = {
      sessionListMetadata: { ver: LIST_METADATA_STATE_VERSION, seq: artifact.events.length ? artifact.events[artifact.events.length - 1].seq : 0, val: { blank, lastPromptAt } },
      ...(titleRow ? { title: titleRow } : {}),
    };
    title = titleRow?.val ?? null;

    const identity = {
      formatVersion: header.version,
      createdAt: header.createdAt,
      ...header.cwd === undefined ? {} : { cwd: header.cwd },
      isSeeded: header.isSeeded,
      ...header.isSeeded ? { inheritedEventCount: artifact.inheritedEventCount } : {},
    };
    const record = { version: 7, record: { identity, rows } };
    if (APPLY) {
      mkdirSync(join(cacheRoot, 'sessions'), { recursive: true });
      writeFileSync(target, JSON.stringify(record, null, 2));
    }
    report.push({ id: s.id, status, existed, title, blank, lastPromptAt, identity, seq: rows.title?.seq ?? null });
  } catch (e) {
    error = e.message;
    status = 'failed';
    report.push({ id: s.id, status, existed, title: null, error });
  }
}

const byStatus = report.reduce((acc, r) => ((acc[r.status] = (acc[r.status] ?? 0) + 1), acc), {});
console.log(JSON.stringify({
  apply: APPLY,
  total: report.length,
  byStatus,
  alreadyCached: report.filter((r) => r.existed).length,
  titled: report.filter((r) => r.title).length,
  failures: report.filter((r) => r.status === 'failed'),
  sample: report.filter((r) => r.title).slice(0, 3),
}, null, 2));
if (APPLY) writeFileSync('/tmp/dsh-import-check/seed-report.json', JSON.stringify(report, null, 2));
