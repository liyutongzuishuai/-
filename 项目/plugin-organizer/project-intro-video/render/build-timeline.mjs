#!/usr/bin/env node
/**
 * 时间轴构建器：以真实合成音频的时长为唯一依据，产出
 *   - script/storyboard.json  （分镜与时间轴：所有下游阶段的唯一事实源）
 *   - subtitles/narration.srt （字幕）
 *   - html/timings.json       （页面时间轴；渲染器也会用 addInitScript 注入同一份）
 *
 * 字幕切分：先按标点分句并按字数比例估算边界，再吸附到 ffmpeg silencedetect
 * 在真实音频里测到的停顿（容差 600ms）。有测量用测量，没有就保留估算，
 * 因此字幕既不会累积漂移，也不依赖凭空猜测。过短字幕会与相邻合并。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const rd = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const pad = (n, w) => String(n).padStart(w, '0');
const NL = String.fromCharCode(10);

const segDoc = rd('script/segments.json');
const meta = rd('audio/meta.json');
const durById = new Map(meta.segments.map((s) => [s.id, s.duration]));

const FPS = 30;
const W = 1920;
const H = 1080;
const LEAD = { s01: 520, default: 380 };
const TAIL = { s01: 700, s02: 620, s03: 640, s04: 700, s05: 620, s06: 620, s07: 780, s08: 620, s09: 640, s10: 1900 };
const PUNCT = /[，。；：、！？]/;

function splitClauses(text) {
  const out = [];
  let buf = '';
  for (const ch of text) {
    buf += ch;
    if (PUNCT.test(ch)) { out.push(buf.trim()); buf = ''; }
  }
  if (buf.trim()) out.push(buf.trim());
  return out.filter(Boolean);
}

function interiorPauses(wav, dur) {
  // silencedetect 把结果写到 stderr，且 ffmpeg 正常退出（exit 0），
  // 因此必须无条件读取 stderr —— 只在 catch 里读会永远拿不到数据。
  const res = spawnSync('ffmpeg', ['-hide_banner', '-i', wav, '-af', 'silencedetect=noise=-38dB:d=0.12', '-f', 'null', '-'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const err = String(res.stderr || '');
  const starts = [...err.matchAll(/silence_start:\s*(-?[\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...err.matchAll(/silence_end:\s*(-?[\d.]+)/g)].map((m) => Number(m[1]));
  const mids = [];
  const n = Math.min(starts.length, ends.length);
  for (let i = 0; i < n; i += 1) {
    const s = Math.max(0, starts[i]);
    const e = ends[i];
    if (s > 0.25 && e < dur - 0.15) mids.push((s + e) / 2);
  }
  return mids.sort((a, b) => a - b);
}

function wrapCJK(text, maxChars) {
  const max = maxChars || 20;
  if (text.length <= max) return text;
  let best = -1;
  for (let i = 0; i < text.length - 1; i += 1) if (PUNCT.test(text[i]) && i <= max) best = i;
  const cut = best > 4 ? best + 1 : Math.min(max, text.length - 1);
  return text.slice(0, cut).trimEnd() + NL + text.slice(cut).trimStart();
}

const snapLabel = (snapped, total) => (total > 0 && snapped === total ? 'silencedetect' : (snapped > 0 ? 'silencedetect-partial ' + snapped + '/' + total : 'proportional'));

let cursor = 0;
const scenes = [];
const cues = [];
let cueIndex = 1;

for (const seg of segDoc.segments) {
  const audioDur = durById.get(seg.id);
  if (typeof audioDur !== 'number' || audioDur <= 0) throw new Error('missing audio duration: ' + seg.id);
  const lead = LEAD[seg.id] || LEAD.default;
  const tail = TAIL[seg.id] || 620;
  const startMs = cursor;
  const audioStartMs = startMs + lead;
  const audioMs = Math.round(audioDur * 1000);
  const endMs = audioStartMs + audioMs + tail;

  const wav = path.join(ROOT, 'audio/narration', seg.id + '.wav');
  const clauses = splitClauses(seg.text);
  const pauses = fs.existsSync(wav) ? interiorPauses(wav, audioDur) : [];

  const total = clauses.reduce((a, c) => a + c.length, 0);
  let acc = 0;
  const estimates = clauses.slice(0, -1).map((c) => { acc += c.length; return Math.round((acc / total) * audioMs); });
  const used = new Set();
  let snapped = 0;
  const inner = estimates.map((est) => {
    let bestIdx = -1;
    let bestD = Infinity;
    for (let i = 0; i < pauses.length; i += 1) {
      if (used.has(i)) continue;
      const d = Math.abs(pauses[i] * 1000 - est);
      if (d < bestD) { bestD = d; bestIdx = i; }
    }
    if (bestIdx >= 0 && bestD <= 600) { used.add(bestIdx); snapped += 1; return Math.round(pauses[bestIdx] * 1000); }
    return est;
  });
  const bounds = [0].concat(inner, [audioMs]);

  const sceneCues = [];
  clauses.forEach((c, i) => {
    const s = audioStartMs + bounds[i];
    const e = audioStartMs + bounds[i + 1];
    const cue = { index: cueIndex, startMs: s, endMs: Math.max(e, s + 400), raw: c, text: wrapCJK(c) };
    cueIndex += 1;
    cues.push(cue);
    sceneCues.push(cue);
  });

  scenes.push({
    id: seg.id,
    title: seg.title,
    startMs: startMs,
    endMs: endMs,
    durationMs: endMs - startMs,
    leadInMs: lead,
    audioMs: audioMs,
    tailMs: tail,
    narration: seg.text,
    narrationChars: seg.text.length,
    audio: 'audio/narration/' + seg.id + '.wav',
    viz: seg.viz,
    subtitleAlignedBy: snapLabel(snapped, estimates.length),
    subtitles: sceneCues,
  });
  cursor = endMs;
}

// —— 合并一闪而过的短字幕（<0.9s），避免观众来不及读 ——
for (const sc of scenes) {
  const out = [];
  for (let i = 0; i < sc.subtitles.length; i += 1) {
    const cur = sc.subtitles[i];
    const nxt = sc.subtitles[i + 1];
    if (cur.endMs - cur.startMs < 900 && nxt && (cur.raw.length + nxt.raw.length) <= 26) {
      cur.raw = cur.raw + nxt.raw;
      cur.text = wrapCJK(cur.raw);
      cur.endMs = nxt.endMs;
      i += 1;
    }
    out.push(cur);
  }
  sc.subtitles = out;
}
const mergedCues = scenes.flatMap((sc) => sc.subtitles).sort((a, b) => a.startMs - b.startMs);
mergedCues.forEach((c, i) => { c.index = i + 1; });

const totalMs = cursor;
const pub = (c) => ({ index: c.index, startMs: c.startMs, endMs: c.endMs, text: c.text });
for (const sc of scenes) sc.subtitles = sc.subtitles.map(pub);

const srtSt = (ms) => {
  const t = Math.max(0, Math.round(ms));
  const h = Math.floor(t / 3600000);
  const m = Math.floor((t % 3600000) / 60000);
  const s = Math.floor((t % 60000) / 1000);
  const z = t % 1000;
  return pad(h, 2) + ':' + pad(m, 2) + ':' + pad(s, 2) + ',' + pad(z, 3);
};
const srt = mergedCues.map((c) => c.index + NL + srtSt(c.startMs) + ' --> ' + srtSt(c.endMs) + NL + c.text + NL).join(NL);

const storyboard = {
  meta: {
    project: '插件设置收纳 (dsh-plugin-organizer)',
    width: W,
    height: H,
    fps: FPS,
    totalMs: totalMs,
    totalSeconds: Number((totalMs / 1000).toFixed(3)),
    totalFrames: Math.round((totalMs / 1000) * FPS),
    codec: 'h264 (libopenh264, profile high)',
    audioCodec: 'aac',
    voice: { engine: 'piper-tts', version: meta.piper_version, model: meta.model, sampleRate: meta.sample_rate, locale: 'zh-CN', lengthScale: meta.length_scale },
    subtitle: { file: 'subtitles/narration.srt', count: mergedCues.length, align: 'silencedetect-anchored clause split' },
    timelineSource: '真实合成音频时长 (audio/meta.json)，非字数估算',
  },
  scenes: scenes,
  subtitles: mergedCues.map(pub),
};

fs.writeFileSync(path.join(ROOT, 'script/storyboard.json'), JSON.stringify(storyboard, null, 2));
fs.writeFileSync(path.join(ROOT, 'subtitles/narration.srt'), srt);
fs.writeFileSync(path.join(ROOT, 'html/timings.json'), JSON.stringify(scenes.map((s) => ({ id: s.id, start: s.startMs, duration: s.durationMs, end: s.endMs })), null, 2));

console.log('scenes: ' + scenes.length + ' | cues: ' + mergedCues.length);
console.log('total: ' + (totalMs / 1000).toFixed(2) + 's | frames@' + FPS + ': ' + Math.round((totalMs / 1000) * FPS));
for (const s of scenes) {
  console.log(('  ' + s.id).padEnd(6) + (s.startMs / 1000).toFixed(2).padStart(8) + ' -> ' + (s.endMs / 1000).toFixed(2).padStart(8) +
    '  audio=' + (s.audioMs / 1000).toFixed(2) + 's  cues=' + s.subtitles.length + '  align=' + s.subtitleAlignedBy);
}
const durs = mergedCues.map((c) => (c.endMs - c.startMs) / 1000);
const short = mergedCues.filter((c) => (c.endMs - c.startMs) < 900).length;
console.log('cue dur min/med/max: ' + Math.min(...durs).toFixed(2) + ' / ' + durs.slice().sort((a, b) => a - b)[Math.floor(durs.length / 2)].toFixed(2) + ' / ' + Math.max(...durs).toFixed(2));
console.log('cues under 0.9s: ' + short);
