// Tải video YouTube cho "cắt clip dài" bằng yt-dlp — phụ thuộc TUỲ CHỌN, cài vào venv của Edit (pip, như edit/setup.mjs
// cài các gói khác) khi người dùng bấm "Cài yt-dlp" hoặc chạy `node edit/setup.mjs --ytdlp`.
// An toàn: chỉ nhận URL http(s) của youtube.com / youtu.be, dựng lại thành https://www.youtube.com/watch?v=<id> (bỏ
// playlist, tham số lạ); gọi bằng MẢNG tham số (không qua shell); --ignore-config, --no-plugin-dirs (không đọc cấu hình
// hay plugin của máy); --no-playlist; tối đa 1080p; dừng được giữa chừng (giết cả cây tiến trình).
// Người dùng chỉ được tải video họ có quyền dùng (UI ghi rõ).
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { venvPython, pyEnv, venvReady } from './env.mjs';

/** Bản tối thiểu (YouTube đổi liên tục: bản cũ hay hỏng). Bản cũ hơn OLD_DAYS ngày thì UI gợi ý cập nhật. */
export const YTDLP_MIN = '2025.11.12';
const OLD_DAYS = 120;
export const MAX_SECONDS = 4 * 3600;
const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be']);

/** Chuỗi người dùng dán → {id, url (dạng chuẩn)} hoặc null nếu không phải link video YouTube hợp lệ. */
export function parseYouTubeUrl(raw) {
  const s = String(raw || '').trim();
  if (!s || s.length > 500 || /\s/.test(s)) return null;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password || (u.port && !['80', '443'].includes(u.port))) return null;
  const host = u.hostname.toLowerCase();
  if (!HOSTS.has(host)) return null;
  let id = null;
  if (host.endsWith('youtu.be')) id = u.pathname.split('/')[1] || null;
  else if (u.pathname === '/watch') id = u.searchParams.get('v');
  else { const m = /^\/(?:shorts|live|embed|v)\/([^/?#]+)/.exec(u.pathname); id = m ? m[1] : null; }
  if (!id || !ID_RE.test(id)) return null;
  return { id, url: `https://www.youtube.com/watch?v=${id}` };
}

const cmpVer = (a, b) => { const x = String(a).split('.').map(Number); const y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
let cached = null; // {at, v}

/** {installed, version, ok (≥ bản tối thiểu), old (quá cũ, nên cập nhật), min}. Kết quả giữ 60 s. */
export function ytdlpStatus({ fresh = false } = {}) {
  if (!venvReady()) return { installed: false, version: null, ok: false, old: false, min: YTDLP_MIN, needEdit: true };
  if (!fresh && cached && Date.now() - cached.at < 60e3) return cached.v;
  const r = spawnSync(venvPython(), ['-m', 'yt_dlp', '--version'], { encoding: 'utf8', windowsHide: true, env: pyEnv(), timeout: 30e3 });
  const version = r.status === 0 ? String(r.stdout).trim().split(/\r?\n/).pop() : null;
  let old = false;
  if (version) { const m = /^(\d{4})\.(\d{2})\.(\d{2})/.exec(version); if (m) old = (Date.now() - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 86400e3 > OLD_DAYS; }
  const v = { installed: !!version, version, ok: !!version && cmpVer(version, YTDLP_MIN) >= 0, old, min: YTDLP_MIN };
  cached = { at: Date.now(), v };
  return v;
}

let installing = null; // {lines, code, startedAt}
/** Cài / cập nhật yt-dlp vào venv (pip, nền). Trả {started} | {started:false, reason}. */
export function installYtDlp() {
  if (!venvReady()) return { started: false, reason: 'chưa cài phần Edit video (node edit/setup.mjs)' };
  if (installing && installing.code === null) return { started: false, reason: 'đang cài yt-dlp' };
  const run = { lines: [], code: null, startedAt: Date.now() };
  installing = run;
  const p = spawn(venvPython(), ['-m', 'pip', 'install', '--disable-pip-version-check', '--upgrade', `yt-dlp[default]>=${YTDLP_MIN}`],
    { env: { ...pyEnv(), PIP_PROGRESS_BAR: 'off' }, windowsHide: true });
  const feed = (d) => { for (const l of String(d).split(/\r?\n/)) if (l.trim()) { run.lines.push(l.trim()); if (run.lines.length > 60) run.lines.shift(); } };
  p.stdout.on('data', feed); p.stderr.on('data', feed);
  p.on('error', (e) => { run.lines.push(String(e)); run.code = -1; });
  p.on('close', (code) => { run.code = code ?? -1; cached = null; });
  return { started: true };
}
export function ytdlpInstallState() {
  if (!installing) return { running: false };
  return { running: installing.code === null, code: installing.code, ok: installing.code === 0, log: installing.lines.slice(-12) };
}

/** Giết cả cây tiến trình (yt-dlp gọi ffmpeg con để ghép hình + tiếng). */
export function killTree(p) {
  if (!p || p.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true });
  else { try { process.kill(-p.pid, 'SIGKILL'); } catch { try { p.kill('SIGKILL'); } catch { /* đã tắt */ } } }
}

function baseArgs() {
  return ['-m', 'yt_dlp', '--ignore-config', '--no-plugin-dirs', '--no-playlist', '--no-warnings', '--js-runtimes', `node:${process.execPath}`, '--no-remote-components'];
}

/** Chạy yt-dlp, gom stdout; onLine(dòng). signal: AbortSignal (huỷ → giết cây). Trả {code, out, err}. */
function runY(args, { onLine, signal, timeoutMs = 0 } = {}) {
  return new Promise((resolve) => {
    const p = spawn(venvPython(), [...baseArgs(), ...args], { env: pyEnv(), windowsHide: true, detached: process.platform !== 'win32' });
    let out = ''; let err = ''; const bufs = { o: '', e: '' };
    const stop = () => killTree(p);
    if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
    const timer = timeoutMs ? setTimeout(stop, timeoutMs) : null;
    // tiến độ có thể ra stdout hoặc stderr (tuỳ --print/--quiet): tách dòng cả hai luồng
    const lines = (k, s) => { bufs[k] += s; let i; while ((i = bufs[k].search(/\r\n|\n|\r/)) >= 0) { const l = bufs[k].slice(0, i); bufs[k] = bufs[k].slice(i + 1).replace(/^\n/, ''); if (l.trim()) onLine?.(l.trim()); } };
    p.stdout.on('data', (d) => { const s = String(d); if (out.length < 4e6) out += s; lines('o', s); });
    p.stderr.on('data', (d) => { const s = String(d); err = (err + s).slice(-8000); lines('e', s); });
    p.on('error', (e) => { err += String(e); });
    p.on('close', (code) => { if (timer) clearTimeout(timer); signal?.removeEventListener('abort', stop); for (const k of ['o', 'e']) if (bufs[k].trim()) onLine?.(bufs[k].trim()); resolve({ code, out, err }); });
  });
}

export { runY as runYtDlp };
export const lastErr = (s) => String(s || '').trim().split(/\r?\n/).filter((l) => /ERROR|error/i.test(l)).pop() || String(s || '').trim().split(/\r?\n/).pop() || '';

/** Thông tin video (không tải): {id, title, duration, uploader, license, isLive}. Lỗi → throw. */
export async function youtubeInfo(url, { signal } = {}) {
  const yt = parseYouTubeUrl(url);
  if (!yt) throw Object.assign(new Error('link không phải video YouTube hợp lệ (youtube.com/watch?v=… hoặc youtu.be/…)'), { code: 400 });
  const r = await runY(['--skip-download', '--dump-single-json', yt.url], { signal, timeoutMs: 90e3 });
  if (signal?.aborted) throw new Error('đã huỷ');
  if (r.code !== 0) throw new Error('yt-dlp không đọc được video: ' + lastErr(r.err).replace(/^ERROR:\s*/, '').slice(0, 300));
  let j; try { j = JSON.parse(r.out.trim().split(/\r?\n/).pop()); } catch { throw new Error('yt-dlp trả dữ liệu lạ'); }
  return { id: yt.id, url: yt.url, title: String(j.title || yt.id).slice(0, 200), duration: Number(j.duration) || null, uploader: String(j.uploader || j.channel || '').slice(0, 120),
    license: j.license ? String(j.license).slice(0, 120) : null, isLive: !!j.is_live || j.live_status === 'is_live' || j.live_status === 'is_upcoming',
    estBytes: estimateBytes(j) };
}

/**
 * Ước dung lượng tải (byte) từ JSON yt-dlp: tổng filesize/filesize_approx của luồng đã chọn; không có → tbr × độ dài;
 * vẫn không có → 1080p ~ 5 Mbit/s × độ dài. null nếu không biết độ dài.
 */
export function estimateBytes(j) {
  const dur = Number(j?.duration) || 0;
  const one = (f) => Number(f?.filesize) || Number(f?.filesize_approx) || (Number(f?.tbr) && dur ? (Number(f.tbr) * 1000 / 8) * dur : 0);
  const parts = Array.isArray(j?.requested_formats) && j.requested_formats.length ? j.requested_formats : [j];
  const sum = parts.reduce((a, f) => a + one(f), 0);
  if (sum > 0) return Math.round(sum);
  return dur ? Math.round((5e6 / 8) * dur) : null;
}
/** Chỗ trống cần để tải: 2 × ước lượng (luồng hình + tiếng nằm riêng trước khi ghép) + 1 GB đệm. */
export const needBytesFor = (est) => (est ? est * 2 + 1e9 : null);
function freeAt(dir) { try { const s = fs.statfsSync(dir); return Number(s.bavail) * Number(s.bsize); } catch { return Infinity; } }

/**
 * Tải video (≤ 1080p, ghép mp4) vào dir/source.<ext>. onProgress({pct, bytes, total, stage}). Trả {file, info}.
 * Kiểm trước: không phải đang phát trực tiếp, có độ dài, ≤ 4 giờ.
 */
export async function downloadYouTube(url, dir, { onProgress, signal, log = () => {} } = {}) {
  const st = ytdlpStatus();
  if (!st.installed) throw Object.assign(new Error('chưa cài yt-dlp: bấm "Cài yt-dlp" ở tab Cắt clip dài (hoặc node edit/setup.mjs --ytdlp)'), { code: 412 });
  if (!st.ok) throw Object.assign(new Error(`yt-dlp ${st.version} quá cũ (cần ≥ ${YTDLP_MIN}): bấm "Cập nhật yt-dlp"`), { code: 412 });
  const info = await youtubeInfo(url, { signal });
  if (info.isLive) throw Object.assign(new Error('video đang phát trực tiếp: chờ phát xong rồi tải'), { code: 422 });
  if (!info.duration) throw Object.assign(new Error('không biết độ dài video'), { code: 422 });
  if (info.duration > MAX_SECONDS) throw Object.assign(new Error(`video dài ${Math.round(info.duration / 60)} phút; tối đa ${MAX_SECONDS / 3600} giờ`), { code: 422 });
  log(`YouTube ${info.id}: "${info.title}" · ${Math.round(info.duration)} s${info.license ? ' · giấy phép ' + info.license : ''}${info.estBytes ? ` · ~${(info.estBytes / 1e9).toFixed(2)} GB` : ''}`);
  fs.mkdirSync(dir, { recursive: true });
  const need = needBytesFor(info.estBytes); const free = freeAt(dir);
  if (need && free < need) throw Object.assign(new Error(`ổ đĩa còn ${(free / 1e9).toFixed(1)} GB, cần ≥ ${(need / 1e9).toFixed(1)} GB để tải video này`), { code: 507 });
  let stage = 0; let last = -1; let file = null;
  const r = await runY([
    '-f', 'bv*[height<=1080]+ba/b[height<=1080]', '-S', 'res:1080,ext:mp4:m4a', '--merge-output-format', 'mp4',
    '--max-filesize', '20G', '--no-mtime', '--newline', '--progress',
    '--progress-template', 'download:@yt %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s',
    '--print', 'after_move:@file %(filepath)s',
    '-o', path.join(dir, 'source.%(ext)s'), info.url,
  ], {
    signal,
    onLine: (l) => {
      let m = /^@yt (\S+) (\S+) (\S+)/.exec(l);
      if (m) {
        const got = Number(m[1]) || 0; const tot = Number(m[2]) || Number(m[3]) || 0;
        const p = tot ? Math.min(100, (got / tot) * 100) : 0;
        if (p + 5 < last) stage++; // luồng thứ 2 (tiếng) bắt đầu
        last = p;
        onProgress?.({ pct: Math.round(stage === 0 ? p * 0.85 : 85 + p * 0.14), bytes: got, total: tot, stage });
        return;
      }
      m = /^@file (.+)$/.exec(l);
      if (m) file = m[1].trim();
    },
  });
  if (signal?.aborted) throw new Error('đã huỷ tải');
  if (r.code !== 0) throw new Error('tải YouTube lỗi: ' + lastErr(r.err).replace(/^ERROR:\s*/, '').slice(0, 300));
  if (!file || !fs.existsSync(file) || path.dirname(path.resolve(file)) !== path.resolve(dir)) {
    file = fs.readdirSync(dir).filter((f) => /^source\.(mp4|mkv|webm|mov)$/i.test(f)).map((f) => path.join(dir, f))[0] || null;
  }
  if (!file) throw new Error('tải xong nhưng không thấy file video');
  onProgress?.({ pct: 100, stage });
  return { file, info };
}
