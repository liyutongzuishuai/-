/**
 * Independent acceptance check: read only the written DSH sessions root, scan the
 * Zstandard frames the way the persistence backend does, and migrate every log
 * through the full released chain with the real child evidence.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import {
  historicalSessionFormatCatalog,
  createSessionFormatCatalogWithChildren,
} from '@deepseek-ai/dsh-session-format-catalog';
import { historicalChildCatalogSource } from '@deepseek-ai/dsh-session-format-v3-to-v4';

const root = process.argv[2];

function scanZstdFrames(buffer) {
  const ZSTD_MAGIC = 0xfd2fb528;
  const frames = [];
  let offset = 0;
  while (offset < buffer.length) {
    if (buffer.length - offset < 4) throw new Error('torn frame magic');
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

/** Read one log the way the backend does: independent header frame, then record-aligned body frames. */
function readLog(path) {
  const bytes = readFileSync(path);
  const frames = scanZstdFrames(bytes);
  if (!frames.length) throw new Error('empty log');
  const headerText = zstdDecompressSync(bytes.subarray(frames[0].start, frames[0].end)).toString('utf8');
  if (headerText.indexOf('\n') !== headerText.length - 1) throw new Error('first frame is not exactly one header line');
  let bodyText = '';
  for (let i = 1; i < frames.length; i++) {
    const part = zstdDecompressSync(bytes.subarray(frames[i].start, frames[i].end)).toString('utf8');
    if (part.length && !part.endsWith('\n')) throw new Error(`frame ${i} ends mid-record`);
    bodyText += part;
  }
  return {
    header: JSON.parse(headerText),
    body: bodyText.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)),
    frames: frames.length,
  };
}

const sessions = [];
const shapeErrors = [];
for (const proj of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory())) {
  for (const sess of readdirSync(join(root, proj.name), { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const dir = join(root, proj.name, sess.name);
    const files = readdirSync(dir).filter((f) => /^session(\.v\d+)?\.jsonl(\.zstd)?$/.test(f));
    if (!files.length) continue;
    try {
      const log = readLog(join(dir, files[0]));
      if (basename(dir) !== log.header.id) shapeErrors.push([dir, 'directory name does not match the stored id']);
      if (log.header.version !== 0 && log.header.version !== 4) shapeErrors.push([dir, `unexpected stored version ${log.header.version}`]);
      sessions.push({ dir, proj: proj.name, file: files[0], ...log });
    } catch (e) {
      shapeErrors.push([dir, e.message]);
    }
  }
}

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

let ok = 0;
let events = 0;
const failures = [];
const parents = [];
for (const s of sessions) {
  const facts = factsFor(s.header.id);
  if (facts.length) parents.push(`${s.header.id} (${facts.length} children)`);
  try {
    const restore = createSessionFormatCatalogWithChildren(facts)
      .createRestore(structuredClone(s.header), { recovery: 'recoverable', validation: 'transformed' });
    for (const row of structuredClone(s.body)) restore.decodeRow(row);
    const artifact = restore.finish();
    if (artifact.header.id !== s.header.id) throw new Error('restored id does not match the stored id');
    events += artifact.events.length;
    ok++;
  } catch (e) {
    failures.push([s.header.id, s.proj, e.message]);
  }
}

console.log(JSON.stringify({
  root,
  logsFound: sessions.length,
  shapeErrors,
  migrated: ok,
  failed: failures.length,
  totalEvents: events,
  parentsWithChildren: parents,
  failures,
}, null, 2));
