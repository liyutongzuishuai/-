/**
 * Import a pre-v1 DSH session archive into a live DSH sessions root.
 *
 * The archive is read-only. Each session is copied as a released-v0 log with the
 * minimum schema repairs the installed migration chain requires; every written
 * file is re-read and structurally verified before it is reported as imported.
 */
import { readdirSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import {
  historicalSessionFormatCatalog,
  createSessionFormatCatalogWithChildren,
} from '@deepseek-ai/dsh-session-format-catalog';
import { historicalChildCatalogSource } from '@deepseek-ai/dsh-session-format-v3-to-v4';

const positional = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [backupRoot, dshRoot] = positional;
const APPLY = process.argv.includes('--apply');
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) ?? '').slice(7);
if (!backupRoot || !dshRoot) throw new Error('usage: import.mjs <archiveRoot> <dshSessionsRoot> [--apply]');

/** Message-source kinds the installed v2->v3 migration accepts. */
const KNOWN_SOURCE_KINDS = new Set([
  'user', 'plugin', 'model', 'tool', 'agent-instructions', 'session-reference',
  'team-message', 'goal', 'skill-invocation', 'skill-catalog', 'coordinator',
  'subagent-report', 'subagent-settled', 'webhook', 'agent-message',
]);
/** Historical source kinds this build dropped, mapped to the closest surviving kind. */
const SOURCE_KIND_REMAP = {
  'agent-teams-command': () => ({ kind: 'user' }),
  'instruction-hint': (s) => ({ kind: 'plugin', plugin: typeof s.plugin === 'string' ? s.plugin : 'unknown-plugin' }),
};

const repairs = { descriptor: 0, contextWindow: 0, sourceKind: 0, truncated: 0 };

function readRows(path) {
  const text = execFileSync('zstd', ['-dc', path], { maxBuffer: 1024 * 1024 * 512 }).toString('utf8');
  return text.split('\n').filter((l) => l.trim().length > 0).map((l) => JSON.parse(l));
}

function fixSource(source) {
  if (!source || typeof source !== 'object') return source;
  const kind = source.kind;
  if (typeof kind !== 'string' || KNOWN_SOURCE_KINDS.has(kind)) return source;
  repairs.sourceKind++;
  const remap = SOURCE_KIND_REMAP[kind];
  return remap ? remap(source) : { kind: 'plugin', plugin: kind };
}

/** Apply the minimal, content-preserving repairs one released-v0 row needs. */
function repairRow(row) {
  if (row.type === 'subagent/descriptor' && row.data && row.data.version === 2) {
    repairs.descriptor++;
    return { ...row, data: { ...row.data, version: 3 } };
  }
  if (row.type === 'request/context' && row.data) {
    const cw = row.data.contextWindow;
    if (cw !== undefined && !(Number.isSafeInteger(cw) && cw > 0)) {
      repairs.contextWindow++;
      return { ...row, data: { ...row.data, contextWindow: Number.MAX_SAFE_INTEGER } };
    }
    return row;
  }
  const d = row.data;
  if (!d) return row;
  if (row.type === 'user/message' && d.source) {
    const next = fixSource(d.source);
    return next === d.source ? row : { ...row, data: { ...d, source: next } };
  }
  if ((row.type === 'assistant/message' || row.type === 'tool/result') && d.message && d.message.source) {
    const next = fixSource(d.message.source);
    return next === d.message.source ? row : { ...row, data: { ...d, message: { ...d.message, source: next } } };
  }
  if (row.type === 'agent/inbox/spliced' && Array.isArray(d.inserted)) {
    let changed = false;
    const inserted = d.inserted.map((m) => {
      if (!m || !m.source) return m;
      const next = fixSource(m.source);
      if (next === m.source) return m;
      changed = true;
      return { ...m, source: next };
    });
    return changed ? { ...row, data: { ...d, inserted } } : row;
  }
  if (row.type === 'session/title-llm-request' && Array.isArray(d.messages)) {
    let changed = false;
    const messages = d.messages.map((m) => {
      if (!m || !m.source) return m;
      const next = fixSource(m.source);
      if (next === m.source) return m;
      changed = true;
      return { ...m, source: next };
    });
    return changed ? { ...row, data: { ...d, messages } } : row;
  }
  return row;
}

/**
 * Restore one session exactly as the persistence backend does for an opened log.
 * The decoder consumes (mutates) the rows it is handed, so each attempt gets its
 * own copy: a retry over the same objects would otherwise misreport a seq gap.
 */
function tryRestore(header, body, facts) {
  const restore = createSessionFormatCatalogWithChildren(facts)
    .createRestore(structuredClone(header), { recovery: 'recoverable', validation: 'transformed' });
  for (const row of structuredClone(body)) restore.decodeRow(row);
  return restore.finish();
}

/** Extract one child's catalog evidence exactly as the persistence backend does. */
function childFact(child) {
  const restore = historicalSessionFormatCatalog.createRestore(structuredClone(child.header), { recovery: 'recoverable', validation: 'current' });
  for (const row of structuredClone(child.repairedBody)) restore.decodeRow(row);
  return { ...historicalChildCatalogSource(restore.finish()), sourcePath: child.dir };
}

// ---- discover ----
const sessions = [];
for (const proj of readdirSync(backupRoot, { withFileTypes: true }).filter((d) => d.isDirectory())) {
  const projDir = join(backupRoot, proj.name);
  for (const sess of readdirSync(projDir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const dir = join(projDir, sess.name);
    const files = readdirSync(dir).filter((f) => /^session(\.v\d+)?\.jsonl(\.zstd)?$/.test(f));
    if (!files.length) continue;
    const recs = readRows(join(dir, files[0]));
    sessions.push({ proj: proj.name, dir, id: recs[0].id, header: recs[0], body: recs.slice(1), repairedBody: null });
  }
}
for (const s of sessions) s.repairedBody = s.body.map(repairRow);

// ---- child evidence, derived before any restore so a failure cannot influence one ----
const childrenOf = new Map();
for (const s of sessions) {
  if (s.header.origin !== 'subagent' || !s.header.parentSession) continue;
  const list = childrenOf.get(s.header.parentSession) ?? [];
  list.push(s);
  childrenOf.set(s.header.parentSession, list);
}
const factCache = new Map();
function factsFor(parentId) {
  if (factCache.has(parentId)) return factCache.get(parentId);
  const facts = [];
  for (const kid of childrenOf.get(parentId) ?? []) {
    try {
      facts.push(childFact(kid));
    } catch (e) {
      facts.push({ childId: kid.header.id, childCreatedAt: kid.header.createdAt, descriptorCount: 0, descriptor: null, sourcePath: kid.dir });
      if (process.env.DSH_IMPORT_VERBOSE) console.error(`  child evidence unavailable for ${kid.header.id}: ${e.message}`);
    }
  }
  factCache.set(parentId, facts);
  return facts;
}
const allFacts = new Map(sessions.map((s) => [s.id, factsFor(s.header.id)]));

/** Structural Zstandard frame scan, mirroring the persistence backend's reader. */
function scanZstdFrames(buffer) {
  const ZSTD_MAGIC = 0xfd2fb528;
  const frames = [];
  let offset = 0;
  while (offset < buffer.length) {
    if (buffer.length - offset < 4) break;
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) throw new Error(`invalid frame magic at byte ${offset}`);
    const start = offset;
    offset += 4;
    const descriptor = buffer.readUInt8(offset);
    offset += 1;
    if ((descriptor & 24) !== 0) throw new Error('reserved frame-header bit set');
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

function writeLog(dir, header, body) {
  const headerLine = Buffer.from(JSON.stringify(header) + '\n', 'utf8');
  const bodyText = body.map((r) => JSON.stringify(r)).join('\n') + (body.length ? '\n' : '');
  const frames = [zstdCompressSync(headerLine)];
  if (body.length) frames.push(zstdCompressSync(Buffer.from(bodyText, 'utf8')));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'session.jsonl.zstd'), Buffer.concat(frames));
  return { headerLine, bodyText };
}

/** Re-read a written log the way the persistence backend does and confirm its structure. */
function verifyWritten(path, headerLine, bodyText) {
  const bytes = readFileSync(path);
  const frames = scanZstdFrames(bytes);
  if (frames.length === 0) throw new Error('written log has no frames');
  const first = zstdDecompressSync(bytes.subarray(frames[0].start, frames[0].end)).toString('utf8');
  if (first !== headerLine.toString('utf8')) throw new Error('first frame is not exactly the header line');
  let body = '';
  for (let i = 1; i < frames.length; i++) {
    const part = zstdDecompressSync(bytes.subarray(frames[i].start, frames[i].end)).toString('utf8');
    if (part.length && !part.endsWith('\n')) throw new Error(`frame ${i} ends mid-record`);
    body += part;
  }
  if (body !== bodyText) throw new Error('body frames do not reproduce the repaired body');
  return frames.length;
}

const report = [];
for (const s of sessions) {
  if (ONLY && s.id !== ONLY) continue;
  const facts = allFacts.get(s.id) ?? [];
  let status = 'imported';
  let error = null;
  let events = 0;
  let body = s.repairedBody;
  try {
    events = tryRestore(s.header, body, facts).events.length;
  } catch (e) {
    error = e.message;
    // A damaged tail is dropped instead of the whole log: keep the longest turn-aligned restorable prefix.
    let best = -1;
    const cuts = [];
    for (let i = 0; i < body.length; i++) if (body[i].type === 'turn/end') cuts.push(i + 1);
    for (const cut of cuts) {
      try {
        tryRestore(s.header, body.slice(0, cut), facts);
        best = cut;
      } catch { /* keep the last good cut */ }
    }
    if (best > 0) {
      body = body.slice(0, best);
      events = tryRestore(s.header, body, facts).events.length;
      repairs.truncated++;
      status = 'truncated';
    } else {
      status = 'skipped';
    }
  }

  let written = null;
  if (APPLY && status !== 'skipped') {
    const outDir = join(dshRoot, s.proj, basename(s.dir));
    const { headerLine, bodyText } = writeLog(outDir, s.header, body);
    const frames = verifyWritten(join(outDir, 'session.jsonl.zstd'), headerLine, bodyText);
    written = { path: join(outDir, 'session.jsonl.zstd'), frames };
  }
  report.push({ id: s.id, proj: s.proj, cwd: s.header.cwd, createdAt: s.header.createdAt, origin: s.header.origin ?? 'root', rows: body.length, events, status, error, written });
}

const byStatus = report.reduce((acc, r) => ((acc[r.status] = (acc[r.status] ?? 0) + 1), acc), {});
console.log(JSON.stringify({
  apply: APPLY,
  total: report.length,
  byStatus,
  repairs,
  totalEvents: report.reduce((n, r) => n + r.events, 0),
  problems: report.filter((r) => r.status !== 'imported'),
}, null, 2));
if (APPLY) writeFileSync('/tmp/dsh-import-check/import-report.json', JSON.stringify(report, null, 2));
