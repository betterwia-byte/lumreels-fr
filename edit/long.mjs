// Cắt clip dài thành nhiều reels (docs/design/cat-clip-dai.md). Hồ sơ longs/<id>/ đứng TRƯỚC pipeline Edit:
//   S0 tải YouTube (tuỳ chọn, yt-dlp) → S1 nạp (ffprobe + chữ ký) → S2 bản xem trước 540p + tiếng 16 kHz thô
//   → S3 chép lời theo khối (dưới khoá toàn máy, chạy tiếp được) ∥ S4 quét hình (CPU) → transcript.json + visual.json
//   → S5 chọn ứng viên (LLM map từng khúc → khử trùng → LLM rank) → candidates.json → người duyệt
//   → S6 dựng: mỗi ứng viên = cắt file nguồn ngắn (đệm 1 s) + 1 edit thường (createEdit + runEditJob, khoá sẵn có).
// Mỗi bước ghi stages.<tên>.done vào long.json; chạy lại bỏ qua bước đã xong. Reel là edit thường: Studio dùng nguyên.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { ROOT, runLumedit } from './env.mjs';
import { run } from '../engine/lib.mjs';
import { probeSource, toneMapFilters } from './ingest.mjs';
import { pickEncoder, videoArgs } from './encoder.mjs';
import { withLock, createEdit, runEditJob, readEditJob, pidAlive, ID_RE as EDIT_ID_RE, newEditId, editDir, editReady, editLockHolder } from './jobs.mjs';
import { loadStyle, listStyles, parseNames, parseProposal } from './planner.mjs';
import {
  mergeParts, toSentences, chunkSentences, buildMapPrompt, checkMap, dedupe, buildRankPrompt, checkRank, snapEdges, wordAtStart, wordAtEnd, finalScore, hms,
  pickTop,
} from './long-select.mjs';
import { visualWindow, contentAspect, decideTreat, effectiveTreat, TREAT_VALUES, refineEdges, frameLevels } from './long-treat.mjs';
import { callText, textEngine } from './llm-text.mjs';
import { downloadYouTube, parseYouTubeUrl } from './ytdlp.mjs';
import { normRatio } from '../engine/ratio.mjs';

export const LONGS = path.join(ROOT, 'longs');
export const LONG_ID_RE = /^L\d{12}-[0-9a-f]{4}$/;
export const CID_RE = /^c\d{2,3}$/;
export const VIDEO_EXT = new Set(['.mp4', '.mov', '.m4v', '.mkv', '.webm', '.avi', '.3gp', '.ts', '.mts']);
export const MAX_LONG_SECONDS = 4 * 3600;
export const STAGES = ['download', 'preview', 'transcribe', 'visual', 'select'];
const PAD = 1; // giây đệm hai đầu file nguồn ngắn của mỗi reel

const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
export const longDir = (id) => path.join(LONGS, id);
const longFile = (id) => path.join(longDir(id), 'long.json');
const candFile = (id) => path.join(longDir(id), 'candidates.json');
const httpErr = (code, msg) => Object.assign(new Error(msg), { code });
function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, file);
}

export function newLongId() {
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `L${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${crypto.randomBytes(2).toString('hex')}`;
}

function writeLong(id, patch) {
  const cur = readJson(longFile(id), {});
  const next = { ...cur, ...patch, id, updatedAt: new Date().toISOString() };
  writeAtomic(longFile(id), next);
  return next;
}
const stage = (id, name, patch) => { const cur = readJson(longFile(id), {}); return writeLong(id, { stages: { ...(cur.stages || {}), [name]: { ...(cur.stages?.[name] || {}), ...patch } } }); };
function logLine(id, s) {
  try { fs.appendFileSync(path.join(longDir(id), 'log.txt'), `[${new Date().toISOString().slice(11, 19)}] ${s}\n`); } catch { /* bỏ qua */ }
}
const RUNNING = ['queued', 'downloading', 'scanning', 'selecting', 'building'];

/** Hồ sơ đang "chạy" mà tiến trình giữ nó đã chết (server tắt giữa chừng) → interrupted (bấm Chạy tiếp). */
function reap(L) {
  if (!L || !RUNNING.includes(L.status) || pidAlive(L.pid)) return L;
  return writeLong(L.id, { status: 'interrupted', note: `bị ngắt giữa chừng lúc "${L.stage || L.status}" — bấm Chạy tiếp` });
}
export function readLong(id) { return LONG_ID_RE.test(String(id)) ? reap(readJson(longFile(id))) : null; }

// ---- candidates.json: mọi lần sửa đọc bản MỚI NHẤT rồi ghi ngay (đồng bộ, không await ở giữa) ----
/** fn(doc) sửa tại chỗ; trả giá trị fn. Không có file → fn(null) (fn tự quyết). */
function updCand(id, fn) {
  const doc = readJson(candFile(id));
  const r = fn(doc);
  if (doc) writeAtomic(candFile(id), doc);
  return r;
}
/** Thao tác có await (ảnh nhỏ…) trên cùng hồ sơ chạy lần lượt (khoá theo hồ sơ trong tiến trình). */
const candLocks = new Map();
function lockCand(id, fn) {
  const prev = candLocks.get(id) || Promise.resolve();
  const p = prev.catch(() => {}).then(fn);
  const tail = p.catch(() => {});
  candLocks.set(id, tail);
  tail.then(() => { if (candLocks.get(id) === tail) candLocks.delete(id); });
  return p;
}
/** Ảnh nhỏ cho 1 bản sao ứng viên, rồi ghi thumbAt vào bản mới nhất. */
async function thumbOne(id, c) {
  const cc = { ...c };
  await thumbs(id, [cc]);
  updCand(id, (doc) => { const x = doc?.items?.find((y) => y.id === c.id); if (x && cc.thumbAt !== undefined) x.thumbAt = cc.thumbAt; });
}

// ---- việc đang chạy trong tiến trình này (để huỷ) ----
const active = new Map(); // id → {ac: AbortController, kind}

function freeBytes(dir) { try { const s = fs.statfsSync(dir); return Number(s.bavail) * Number(s.bsize); } catch { return Infinity; } }

// ---- kiểm đầu vào ----
/**
 * Đường dẫn video trên máy: file cục bộ có thật, đuôi video. Từ chối URL (http:, file:, …) và đường mạng \\máy\chia-sẻ:
 * ffprobe tự mở URL/đường mạng (gọi ra ngoài) nếu để lọt.
 */
export function localVideoPath(p) {
  const raw = String(p ?? '').trim();
  if (!raw) throw httpErr(400, 'cần đường dẫn file video');
  if (/^[a-z][a-z0-9+.-]+:/i.test(raw) && !/^[a-z]:[\\/]/i.test(raw)) throw httpErr(400, 'chỉ nhận đường dẫn file trên máy, không nhận URL');
  if (/^[\\/]{2}/.test(raw)) throw httpErr(400, 'chỉ nhận file trên máy này, không nhận đường dẫn mạng');
  const file = path.resolve(raw);
  if (!VIDEO_EXT.has(path.extname(file).toLowerCase())) throw httpErr(415, `định dạng ${path.extname(file) || '?'} chưa hỗ trợ`);
  let st; try { st = fs.statSync(file); } catch { st = null; }
  if (!st?.isFile()) throw httpErr(404, `không thấy file ${raw}`);
  return file;
}
const num = (v, d) => (v === undefined || v === null || v === '' ? d : Number(v));
export function parseLongParams(input = {}) {
  const lang = String(input.lang || 'auto');
  if (!['auto', 'vi', 'en'].includes(lang)) throw httpErr(400, 'lang phải là auto, vi hoặc en');
  const minSec = num(input.minSec, 20); const maxSec = num(input.maxSec, 60); const count = num(input.count, 12);
  if (!Number.isInteger(minSec) || minSec < 10 || minSec > 120) throw httpErr(400, 'minSec phải là số nguyên 10–120');
  if (!Number.isInteger(maxSec) || maxSec < 15 || maxSec > 180 || maxSec <= minSec) throw httpErr(400, 'maxSec phải là số nguyên 15–180 và lớn hơn minSec');
  if (!Number.isInteger(count) || count < 1 || count > 40) throw httpErr(400, 'count phải là số nguyên 1–40');
  const style = String(input.style || 'podcast-trich-doan');
  if (!listStyles().includes(style)) throw httpErr(400, `không có kiểu edit "${style}"`);
  let ratio; try { ratio = normRatio(input.ratio); } catch (e) { throw httpErr(400, e.message); }
  const sc = String(input.sourceCaptions || 'no');
  if (!['yes', 'no'].includes(sc)) throw httpErr(400, 'sourceCaptions phải là yes hoặc no');
  const auto = num(input.auto, 0);
  if (!Number.isInteger(auto) || auto < 0 || auto > 40) throw httpErr(400, 'auto phải là số nguyên 0–40 (0 = dừng ở màn duyệt)');
  return { lang, minSec, maxSec, count, style, ratio, sourceCaptions: sc, content: String(input.content || '').slice(0, 2000), names: parseNames(input.names), auto: Math.min(auto, count) };
}

/** Chữ ký nhanh: cỡ + mtime + băm 1 MB đầu/cuối (file 10 GB không băm cả). */
function quickSig(file) {
  const st = fs.statSync(file); const h = crypto.createHash('sha256'); const fd = fs.openSync(file, 'r');
  try {
    const n = Math.min(1 << 20, st.size); const b = Buffer.alloc(n);
    fs.readSync(fd, b, 0, n, 0); h.update(b);
    if (st.size > n) { fs.readSync(fd, b, 0, n, st.size - n); h.update(b); }
  } finally { fs.closeSync(fd); }
  return `${st.size}-${Math.round(st.mtimeMs)}-${h.digest('hex').slice(0, 16)}`;
}

async function probeLong(file) {
  let info;
  try { info = await probeSource(file); } catch (e) { throw httpErr(422, `không đọc được video (${path.basename(file)}): ${e.message}`); }
  if (!Number.isFinite(info.duration) || info.duration < 30) throw httpErr(422, 'video quá ngắn (dưới 30 giây): dùng tab Edit video thường');
  if (!info.hasAudio) throw httpErr(422, 'video không có tiếng: cần tiếng nói để tìm đoạn hay');
  if (info.duration > MAX_LONG_SECONDS) throw httpErr(422, `video dài ${Math.round(info.duration / 60)} phút; tối đa ${MAX_LONG_SECONDS / 3600} giờ`);
  return info;
}
const srcOf = (file, info, extra = {}) => ({
  file, name: path.basename(file), bytes: fs.statSync(file).size, sig: quickSig(file), duration: +info.duration.toFixed(3),
  width: info.width, height: info.height, fps: +info.fps.toFixed(3), hdr: !!info.hdr, rotation: info.rotation || 0, codec: info.codec, ...extra,
});

/**
 * Tạo hồ sơ (chưa chạy). input: {path | url, lang, minSec, maxSec, count, style, ratio, sourceCaptions, content, names, auto}.
 * path: file trên máy (không chép); url: link YouTube (tải khi chạy).
 * upload {file, name}: CHỈ do REST multipart tự đặt (tham số thứ 2, không bao giờ lấy từ input) — có upload thì bỏ path/url.
 */
export async function createLong(input = {}, { id = newLongId(), upload = null } = {}) {
  if (!LONG_ID_RE.test(id)) throw httpErr(400, 'id không hợp lệ');
  const ready = editReady();
  if (!ready.ready) throw httpErr(503, ready.note);
  const params = parseLongParams(input);
  const base = { status: 'queued', stage: null, pct: 0, note: '', params, lang: { want: params.lang, detected: null, prob: null }, stages: {},
    build: { queue: [], current: null, done: [], failed: [], cancel: false }, pid: process.pid, createdAt: new Date().toISOString(), error: null };
  if (!upload && input.url) {
    const yt = parseYouTubeUrl(input.url);
    if (!yt) throw httpErr(400, 'link không phải video YouTube hợp lệ (youtube.com/watch?v=… hoặc youtu.be/…)');
    fs.mkdirSync(longDir(id), { recursive: true });
    return writeLong(id, { ...base, source: { url: yt.url, youtube: yt.id, name: `YouTube ${yt.id}`, uploaded: true } });
  }
  const file = upload ? upload.file : localVideoPath(input.path);
  const info = await probeLong(file);
  fs.mkdirSync(longDir(id), { recursive: true });
  const need = 0.45e9 * (info.duration / 3600) + 2e9;
  const free = freeBytes(LONGS);
  if (free < need) throw httpErr(507, `ổ đĩa còn ${(free / 1e9).toFixed(1)} GB, cần ≥ ${(need / 1e9).toFixed(1)} GB để quét clip ${Math.round(info.duration / 60)} phút`);
  return writeLong(id, { ...base, source: srcOf(file, info, { name: upload?.name || path.basename(file), uploaded: !!upload }) });
}

// ---- S2: bản xem trước 540p + tiếng 16 kHz mono thô (1 lượt ffmpeg) ----
function ffmpegProgress(args, { durationS, onPct, signal }) {
  return new Promise((resolve) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-nostats', '-progress', 'pipe:1', ...args], { windowsHide: true });
    let err = ''; let buf = '';
    const stop = () => { try { p.kill('SIGKILL'); } catch { /* đã tắt */ } };
    if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
    p.stdout.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        const m = /^out_time_us=(\d+)/.exec(l);
        if (m && durationS) onPct?.(Math.min(99, Math.round((Number(m[1]) / 1e6 / durationS) * 100)));
      }
    });
    p.stderr.on('data', (d) => { err = (err + d).slice(-6000); });
    p.on('error', (e) => resolve({ code: -1, err: String(e) }));
    p.on('close', (code) => { signal?.removeEventListener('abort', stop); resolve({ code, err }); });
  });
}

async function makePreview(L, { onPct, signal, log }) {
  const dir = longDir(L.id); const src = L.source;
  const out = path.join(dir, 'preview.mp4'); const pcm = path.join(dir, 'audio.pcm');
  const tmpV = path.join(dir, 'preview.part.mp4'); const tmpA = path.join(dir, 'audio.part.pcm');
  const info = { hdr: src.hdr };
  const portrait = src.height > src.width;
  const vf = [...await toneMapFilters(info, log), portrait ? "scale='min(540,iw)':-2:flags=bilinear" : "scale=-2:'min(540,ih)':flags=bilinear", 'setsar=1', 'fps=30', 'format=yuv420p'];
  const go = async (kind) => {
    const r = await ffmpegProgress(['-y', '-i', src.file, '-map', '0:v:0', '-map', '0:a:0', '-vf', vf.join(','), '-fps_mode', 'cfr',
      ...videoArgs(kind, { quality: 25, speed: 'fast', gop: 60 }), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-movflags', '+faststart', tmpV,
      '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-f', 's16le', tmpA], { durationS: src.duration, onPct, signal });
    if (signal?.aborted) throw new Error('đã huỷ');
    if (r.code !== 0) throw new Error('bản xem trước lỗi: ' + r.err.trim().split(/\r?\n/).slice(-3).join(' | '));
  };
  const enc = await pickEncoder();
  try { await go(enc.kind); } catch (e) {
    if (enc.kind !== 'gpu' || signal?.aborted) throw e;
    log(`  NVENC lỗi (${e.message.slice(0, 160)}), làm lại bằng libx264`);
    await go('cpu');
  }
  fs.renameSync(tmpV, out); fs.renameSync(tmpA, pcm);
  return { encoder: enc.kind, bytes: fs.statSync(out).size };
}

// ---- chạy quét ----
let chain = Promise.resolve(); // mỗi tiến trình quét lần lượt từng hồ sơ (bản xem trước + whisper đều nặng)

/** Bắt đầu (hoặc chạy tiếp) quét. Trả Promise chạy nền; lỗi ghi vào long.json. */
export function runLongScan(id, { log = () => {} } = {}) {
  const L0 = readLong(id);
  if (!L0) throw httpErr(404, 'không thấy hồ sơ ' + id);
  if (RUNNING.includes(L0.status) && L0.status !== 'queued' && pidAlive(L0.pid)) throw httpErr(409, 'hồ sơ này đang chạy');
  writeLong(id, { status: 'queued', pid: process.pid, error: null, note: 'chờ lượt' });
  const p = chain.then(() => scanIn(id, log));
  chain = p.catch(() => {});
  return p;
}

async function scanIn(id, log0) {
  const ac = new AbortController(); active.set(id, { ac, kind: 'scan' });
  const dir = longDir(id);
  const log = (s) => { logLine(id, s); log0(s); };
  const set = (status, st, pct, note = '') => writeLong(id, { status, stage: st, pct, note, pid: process.pid });
  try {
    let L = readLong(id);
    // S0 tải YouTube
    if (L.source.url && !L.stages.download?.done) {
      set('downloading', 'download', 0, 'đọc thông tin video');
      const t = Date.now();
      const r = await downloadYouTube(L.source.url, dir, { signal: ac.signal, log, onProgress: (p) => set('downloading', 'download', p.pct, p.total ? `${(p.bytes / 1e6).toFixed(0)}/${(p.total / 1e6).toFixed(0)} MB` : '') });
      const info = await probeLong(r.file);
      const need = 0.45e9 * (info.duration / 3600) + 2e9;
      if (freeBytes(LONGS) < need) throw httpErr(507, `ổ đĩa không đủ chỗ để quét (cần ≥ ${(need / 1e9).toFixed(1)} GB)`);
      writeLong(id, { source: srcOf(r.file, info, { url: L.source.url, youtube: L.source.youtube, title: r.info.title, uploader: r.info.uploader, name: r.info.title, uploaded: true }) });
      stage(id, 'download', { done: true, seconds: +((Date.now() - t) / 1000).toFixed(1) });
      log(`tải xong ${path.basename(r.file)} (${(fs.statSync(r.file).size / 1e6).toFixed(0)} MB) trong ${((Date.now() - t) / 1000).toFixed(0)} s`);
      L = readLong(id);
    }
    if (!fs.existsSync(L.source.file)) throw new Error('không còn file nguồn ' + L.source.file);
    if (quickSig(L.source.file) !== L.source.sig) throw new Error('file nguồn đã đổi so với lúc nhập: tạo hồ sơ mới');
    // S2
    if (!L.stages.preview?.done || !fs.existsSync(path.join(dir, 'preview.mp4'))) {
      set('scanning', 'preview', 0, 'bản xem trước 540p');
      const t = Date.now();
      const r = await makePreview(L, { signal: ac.signal, log, onPct: (p) => set('scanning', 'preview', p, 'bản xem trước 540p') });
      const sec = +((Date.now() - t) / 1000).toFixed(1);
      stage(id, 'preview', { done: true, seconds: sec, encoder: r.encoder, bytes: r.bytes });
      log(`bản xem trước: ${sec} s (${r.encoder === 'gpu' ? 'NVENC' : 'libx264'}, ${(r.bytes / 1e6).toFixed(0)} MB) cho ${(L.source.duration / 60).toFixed(1)} phút`);
      L = readLong(id);
    }
    // S3 ∥ S4
    const pcm = path.join(dir, 'audio.pcm');
    const jobs = [];
    // 2 việc song song: 1 việc hỏng thì dừng việc kia (huỷ riêng của bước này, khác nút Dừng của người dùng)
    const sub = new AbortController();
    const onStop = () => sub.abort();
    ac.signal.addEventListener('abort', onStop, { once: true });
    if (!L.stages.transcribe?.done) {
      if (!fs.existsSync(pcm)) throw new Error('thiếu audio.pcm (bản xem trước dở): xoá hồ sơ rồi nhập lại');
      jobs.push((async () => {
        set('scanning', 'transcribe', 0, editLockHolder() ? 'chờ edit khác dựng xong (dùng chung GPU)' : 'nạp model chép lời');
        await withLock(`long-${id}`, async () => {
          const t = Date.now();
          const r = await runLumedit(['scan-words', pcm, '--out-dir', path.join(dir, 'words'), '--lang', L.params.lang], {
            signal: sub.signal,
            onProgress: (p) => {
              if (p.step === 'words') { stage(id, 'transcribe', { blocks: p.total, blocksDone: p.done }); set('scanning', 'transcribe', Math.round((p.done / p.total) * 100), `khối ${p.done}/${p.total}`); }
              else if (p.step === 'lang' && p.lang) { writeLong(id, { lang: { want: L.params.lang, detected: p.lang, prob: p.prob } }); log(`ngôn ngữ: ${p.lang} (${p.prob})`); }
              else set('scanning', 'transcribe', 0, p.step === 'lang' ? 'nhận ngôn ngữ' : 'nạp model chép lời');
            },
          });
          if (sub.signal.aborted) throw new Error('đã huỷ');
          if (!r.ok) throw new Error('chép lời lỗi: ' + String(r.error).split(/\r?\n/).pop());
          const sec = +((Date.now() - t) / 1000).toFixed(1);
          stage(id, 'transcribe', { done: true, seconds: sec, blocks: r.result.blocks, blocksDone: r.result.blocks, device: r.result.device, words: r.result.words, whisper: r.result.seconds });
          if (L.params.lang !== 'auto') writeLong(id, { lang: { want: L.params.lang, detected: r.result.lang, prob: null } });
          log(`chép lời: ${sec} s, ${r.result.words} chữ, ${r.result.blocks} khối, ${r.result.device}`);
        });
      })());
    }
    if (!L.stages.visual?.done) {
      jobs.push((async () => {
        const t = Date.now();
        const r = await runLumedit(['scan-visual', path.join(dir, 'preview.mp4'), '--out', path.join(dir, 'visual.json')], {
          signal: sub.signal, onProgress: (p) => { if (p.step === 'visual') stage(id, 'visual', { pct: p.pct }); },
        });
        if (sub.signal.aborted) throw new Error('đã huỷ');
        if (!r.ok) throw new Error('quét hình lỗi: ' + String(r.error).split(/\r?\n/).pop());
        const sec = +((Date.now() - t) / 1000).toFixed(1);
        stage(id, 'visual', { done: true, seconds: sec, pct: 100, faceFrames: r.result.faceFrames, frames: r.result.frames, shots: r.result.shots });
        log(`quét hình: ${sec} s, ${r.result.frames} khung, có mặt ${r.result.faceFrames}, ${r.result.shots} cảnh cắt`);
      })());
    }
    const res = await Promise.allSettled(jobs.map((j) => j.catch((e) => { if (!sub.signal.aborted) { sub.abort(); throw e; } throw Object.assign(e, { secondary: true }); })));
    ac.signal.removeEventListener('abort', onStop);
    const bad = res.find((x) => x.status === 'rejected' && !x.reason?.secondary) || res.find((x) => x.status === 'rejected');
    if (bad) throw bad.reason;
    L = readLong(id);
    if (!fs.existsSync(path.join(dir, 'transcript.json')) || !L.stages.transcribe?.merged) {
      const tr = buildTranscript(id);
      stage(id, 'transcribe', { merged: true, sentences: tr.sentences.length });
      fs.rmSync(pcm, { force: true }); // tiếng thô chỉ cần cho chép lời
      log(`lời chép: ${tr.words.length} chữ, ${tr.sentences.length} câu`);
    }
    // S5
    set('selecting', 'select', 0, 'chọn đoạn hay');
    await selectIn(id, { signal: ac.signal, log });
    L = readLong(id);
    writeLong(id, { status: 'ready', stage: null, pct: 100, note: '' });
    if (L.params.auto > 0) {
      log(`tự dựng ${L.params.auto} đoạn điểm cao nhất`);
      active.delete(id);
      let b;
      try { b = buildReels(id, { top: L.params.auto }, { log: log0 }); } catch (e) { log('không tự dựng được: ' + e.message); return; } // quét đã xong: hồ sơ vẫn ở "chờ duyệt"
      return await b.done;
    }
  } catch (e) {
    const L = readLong(id);
    const cancelled = ac.signal.aborted;
    log((cancelled ? 'DỪNG: ' : 'LỖI: ') + e.message);
    writeLong(id, cancelled ? { status: 'interrupted', note: 'đã dừng — bấm Chạy tiếp', error: null } : { status: 'error', error: e.message, note: '', stage: L?.stage || null });
  } finally { if (active.get(id)?.ac === ac) active.delete(id); }
}

/** Gộp part-NNN.json → transcript.json {version, lang, model, duration, words, sentences}. */
export function buildTranscript(id) {
  const dir = longDir(id); const wd = path.join(dir, 'words');
  const parts = fs.readdirSync(wd).filter((f) => /^part-\d{3}\.json$/.test(f)).map((f) => readJson(path.join(wd, f))).filter(Boolean);
  if (!parts.length) throw new Error('chưa có lời chép');
  const words = mergeParts(parts);
  if (words.length < 20) throw new Error(`clip gần như không có lời nói (${words.length} chữ): cần tiếng nói để tìm đoạn hay`);
  const sentences = toSentences(words);
  const L = readLong(id);
  const tr = { version: 1, lang: parts[0].lang, model: parts[0].model, duration: L.source.duration, words, sentences };
  writeAtomic(path.join(dir, 'transcript.json'), tr);
  return tr;
}

// ---- S5: chọn ứng viên ----
const transcriptOf = (id) => readJson(path.join(longDir(id), 'transcript.json'));
const visualOf = (id) => readJson(path.join(longDir(id), 'visual.json'));
const sha = (x) => crypto.createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 12);

async function pool(items, n, fn) {
  const out = new Array(items.length); let k = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (k < items.length) { const i = k++; out[i] = await fn(items[i], i); } }));
  return out;
}

/** Chọn (lại) ứng viên: map từng khúc (≤ 3 song song, có cache), khử trùng, rank. Giữ ứng viên đã dựng/đã sửa/thêm tay. */
async function selectIn(id, { signal, log, instruction = '', count = null, minSec = null, maxSec = null } = {}) {
  const dir = longDir(id); const L = readLong(id);
  const tr = transcriptOf(id); const vis = visualOf(id);
  if (!tr) throw new Error('chưa có lời chép');
  const P = { ...L.params, ...(count ? { count } : {}), ...(minSec ? { minSec } : {}), ...(maxSec ? { maxSec } : {}) };
  const lang = L.lang?.detected || tr.lang || 'vi';
  let style = null; try { style = loadStyle(P.style); } catch { /* kiểu đã xoá */ }
  const content = [P.content, instruction].filter(Boolean).join('\n');
  const chunks = chunkSentences(tr.sentences);
  const perChunk = Math.max(3, Math.min(6, Math.ceil((P.count * 1.6) / chunks.length)));
  const engine = textEngine();
  if (!engine) throw new Error('Chưa cấu hình AI: mở "Kiểm tra máy" để dán khoá, hoặc cài Claude Code (lệnh claude)');
  const usage = { calls: 0, inputTokens: 0, outputTokens: 0, costUSD: 0, costKnown: true, seconds: 0 };
  const add = (r) => { usage.calls++; usage.inputTokens += r.usage.inputTokens; usage.outputTokens += r.usage.outputTokens; if (r.costUSD == null) usage.costKnown = false; else usage.costUSD += r.costUSD; usage.used = r.engine; if (r.fallback && !usage.fallback) { usage.fallback = true; writeLong(id, { llmFallback: new Date().toISOString() }); } };
  const key = sha(['v2', P.minSec, P.maxSec, perChunk, content, P.style, lang, chunks.length]); // v2: luật độ dài thật + từ nối
  fs.mkdirSync(path.join(dir, 'llm'), { recursive: true });
  const t0 = Date.now(); let done = 0;
  writeLong(id, { llmFallback: null });
  log(`chọn đoạn: ${tr.sentences.length} câu, ${chunks.length} khúc, tối đa ${perChunk}/khúc, AI ${engine}`);
  const maps = await pool(chunks, 3, async (chunk) => {
    const f = path.join(dir, 'llm', `map-${String(chunk.k).padStart(2, '0')}.json`);
    const cached = readJson(f);
    if (cached?.key === key) { done++; return cached.clean; }
    let text = ''; let prev = null;
    for (let round = 1; round <= 2; round++) {
      if (signal?.aborted) throw new Error('đã huỷ');
      const r = await callText(buildMapPrompt({ sents: tr.sentences, chunk, chunks: chunks.length, lang, minSec: P.minSec, maxSec: P.maxSec, perChunk, style, content, names: P.names, errors: prev?.errors, previous: prev ? text.slice(0, 3000) : '' }), { log: (m) => { if (/khoá API/.test(m)) log(m); } });
      add(r); text = r.text;
      let checked;
      try { checked = checkMap(parseProposal(text), { sents: tr.sentences, words: tr.words, chunk, minSec: P.minSec, maxSec: P.maxSec, perChunk }); } catch (e) { checked = { errors: [`không đọc được JSON: ${e.message}`], clean: [] }; }
      prev = checked;
      if (!checked.errors.length) break;
      log(`  khúc ${chunk.k + 1} vòng ${round}: ${checked.errors.slice(0, 3).join('; ')}`);
    }
    writeAtomic(f, { key, clean: prev.clean, errors: prev.errors, at: new Date().toISOString() });
    done++;
    writeLong(id, { pct: Math.round((done / chunks.length) * 80), note: `khúc ${done}/${chunks.length}` });
    return prev.clean;
  });
  // ứng viên mới: bắt mép theo chữ + id tạm
  const old = readJson(candFile(id), { items: [] });
  const keep = (old.items || []).filter((c) => c.reel?.editId || c.edited || c.origin === 'manual');
  let n = Math.max(0, ...(old.items || []).map((c) => Number(String(c.id).slice(1)) || 0));
  const fresh = maps.flat().map((m) => {
    const ed = snapEdges({ fromW: tr.sentences[m.sent[0]].from, toW: tr.sentences[m.sent[1]].to }, tr.words, tr.sentences, tr.duration);
    return { ...m, ...ed, id: `c${String(++n).padStart(2, '0')}`, hook: tr.sentences[m.hookSent]?.text || '', origin: 'llm' };
  });
  let items = dedupe([...keep.map((c) => ({ ...c, pre: (c.pre ?? finalScore(c)) + 1000 })), ...fresh]).map((c) => (c.pre > 1000 ? { ...c, pre: c.pre - 1000 } : c));
  // rank (1 lượt): ứng viên mới tốt nhất ≤ 40
  const toRank = items.filter((c) => c.origin === 'llm').sort((a, b) => b.pre - a.pre).slice(0, 40);
  let ranked = [];
  if (toRank.length >= 2) {
    writeLong(id, { pct: 85, note: 'xếp hạng chung' });
    const rk = path.join(dir, 'llm', 'rank.json');
    const rkey = sha([key, toRank.map((c) => [c.id, c.sent])]);
    const cached = readJson(rk);
    if (cached?.key === rkey) ranked = cached.ranked;
    else {
      let text = ''; let prev = null;
      for (let round = 1; round <= 2; round++) {
        if (signal?.aborted) throw new Error('đã huỷ');
        const r = await callText(buildRankPrompt({ cands: toRank, sents: tr.sentences, lang, count: P.count, content, errors: prev?.errors, previous: prev ? text.slice(0, 3000) : '' }), { log: (m) => { if (/khoá API/.test(m)) log(m); } });
        add(r); text = r.text;
        try { prev = checkRank(parseProposal(text), toRank); } catch (e) { prev = { errors: [`không đọc được JSON: ${e.message}`], ranked: [] }; }
        if (!prev.errors.length) break;
        log(`  xếp hạng vòng ${round}: ${prev.errors.slice(0, 3).join('; ')}`);
      }
      ranked = prev.ranked;
      writeAtomic(rk, { key: rkey, ranked, at: new Date().toISOString() });
    }
  }
  const byId = new Map(ranked.map((r, i) => [r.id, { ...r, order: i }]));
  items = items.map((c) => {
    const r = byId.get(c.id);
    if (!r || c.origin !== 'llm') return c;
    return { ...c, score: r.score ?? c.pre, title: r.title || c.title, why: r.why || c.why, dupOf: r.dupOf || null };
  });
  // hạng: theo điểm cuối (rank), hoà thì theo thứ tự LLM xếp
  const sorted = [...items].sort((a, b) => finalScore(b) - finalScore(a) || (byId.get(a.id)?.order ?? 99) - (byId.get(b.id)?.order ?? 99));
  sorted.forEach((c, i) => { c.rank = i + 1; });
  // cách xử lý + ảnh nhỏ
  const aspect = contentAspect(vis, L.source);
  for (const c of items) {
    if (!c.treat || !c.edited) c.visual = visualWindow(vis, c.start, c.end);
    c.treat = decideTreat({ aspect, ratio: P.ratio, sourceCaptions: P.sourceCaptions, vw: c.visual });
    c.override ||= {}; c.style ??= null; c.reel ||= { editId: null, status: null };
    c.picked ??= c.rank <= P.count;
    if (c.origin === 'llm' && !c.reel.editId) c.picked = c.rank <= P.count;
    c.edited ??= false; c.overlaps ||= [];
  }
  await thumbs(id, items);
  usage.seconds = +((Date.now() - t0) / 1000).toFixed(1);
  const cur = { calls: usage.calls, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, costUSD: usage.costKnown ? +usage.costUSD.toFixed(4) : null };
  const used = usage.used || old.params?.engine || engine; // engine THẬT đã chạy (khoá API hỏng → 'cli')
  const doc = {
    version: 1, long: id, params: { minSec: P.minSec, maxSec: P.maxSec, count: P.count, lang, engine: used, model: process.env.LONG_MODEL || null, instruction },
    usage: { ...cur, seconds: usage.seconds, engine: used, ...(usage.fallback ? { fallback: 'api-rejected' } : {}) },
    usageTotal: sumUsage(old.usageTotal || old.usage, cur),
    items: items.sort((a, b) => a.rank - b.rank),
  };
  writeAtomic(candFile(id), doc);
  stage(id, 'select', { done: true, seconds: usage.seconds, calls: usage.calls, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, chunks: chunks.length, candidates: items.length });
  log(`chọn đoạn: ${items.length} ứng viên (${usage.calls} lượt AI, vào ${usage.inputTokens} / ra ${usage.outputTokens} token${doc.usage.costUSD != null ? `, $${doc.usage.costUSD}` : ''}) trong ${usage.seconds} s`);
  return doc;
}

/** Cộng dồn chi phí AI qua các lần "Tìm thêm" (chỉ lấy calls/token/$; $ không rõ ở 1 lần → tổng không rõ). */
export function sumUsage(prev, cur) {
  if (!prev) return { ...cur };
  const n = (x) => (Number.isFinite(x) ? x : 0);
  return { calls: n(prev.calls) + n(cur.calls), inputTokens: n(prev.inputTokens) + n(cur.inputTokens), outputTokens: n(prev.outputTokens) + n(cur.outputTokens),
    costUSD: prev.costUSD != null && cur.costUSD != null ? +(prev.costUSD + cur.costUSD).toFixed(4) : null };
}

async function thumbs(id, items) {
  const dir = longDir(id); const td = path.join(dir, 'thumbs'); fs.mkdirSync(td, { recursive: true });
  await pool(items, 4, async (c) => {
    const f = path.join(td, `${c.id}.jpg`);
    const at = Math.max(0, c.start + Math.min(2, (c.end - c.start) / 3));
    if (fs.existsSync(f) && c.thumbAt === +at.toFixed(2)) return;
    const r = await run('ffmpeg', ['-hide_banner', '-v', 'error', '-y', '-ss', at.toFixed(2), '-i', path.join(dir, 'preview.mp4'), '-frames:v', '1', '-vf', 'scale=320:-2', '-q:v', '5', f]);
    if (r.code === 0) c.thumbAt = +at.toFixed(2);
  });
}

/** "Tìm thêm"/chọn lại không quét lại: {count?, minSec?, maxSec?, instruction?}. Chạy nền; trả Promise. */
export function findCandidates(id, body = {}, { log = () => {} } = {}) {
  const L = readLong(id);
  if (!L) throw httpErr(404, 'không thấy hồ sơ');
  if (RUNNING.includes(L.status) && pidAlive(L.pid)) throw httpErr(409, 'hồ sơ đang chạy, chờ xong');
  if (!L.stages?.transcribe?.done || !fs.existsSync(path.join(longDir(id), 'transcript.json'))) throw httpErr(409, 'chưa quét xong');
  const P = parseLongParams({ ...L.params, ...pick(body, ['count', 'minSec', 'maxSec']) });
  const instruction = String(body.instruction || '').slice(0, 1000);
  writeLong(id, { status: 'selecting', stage: 'select', pct: 0, note: 'chọn đoạn hay', pid: process.pid, error: null });
  const ac = new AbortController(); active.set(id, { ac, kind: 'select' });
  return selectIn(id, { signal: ac.signal, log: (s) => { logLine(id, s); log(s); }, instruction, count: P.count, minSec: P.minSec, maxSec: P.maxSec })
    .then((doc) => { writeLong(id, { status: 'ready', stage: null, pct: 100, note: '', params: { ...L.params, count: P.count, minSec: P.minSec, maxSec: P.maxSec } }); return doc; })
    .catch((e) => { logLine(id, 'LỖI chọn đoạn: ' + e.message); writeLong(id, { status: ac.signal.aborted ? 'ready' : 'error', error: ac.signal.aborted ? null : e.message, stage: null }); })
    .finally(() => { if (active.get(id)?.ac === ac) active.delete(id); });
}
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== null && o[k] !== '').map((k) => [k, o[k]]));

// ---- sửa ứng viên ----
function warningsOf(c, P) {
  const w = [];
  if (c.edges.in.tight) w.push('tightIn');
  if (c.edges.out.tight) w.push('tightOut');
  if (c.speechSeconds < P.minSec * 0.8) w.push('short');
  if (c.seconds > P.maxSec) w.push('long');
  if (c.seconds > 175) w.push('tooLong');
  return w;
}
function refit(id, c, fromW, toW) {
  const tr = transcriptOf(id); const L = readLong(id);
  if (fromW < 0 || toW >= tr.words.length || fromW > toW) throw httpErr(400, 'điểm vào/ra không hợp lệ');
  const ed = snapEdges({ fromW, toW }, tr.words, tr.sentences, tr.duration);
  if (ed.end - ed.start < 3) throw httpErr(400, 'đoạn quá ngắn (dưới 3 giây)');
  if (ed.end - ed.start > 180) throw httpErr(400, 'đoạn quá dài (trên 3 phút)');
  const vis = visualOf(id);
  Object.assign(c, ed);
  c.hook = tr.sentences[ed.sent[0]]?.text || c.hook;
  c.visual = visualWindow(vis, c.start, c.end);
  c.treat = decideTreat({ aspect: contentAspect(vis, L.source), ratio: L.params.ratio, sourceCaptions: L.params.sourceCaptions, vw: c.visual });
  c.edited = true;
}

/** PATCH 1 ứng viên: {start?, end?, sent?:[a,b], nudge?:{in?, out?: ±1 chữ}, picked?, style?, title?, override?}. */
export function patchCandidate(id, cid, body = {}) {
  return lockCand(id, () => patchIn(id, cid, body));
}
const busySelecting = (L) => ['queued', 'downloading', 'scanning', 'selecting'].includes(L.status) && pidAlive(L.pid);
async function patchIn(id, cid, body) {
  const L = readLong(id);
  if (!L) throw httpErr(404, 'không thấy hồ sơ');
  if (!CID_RE.test(String(cid))) throw httpErr(400, 'mã ứng viên không hợp lệ');
  if (busySelecting(L)) throw httpErr(409, 'đang quét/chọn đoạn, chờ xong rồi sửa');
  const doc = readJson(candFile(id));
  const c = doc?.items?.find((x) => x.id === cid);
  if (!c) throw httpErr(404, 'không thấy ứng viên ' + cid);
  const tr = transcriptOf(id);
  if (Array.isArray(body.sent)) {
    const [a, b] = body.sent.map(Number);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b >= tr.sentences.length || a > b) throw httpErr(400, 'sent phải là [id câu đầu, id câu cuối]');
    refit(id, c, tr.sentences[a].from, tr.sentences[b].to);
  } else if (body.nudge && typeof body.nudge === 'object') {
    const di = Math.sign(Number(body.nudge.in) || 0); const dout = Math.sign(Number(body.nudge.out) || 0);
    refit(id, c, c.words[0] + di, c.words[1] + dout);
  } else if (body.start !== undefined || body.end !== undefined) {
    const s = body.start !== undefined ? Number(body.start) : c.start; const e = body.end !== undefined ? Number(body.end) : c.end;
    if (!Number.isFinite(s) || !Number.isFinite(e) || s < 0 || e > tr.duration + 1 || e <= s) throw httpErr(400, 'start/end không hợp lệ');
    refit(id, c, wordAtStart(tr.words, s), wordAtEnd(tr.words, e));
  }
  if (body.picked !== undefined) c.picked = !!body.picked;
  if (body.style !== undefined) {
    if (body.style !== null && !listStyles().includes(String(body.style))) throw httpErr(400, `không có kiểu edit "${body.style}"`);
    c.style = body.style === null || body.style === L.params.style ? null : String(body.style);
  }
  if (body.title !== undefined) c.title = String(body.title).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80);
  if (body.override && typeof body.override === 'object') {
    const o = { ...(c.override || {}) };
    for (const [k, v] of Object.entries(body.override)) {
      if (!Object.hasOwn(TREAT_VALUES, k)) throw httpErr(400, `không có trường xử lý "${String(k).slice(0, 40)}"`);
      if (v === null || v === 'auto') delete o[k];
      else if (TREAT_VALUES[k].includes(v)) o[k] = v;
      else throw httpErr(400, `${k} = "${String(v).slice(0, 40)}" không hợp lệ`);
    }
    c.override = o;
  }
  // ghi vào bản MỚI NHẤT: chỉ thay các trường người dùng sửa, giữ reel (đang dựng có thể vừa đổi trạng thái)
  const FIELDS = ['words', 'sent', 'start', 'end', 'seconds', 'speechSeconds', 'edges', 'hook', 'visual', 'treat', 'edited', 'picked', 'style', 'title', 'override'];
  const fresh = updCand(id, (d) => { const x = d?.items?.find((y) => y.id === cid); if (!x) return null; for (const k of FIELDS) if (c[k] !== undefined) x[k] = c[k]; return { ...x }; });
  if (!fresh) throw httpErr(404, 'không thấy ứng viên ' + cid);
  await thumbOne(id, fresh);
  const now = readJson(candFile(id))?.items?.find((y) => y.id === cid) || fresh;
  return { candidate: decorate(id, now, L), warnings: warningsOf(now, L.params) };
}

/** Thêm đoạn tay: {sent:[a,b]} hoặc {start, end}. */
export function addCandidate(id, body = {}) { return lockCand(id, () => addIn(id, body)); }
async function addIn(id, body) {
  const L = readLong(id);
  if (!L) throw httpErr(404, 'không thấy hồ sơ');
  if (busySelecting(L)) throw httpErr(409, 'đang quét/chọn đoạn, chờ xong rồi thêm');
  const doc = readJson(candFile(id));
  if (!doc) throw httpErr(409, 'chưa chọn đoạn xong');
  if (doc.items.length >= 80) throw httpErr(409, 'đã có 80 đoạn, xoá bớt trước');
  const tr = transcriptOf(id);
  const n = Math.max(0, ...doc.items.map((c) => Number(String(c.id).slice(1)) || 0)) + 1;
  const c = { id: `c${String(n).padStart(2, '0')}`, origin: 'manual', title: '', why: '', topic: '', scores: null, pre: null, score: null, rank: doc.items.length + 1, picked: true, style: null, override: {}, reel: { editId: null, status: null }, overlaps: [] };
  if (Array.isArray(body.sent)) {
    const [a, b] = body.sent.map(Number);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b >= tr.sentences.length || a > b) throw httpErr(400, 'sent phải là [id câu đầu, id câu cuối]');
    refit(id, c, tr.sentences[a].from, tr.sentences[b].to);
  } else {
    const s = Number(body.start); const e = Number(body.end);
    if (!Number.isFinite(s) || !Number.isFinite(e) || s < 0 || e <= s || e > tr.duration + 1) throw httpErr(400, 'cần {start, end} giây hoặc {sent: [a, b]}');
    refit(id, c, wordAtStart(tr.words, s), wordAtEnd(tr.words, e));
  }
  c.title = String(body.title || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80) || tr.sentences[c.sent[0]].text.slice(0, 60);
  // id + thêm vào bản mới nhất (đồng bộ)
  updCand(id, (d) => {
    const m = Math.max(0, ...d.items.map((x) => Number(String(x.id).slice(1)) || 0)) + 1;
    c.id = `c${String(m).padStart(2, '0')}`; c.rank = d.items.length + 1;
    d.items.push(c);
  });
  await thumbOne(id, c);
  return { candidate: decorate(id, c, L), warnings: warningsOf(c, L.params) };
}

/** Xoá 1 ứng viên tay (ứng viên của AI thì bỏ chọn thay vì xoá). */
export function removeCandidate(id, cid) {
  const L = readLong(id);
  if (!L) throw httpErr(404, 'không thấy hồ sơ');
  if (busySelecting(L)) throw httpErr(409, 'đang quét/chọn đoạn, chờ xong rồi xoá');
  return updCand(id, (doc) => {
    const i = doc?.items?.findIndex((x) => x.id === cid) ?? -1;
    if (i < 0) throw httpErr(404, 'không thấy ứng viên');
    if (doc.items[i].origin !== 'manual') throw httpErr(409, 'chỉ xoá được đoạn tự thêm; đoạn AI chọn thì bỏ chọn');
    if (doc.items[i].reel?.status && !['done', 'error'].includes(doc.items[i].reel.status)) throw httpErr(409, 'đoạn này đang chờ/đang dựng');
    doc.items.splice(i, 1);
    return true;
  });
}

// ---- S6: dựng ----
/** Cắt file nguồn ngắn (đệm 1 s, cạnh ngắn ≤ 1080 — proxy của edit cũng 1080, không mất gì) cho 1 ứng viên. */
async function cutSource(L, c, dst, { log, signal }) {
  const src = L.source;
  const s0 = Math.max(0, c.start - PAD);
  const s1 = Math.min(src.duration, c.end + PAD);
  const portrait = src.height > src.width;
  const vf = [...await toneMapFilters({ hdr: src.hdr }, log), portrait ? "scale='min(1080,iw)':-2:flags=lanczos" : "scale=-2:'min(1080,ih)':flags=lanczos", 'setsar=1', 'format=yuv420p'];
  const go = async (kind) => {
    const r = await ffmpegProgress(['-y', '-ss', s0.toFixed(3), '-i', src.file, '-t', (s1 - s0).toFixed(3), '-map', '0:v:0', '-map', '0:a:0', '-vf', vf.join(','),
      ...videoArgs(kind, { quality: 14, speed: 'fast' }), '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
      '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', dst], { durationS: s1 - s0, signal });
    if (r.code !== 0) throw new Error('cắt nguồn lỗi: ' + r.err.trim().split(/\r?\n/).slice(-3).join(' | '));
  };
  const enc = await pickEncoder();
  try { await go(enc.kind); } catch (e) { if (enc.kind !== 'gpu') throw e; log(`  NVENC lỗi, cắt lại bằng libx264`); await go('cpu'); }
  // vài chữ đầu/cuối theo lời chép clip dài: reel chép lại sẽ khớp mép theo nội dung (long-treat.mjs alignRange)
  const tw = transcriptOf(L.id)?.words || [];
  const head = Array.isArray(c.words) ? tw.slice(c.words[0], c.words[0] + 3).map((w) => w.w) : [];
  const tail = Array.isArray(c.words) ? tw.slice(Math.max(c.words[0], c.words[1] - 2), c.words[1] + 1).map((w) => w.w) : [];
  let start = +(c.start - s0).toFixed(3); let end = +(c.end - s0).toFixed(3);
  // mép theo tiếng thật của file vừa cắt: whisper hay báo chữ đầu muộn → giữa khoảng hở theo mốc chữ có thể lẹm âm đầu
  if (Array.isArray(c.words) && tw[c.words[0]] && tw[c.words[1]]) {
    try {
      const pcm = await pcmOf(dst, signal);
      const a = tw[c.words[0]]; const b = tw[c.words[1]]; const prev = tw[c.words[0] - 1]; const next = tw[c.words[1] + 1];
      const r = refineEdges(frameLevels(pcm), 0.02, { start, end, ws: a.s - s0, we: b.e - s0, lo: prev ? prev.e - s0 : 0, hi: next ? next.s - s0 : s1 - s0 });
      if (r.start !== start || r.end !== end) log(`  mép theo tiếng: ${start.toFixed(2)}→${r.start.toFixed(2)} s, ${end.toFixed(2)}→${r.end.toFixed(2)} s`);
      start = r.start; end = r.end;
    } catch (e) { if (signal?.aborted) throw e; log(`  không đo được tiếng ở mép (${e.message}), giữ mép theo chữ`); }
  }
  return { keepRange: { start, end, head, tail }, offset: s0 };
}
/** Tiếng mono 16 kHz s16le của 1 file ngắn (reel nguồn ≤ ~3 phút → ≤ 6 MB). */
function pcmOf(file, signal) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-v', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const ch = []; let err = '';
    const stop = () => p.kill();
    signal?.addEventListener('abort', stop, { once: true });
    p.stdout.on('data', (d) => ch.push(d)); p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.on('error', reject);
    p.on('close', (code) => { signal?.removeEventListener('abort', stop); if (code === 0) resolve(Buffer.concat(ch)); else reject(new Error(err.trim().split(/\r?\n/).pop() || 'ffmpeg lỗi')); });
  });
}

function setReel(id, cid, patch) {
  updCand(id, (doc) => { const c = doc?.items?.find((x) => x.id === cid); if (c) c.reel = { ...(c.reel || {}), ...patch }; });
}

/**
 * Xếp hàng dựng. body: {ids?: [cid], top?: N, style?, ratio?}. Không có ids/top → các đoạn đang chọn (picked).
 * Kiểm đầu vào ngay (throw → REST 4xx); trả {queue, done: Promise}.
 */
export function buildReels(id, body = {}, { log: log0 = () => {} } = {}) {
  const L = readLong(id);
  if (!L) throw httpErr(404, 'không thấy hồ sơ');
  const busy = pidAlive(L.pid) && (L.pid !== process.pid || active.has(id));
  if (L.status === 'building' && busy) throw httpErr(409, 'đang dựng, chờ xong hoặc bấm Dừng');
  if (['queued', 'downloading', 'scanning', 'selecting'].includes(L.status) && busy) throw httpErr(409, 'chưa quét xong');
  const doc = readJson(candFile(id));
  if (!doc?.items?.length) throw httpErr(409, 'chưa có ứng viên');
  let list;
  if (Array.isArray(body.ids) && body.ids.length) {
    if (body.ids.some((x) => !CID_RE.test(String(x)) || !doc.items.find((c) => c.id === x))) throw httpErr(400, 'có mã ứng viên không tồn tại');
    list = body.ids.map(String);
  } else if (body.top !== undefined) {
    const n = Number(body.top);
    if (!Number.isInteger(n) || n < 1 || n > 40) throw httpErr(400, 'top phải là số nguyên 1–40');
    // mỗi ý 1 reel: bỏ đoạn cùng ý với đoạn hạng cao hơn đã có/đã dựng
    const built = doc.items.filter((c) => c.reel?.status === 'done');
    list = pickTop([...built, ...doc.items.filter((c) => c.reel?.status !== 'done')].sort((a, b) => a.rank - b.rank), n + built.length)
      .filter((c) => c.reel?.status !== 'done').slice(0, n).map((c) => c.id);
  } else list = doc.items.filter((c) => c.picked && c.reel?.status !== 'done').map((c) => c.id);
  if (body.style !== undefined && body.style !== null && !listStyles().includes(String(body.style))) throw httpErr(400, `không có kiểu edit "${body.style}"`);
  let ratio = null; if (body.ratio) { try { ratio = normRatio(body.ratio); } catch (e) { throw httpErr(400, e.message); } }
  // tiếp tục: giữ hàng cũ chưa xong
  const prevQ = (L.status === 'interrupted' || L.status === 'error') && !body.ids && body.top === undefined ? (L.build?.queue || []) : [];
  const queue = [...new Set([...prevQ, ...list])];
  if (!queue.length) throw httpErr(400, 'không có đoạn nào để dựng (chọn ít nhất 1 đoạn)');
  if (!fs.existsSync(L.source.file)) throw httpErr(409, 'không còn file nguồn ' + L.source.file);
  const need = queue.length * 0.4e9 + 2e9; const free = freeBytes(path.join(ROOT, 'edits'));
  if (free < need) throw httpErr(507, `ổ đĩa còn ${(free / 1e9).toFixed(1)} GB, cần ≥ ${(need / 1e9).toFixed(1)} GB để dựng ${queue.length} reel`);
  for (const cid of queue) setReel(id, cid, { status: 'queued', error: null, ...(body.style ? { styleOnce: String(body.style) } : {}) });
  writeLong(id, { status: 'building', stage: 'build', pct: 0, note: '', pid: process.pid, error: null, build: { queue, current: null, done: [], failed: [], cancel: false, ratio, style: body.style || null, startedAt: new Date().toISOString() } });
  const ac = new AbortController(); active.set(id, { ac, kind: 'build' });
  const log = (s) => { logLine(id, s); log0(s); };
  const done = (async () => {
    const t0 = Date.now(); const okList = []; const bad = [];
    try {
      for (const cid of queue) {
        const cur = readLong(id);
        if (cur.build?.cancel || ac.signal.aborted) { log('dừng theo yêu cầu (sau reel vừa xong)'); break; }
        const doc2 = readJson(candFile(id)); const c = doc2.items.find((x) => x.id === cid);
        if (!c) continue;
        writeLong(id, { build: { ...cur.build, current: cid }, note: `${okList.length + bad.length + 1}/${queue.length}` });
        const t = Date.now();
        const editId = newEditId();
        try {
          setReel(id, cid, { status: 'cutting', editId, error: null });
          fs.mkdirSync(editDir(editId), { recursive: true });
          const src = path.join(editDir(editId), 'source.mp4');
          const cut = await cutSource(cur, c, src, { log, signal: ac.signal });
          const tCut = +((Date.now() - t) / 1000).toFixed(1);
          const treat = effectiveTreat(c.treat, c.override);
          const style = c.style || body.style || cur.params.style; // kiểu riêng của đoạn > kiểu chung lần dựng > kiểu lúc nhập
          const title = c.title || hms(c.start);
          await createEdit({
            id: editId, video: src, style, ratio: ratio || cur.params.ratio, content: cur.params.content, names: cur.params.names,
            sourceName: `${title} · ${cur.source.name}`.slice(0, 160), noMusic: treat.cut === 'keep',
            long: { id, cand: cid }, keepRange: cut.keepRange, treat, lang: cur.lang?.detected || (cur.params.lang !== 'auto' ? cur.params.lang : 'vi'),
          });
          setReel(id, cid, { status: 'running', editId });
          log(`reel ${cid} (${hms(c.start)}–${hms(c.end)}, ${style}): cắt nguồn ${tCut} s → edit ${editId}`);
          const r = await runEditJob(editId);
          const sec = +((Date.now() - t) / 1000).toFixed(1);
          if (!r.ok) throw new Error(r.error || 'dựng lỗi');
          setReel(id, cid, { status: 'done', editId, seconds: sec, cutSeconds: tCut, out: path.join(editDir(editId), 'out.mp4') });
          okList.push(cid);
          log(`reel ${cid} xong: ${sec} s (cắt ${tCut} s + dựng ${(sec - tCut).toFixed(1)} s) → ${path.join(editDir(editId), 'out.mp4')}`);
        } catch (e) {
          bad.push(cid);
          const kept = !!readEditJob(editId);
          // chưa kịp tạo edit (cắt nguồn lỗi/huỷ) → xoá thư mục edits/<id> mồ côi (chỉ chứa source.mp4 vừa cắt)
          if (!kept) { try { fs.rmSync(editDir(editId), { recursive: true, force: true }); } catch { /* bỏ qua */ } }
          setReel(id, cid, { status: 'error', error: e.message, editId: kept ? editId : null });
          log(`reel ${cid} lỗi: ${e.message}`);
        }
        const now = readLong(id);
        writeLong(id, { pct: Math.round(((okList.length + bad.length) / queue.length) * 100), build: { ...now.build, current: null, done: okList, failed: bad } });
      }
    } finally {
      const now = readLong(id);
      const rest = queue.filter((c) => !okList.includes(c) && !bad.includes(c));
      const cancelled = !!now.build?.cancel;
      for (const cid of rest) setReel(id, cid, { status: null });
      const result = buildResult(okList.length, bad.length);
      const status = rest.length && !cancelled ? 'interrupted' : result === 'failed' ? 'error' : 'done';
      writeLong(id, { status, stage: null, note: cancelled ? 'đã dừng' : '', error: status === 'error' ? `cả ${bad.length} reel đều lỗi` : null,
        build: { ...now.build, queue: rest, current: null, done: okList, failed: bad, result, seconds: +((Date.now() - t0) / 1000).toFixed(1) } });
      if (active.get(id)?.ac === ac) active.delete(id);
    }
    return { ok: okList, failed: bad };
  })();
  return { queue, done };
}

/** Kết quả 1 lần dựng: done (mọi reel xong) | partial (có reel lỗi) | failed (không reel nào xong, có lỗi) | none. */
export function buildResult(ok, failed) { return failed ? (ok ? 'partial' : 'failed') : ok ? 'done' : 'none'; }

/** Dừng: đang tải/quét/chọn → dừng ngay (tiến trình con bị tắt, chạy tiếp được); đang dựng → dừng SAU reel đang chạy. */
export function cancelLong(id) {
  const L = readLong(id);
  if (!L) throw httpErr(404, 'không thấy hồ sơ');
  const a = active.get(id);
  if (L.status === 'building') { writeLong(id, { build: { ...L.build, cancel: true }, note: 'sẽ dừng sau reel đang dựng' }); return { stopping: 'after-current' }; }
  if (a) { a.ac.abort(); return { stopping: 'now' }; }
  if (RUNNING.includes(L.status)) { writeLong(id, { status: 'interrupted', note: 'đã dừng' }); return { stopping: 'now' }; }
  return { stopping: null };
}

/** Chạy tiếp sau khi bị ngắt: quét dở → quét tiếp (bỏ bước/khối đã xong); dựng dở → dựng tiếp hàng cũ. */
export function resumeLong(id, { log = () => {} } = {}) {
  const L = readLong(id);
  if (!L) throw httpErr(404, 'không thấy hồ sơ');
  if (RUNNING.includes(L.status) && pidAlive(L.pid)) throw httpErr(409, 'hồ sơ đang chạy');
  if (!L.stages?.select?.done) { runLongScan(id, { log }).catch(() => {}); return { resumed: 'scan' }; }
  if (L.build?.queue?.length) { const b = buildReels(id, {}, { log }); b.done.catch(() => {}); return { resumed: 'build', queue: b.queue }; }
  writeLong(id, { status: 'ready', note: '', error: null });
  return { resumed: null };
}

export function deleteLong(id) {
  const L = readLong(id);
  if (!L) throw httpErr(404, 'không thấy hồ sơ');
  if (RUNNING.includes(L.status) && pidAlive(L.pid)) throw httpErr(409, 'hồ sơ đang chạy: bấm Dừng trước');
  const dir = longDir(id);
  if (path.dirname(dir) !== LONGS) throw new Error('đường dẫn lạ');
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  return true;
}

/** Xoá bản xem trước (lấy lại chỗ sau khi dựng xong; mất khả năng duyệt thêm). */
export function dropPreview(id) {
  const L = readLong(id);
  if (!L) throw httpErr(404, 'không thấy hồ sơ');
  if (RUNNING.includes(L.status) && pidAlive(L.pid)) throw httpErr(409, 'hồ sơ đang chạy');
  const f = path.join(longDir(id), 'preview.mp4');
  const n = fs.existsSync(f) ? fs.statSync(f).size : 0;
  fs.rmSync(f, { force: true });
  stage(id, 'preview', { dropped: true });
  return { freedBytes: n };
}

// ---- xem ----
function decorate(id, c, L) {
  const stamp = (f) => { try { return Math.round(fs.statSync(f).mtimeMs); } catch { return 0; } };
  const th = path.join(longDir(id), 'thumbs', `${c.id}.jpg`);
  const out = { ...c, thumb: fs.existsSync(th) ? `/longs/${id}/thumbs/${c.id}.jpg?v=${stamp(th)}` : null, effective: effectiveTreat(c.treat || {}, c.override), warnings: warningsOf(c, L.params) };
  if (c.reel?.editId) {
    const j = readEditJob(c.reel.editId);
    if (j) out.reel = { ...c.reel, editStatus: j.status, step: j.step, stepIndex: j.stepIndex, stepTotal: j.stepTotal, pct: j.pct, error: c.reel.error || (j.status === 'error' ? j.error : null), studio: j.status === 'done' ? `#/edit/${c.reel.editId}` : null };
    else if (c.reel.status === 'done') out.reel = { ...c.reel, status: 'gone' };
  }
  return out;
}

/** Hồ sơ đầy đủ cho UI/MCP: trạng thái, tiến độ từng bước, ứng viên (kèm trạng thái reel). */
export function longView(id, { withLog = true } = {}) {
  const L = readLong(id);
  if (!L) return null;
  const dir = longDir(id);
  const doc = readJson(candFile(id));
  const has = (f) => fs.existsSync(path.join(dir, f));
  const v = { ...L, stages: L.stages || {}, links: { preview: has('preview.mp4') ? `/longs/${id}/preview.mp4` : null }, candidates: doc ? doc.items.map((c) => decorate(id, c, L)) : [], usage: doc?.usage || null, usageTotal: doc?.usageTotal || null, selectParams: doc?.params || null };
  if (withLog) { try { v.log = fs.readFileSync(path.join(dir, 'log.txt'), 'utf8').trim().split(/\r?\n/).slice(-40); } catch { v.log = []; } }
  return v;
}

/** Câu lời chép trong [from, to] giây (màn duyệt: dải câu quanh đoạn, thêm đoạn tay). */
export function transcriptRange(id, from = 0, to = 120) {
  const tr = transcriptOf(id); if (!tr) return null;
  const a = Math.max(0, Number(from) || 0); const b = Math.min(tr.duration, Math.max(a, Number(to) || a + 120), a + 900);
  return { lang: tr.lang, duration: tr.duration, sentences: tr.sentences.filter((s) => s.e >= a && s.s <= b).map((s) => ({ id: s.id, s: s.s, e: s.e, text: s.text, pauseAfter: s.pauseAfter })) };
}

export function listLongs(limit = 50) {
  if (!fs.existsSync(LONGS)) return [];
  return fs.readdirSync(LONGS).filter((d) => LONG_ID_RE.test(d) && fs.existsSync(longFile(d))).sort().reverse().slice(0, limit).map((id) => {
    const L = readLong(id); const doc = readJson(candFile(id));
    return { id, status: L.status, stage: L.stage, pct: L.pct, note: L.note, error: L.error, source: { name: L.source?.name, duration: L.source?.duration, url: L.source?.url || null }, createdAt: L.createdAt, result: L.build?.result || null, candidates: doc?.items?.length || 0, reels: (doc?.items || []).filter((c) => c.reel?.status === 'done').length };
  });
}

/** Server khởi động: hồ sơ đang chạy của tiến trình đã chết → interrupted (readLong tự làm). */
export function markStaleLongs() { listLongs(500); }
