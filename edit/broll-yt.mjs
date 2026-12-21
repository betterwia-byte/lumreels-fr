// B-roll từ YouTube: người dùng tìm ngay trong app (ytSearch, cuối file) hoặc dán link; lấy thông tin video, tải ĐÚNG đoạn
// người dùng chọn (≤ 60 s, yt-dlp --download-sections, chỉ luồng hình ≤ 1080p), mã hoá lại thành mp4 H.264 không tiếng,
// rồi đưa vào kho như file thường (ảnh nhỏ, thời lượng, nhãn gợi ý từ tên video) kèm nguồn: link, kênh, mốc giờ.
// An toàn: chỉ nhận youtube.com / m.youtube.com / youtu.be, dựng lại URL từ id (ytdlp.mjs parseYouTubeUrl); gọi yt-dlp
// bằng MẢNG tham số (không shell) với --ignore-config --no-plugin-dirs --no-playlist; không tham số nào do người dùng
// nhập bắt đầu bằng "-"; tối đa 2 việc tải cùng lúc, có hạn giờ, kiểm chỗ trống ổ đĩa; tên file do server sinh; ffprobe.
// Giả lập (LUMREELS_BROLL_FIXTURE=1 hoặc LUMREELS_YT_FIXTURE=1): không gọi mạng — thông tin giả + clip lavfi.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { run } from '../engine/lib.mjs';
import { parseYouTubeUrl, youtubeInfo, ytdlpStatus, runYtDlp, lastErr, YTDLP_MIN } from './ytdlp.mjs';
import { libDir, addToLib, cacheDir } from './broll.mjs';
import { safeDownload } from './broll-stock.mjs';

export const MAX_SECTION = 60;
export const DEFAULT_SECTION = [0, 10];
const MAX_RUNNING = 2;
const DL_TIMEOUT = 10 * 60e3;
const MIN_FREE = 2e9;
const YT_THUMB_HOSTS = new Set(['i.ytimg.com']);
const httpErr = (code, msg) => Object.assign(new Error(msg), { code });
export const ytFixture = () => process.env.LUMREELS_YT_FIXTURE === '1' || process.env.LUMREELS_BROLL_FIXTURE === '1';

/** Link dán vào → {id, url} dạng chuẩn. Chỉ youtube.com / www / m. / youtu.be; playlist, kênh, host lạ, chuỗi "-…" → throw 400. */
export function checkYtLink(raw) {
  const s = String(raw ?? '').trim();
  if (s.startsWith('-')) throw httpErr(400, 'link không hợp lệ');
  let host = '';
  try { host = new URL(s).hostname.toLowerCase(); } catch { throw httpErr(400, 'link không phải video YouTube hợp lệ (youtube.com/watch?v=… hoặc youtu.be/…)'); }
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(host)) throw httpErr(400, 'chỉ nhận link youtube.com hoặc youtu.be');
  const yt = parseYouTubeUrl(s);
  if (!yt) {
    if (/[?&]list=/.test(s) || /\/playlist\b/.test(s)) throw httpErr(400, 'đây là link danh sách phát: mở 1 video trong danh sách rồi chép link video đó');
    throw httpErr(400, 'link không phải video YouTube hợp lệ (youtube.com/watch?v=… hoặc youtu.be/…)');
  }
  return yt;
}

/** "1:05", "01:05", "1:02:03", "75", "75.5" → giây; sai → NaN. */
export function parseClock(s) {
  const t = String(s ?? '').trim();
  const m = /^(?:(\d{1,2}):)?(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)$/.exec(t) || /^(\d{1,5}(?:\.\d{1,3})?)$/.exec(t);
  if (!m) return NaN;
  if (m.length === 2) return Number(m[1]);
  if (Number(m[3]) >= 60 || (m[1] !== undefined && Number(m[2]) >= 60)) return NaN;
  return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}
export const fmtClock = (x) => { const s = Math.max(0, Math.round(x)); const h = Math.floor(s / 3600); const mm = Math.floor((s % 3600) / 60); const ss = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`; };

/** Kiểm 1 đoạn: {from, to} (chuỗi hoặc số) → {from, to} giây. duration: độ dài video (nếu biết). Sai → throw 400 lời thường. */
export function checkSection(from, to, duration = null) {
  const a = typeof from === 'number' ? from : parseClock(from);
  const b = typeof to === 'number' ? to : parseClock(to);
  if (!Number.isFinite(a) || a < 0) throw httpErr(400, 'mốc "từ" không đúng dạng (vd 0:10)');
  if (!Number.isFinite(b)) throw httpErr(400, 'mốc "đến" không đúng dạng (vd 0:20)');
  if (b - a < 1) throw httpErr(400, 'đoạn quá ngắn: "đến" phải sau "từ" ít nhất 1 giây');
  if (b - a > MAX_SECTION + 1e-6) throw httpErr(400, `đoạn dài ${Math.round(b - a)} giây, tối đa ${MAX_SECTION} giây mỗi đoạn`);
  if (duration && a >= duration) throw httpErr(400, `mốc "từ" (${fmtClock(a)}) vượt quá độ dài video (${fmtClock(duration)})`);
  if (duration && b > duration + 0.5) throw httpErr(400, `mốc "đến" (${fmtClock(b)}) vượt quá độ dài video (${fmtClock(duration)})`);
  return { from: +a.toFixed(3), to: +Math.min(b, duration || b).toFixed(3) };
}

/** Tham số yt-dlp tải 1 đoạn (chỉ luồng hình ≤ 1080p). Mọi giá trị từ người dùng đã qua kiểm: số và URL dựng lại. */
export function sectionArgs(url, from, to, outTpl) {
  const args = ['-f', 'bv*[height<=1080][vcodec^=avc1]/bv*[height<=1080]/b[height<=1080]', '-S', 'res:1080',
    '--download-sections', `*${from.toFixed(3)}-${to.toFixed(3)}`, '--max-filesize', '600M', '--no-mtime', '--newline', '--no-part',
    '--progress', '--progress-template', 'download:@yt %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s',
    '--print', 'after_move:@file %(filepath)s', '-o', outTpl, url];
  // phòng thủ: URL và đường dẫn ra không bao giờ là cờ
  if (url.startsWith('-') || outTpl.startsWith('-')) throw httpErr(400, 'tham số không hợp lệ');
  return args;
}

/** Lỗi yt-dlp → câu thường. */
export function ytErrorText(err) {
  const s = String(err || '');
  if (/private video|video is private/i.test(s)) return 'video riêng tư: không tải được (chỉ chủ kênh xem được)';
  if (/sign in to confirm your age|age-restricted|inappropriate for some users/i.test(s)) return 'video giới hạn tuổi, YouTube đòi đăng nhập: không tải được';
  if (/members-only|join this channel/i.test(s)) return 'video chỉ dành cho hội viên kênh: không tải được';
  if (/not available in your country|blocked it|copyright|has been removed|video (is )?unavailable|(video|it) is not available|no longer available/i.test(s)) return 'video không xem được: bị chặn, bị gỡ hoặc không có ở nước bạn';
  if (/sign in to confirm you.?re not a bot/i.test(s)) return 'YouTube đang chặn tải tự động từ máy này: thử lại sau, hoặc cập nhật yt-dlp';
  if (/getaddrinfo|timed? ?out|connection|network|unable to download webpage|HTTP Error 5\d\d|ssl/i.test(s)) return 'lỗi mạng khi tải từ YouTube: kiểm tra mạng rồi thử lại';
  return 'yt-dlp báo lỗi: ' + lastErr(s).replace(/^yt-dlp không đọc được video:\s*/, '').replace(/^ERROR:\s*(\[[^\]]+\]\s*)?([\w-]{11}:\s*)?/, '').slice(0, 200);
}

function freeAt(dir) { try { const s = fs.statfsSync(dir); return Number(s.bavail) * Number(s.bsize); } catch { return Infinity; } }

// ---- thông tin video (giữ 10 phút theo id) ----------------------------------------------------------------------------
const infoCache = new Map();
/** {id, url, title, duration, channel, license, isLive, thumb}. */
export async function ytInfo(raw, { signal } = {}) {
  const yt = checkYtLink(raw);
  const c = infoCache.get(yt.id);
  if (c && Date.now() - c.at < 10 * 60e3) return c.v;
  let v;
  if (ytFixture()) v = { id: yt.id, url: yt.url, title: 'Cà phê sữa đá buổi sáng Sài Gòn', duration: 245, channel: 'Kênh mẫu', license: 'Creative Commons Attribution license (reuse allowed)', isLive: false };
  else {
    const st = ytdlpStatus();
    if (!st.installed) throw Object.assign(httpErr(412, 'chưa cài yt-dlp: bấm "Cài yt-dlp"'), { needYtdlp: true });
    if (!st.ok) throw Object.assign(httpErr(412, `yt-dlp ${st.version} quá cũ (cần ≥ ${YTDLP_MIN}): bấm "Cập nhật yt-dlp"`), { needYtdlp: true });
    let j;
    try { j = await youtubeInfo(yt.url, { signal }); } catch (e) { throw httpErr(e.code === 400 ? 400 : 422, e.code === 400 ? e.message : ytErrorText(e.message)); }
    v = { id: yt.id, url: yt.url, title: j.title, duration: j.duration, channel: j.uploader, license: j.license, isLive: j.isLive };
  }
  v.thumb = `/api/broll/yt/thumb/${yt.id}.jpg`;
  infoCache.set(yt.id, { at: Date.now(), v });
  return v;
}

/** Ảnh nhỏ của video (tải về cache máy, không hotlink — CSP chỉ cho ảnh cùng nguồn). id đã qua regex. */
export async function ytThumb(id) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) throw httpErr(404, 'không có ảnh');
  const dir = path.join(cacheDir(), 'yt'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${id}.jpg`);
  if (fs.existsSync(f)) return f;
  if (ytFixture()) {
    const r = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'mandelbrot=s=320x180', '-frames:v', '1', f], { timeoutMs: 30e3 });
    if (r.code !== 0) throw httpErr(500, 'không tạo được ảnh mẫu');
    return f;
  }
  // vài video không có mqdefault (404): thử hqdefault rồi default — vẫn chỉ i.ytimg.com, dựng từ id
  let last = null;
  for (const name of ['mqdefault', 'hqdefault', 'default']) {
    try { await safeDownload(ytThumbSrc(id, name), f, { hosts: YT_THUMB_HOSTS, accept: /^image\//, maxBytes: 2 * 1024 ** 2, timeoutMs: 20e3 }); return f; }
    catch (e) { last = e; if (!/404/.test(String(e.message))) break; }
  }
  throw last;
}

// ---- việc tải (tối đa 2 cùng lúc, huỷ được) ----------------------------------------------------------------------------
const jobs = new Map();
const running = () => [...jobs.values()].filter((j) => ['info', 'download', 'encode'].includes(j.state)).length;
const pub = (j) => ({ id: j.id, state: j.state, pct: j.pct, error: j.error, item: j.item, from: j.from, to: j.to, title: j.title || null, videoId: j.videoId });
export const ytJob = (id) => { const j = jobs.get(String(id)); return j ? pub(j) : null; };
export function cancelYtJob(id) { const j = jobs.get(String(id)); if (!j) return null; if (!['done', 'error', 'cancelled'].includes(j.state)) { j.ac.abort(); j.state = 'cancelled'; j.error = 'đã huỷ'; } return pub(j); }
function prune() { const lim = Date.now() - 30 * 60e3; for (const [k, j] of jobs) if (j.endedAt && j.endedAt < lim) jobs.delete(k); }

/**
 * Bắt đầu tải 1 đoạn {url, from, to} vào kho. Kiểm link + mốc ngay (lỗi → throw 400), rồi chạy nền. Trả job công khai.
 * runner (kiểm thử): thay yt-dlp — async ({url, from, to, outTpl, signal, onLine}) → {code, err}.
 */
export function startYtJob({ url, from = DEFAULT_SECTION[0], to = DEFAULT_SECTION[1] }, { runner = null } = {}) {
  prune();
  const yt = checkYtLink(url);
  const sec = checkSection(from, to);
  if (running() >= MAX_RUNNING) throw httpErr(429, `đang tải ${MAX_RUNNING} đoạn khác, chờ xong rồi thêm tiếp`);
  const free = freeAt(fs.existsSync(libDir()) ? libDir() : path.dirname(libDir()));
  if (free < MIN_FREE) throw httpErr(507, `ổ đĩa còn ${(free / 1e9).toFixed(1)} GB, cần ≥ ${(MIN_FREE / 1e9).toFixed(0)} GB để tải thêm cảnh`);
  const job = { id: crypto.randomBytes(6).toString('hex'), state: 'info', pct: 2, error: null, item: null, from: sec.from, to: sec.to, videoId: yt.id, ac: new AbortController(), startedAt: Date.now(), endedAt: null };
  jobs.set(job.id, job);
  const timer = setTimeout(() => { if (!job.endedAt) { job.timedOut = true; job.ac.abort(); } }, DL_TIMEOUT);
  (async () => {
    const inc = path.join(libDir(), '.incoming'); fs.mkdirSync(inc, { recursive: true });
    const stem = path.join(inc, `yt-${job.id}`);
    try {
      const info = await ytInfo(yt.url, { signal: job.ac.signal });
      job.title = info.title;
      if (info.isLive) throw httpErr(422, 'video đang phát trực tiếp: chờ phát xong rồi lấy cảnh');
      const s = checkSection(sec.from, sec.to, info.duration);
      job.state = 'download'; job.pct = 5;
      const outTpl = `${stem}.%(ext)s`;
      let file = null;
      const onLine = (l) => {
        const m = /^@yt (\S+) (\S+) (\S+)/.exec(l);
        if (m) { const got = Number(m[1]) || 0; const tot = Number(m[2]) || Number(m[3]) || 0; if (tot) job.pct = Math.max(job.pct, Math.min(80, 5 + Math.round((got / tot) * 75))); return; }
        const f = /^@file (.+)$/.exec(l); if (f) file = f[1].trim();
      };
      const r = runner ? await runner({ url: info.url, from: s.from, to: s.to, outTpl, signal: job.ac.signal, onLine })
        : ytFixture() ? await fixtureRun({ from: s.from, to: s.to, outTpl, signal: job.ac.signal, onLine })
          : await runYtDlp(sectionArgs(info.url, s.from, s.to, outTpl), { signal: job.ac.signal, onLine, timeoutMs: DL_TIMEOUT });
      if (job.ac.signal.aborted) throw httpErr(499, job.timedOut ? 'tải quá 10 phút, đã dừng: thử đoạn ngắn hơn hoặc thử lại sau' : 'đã huỷ');
      if (r.code !== 0) throw httpErr(502, ytErrorText(r.err));
      // file ra: chỉ nhận file trong .incoming mang đúng tiền tố việc này (không tin đường dẫn yt-dlp in ra)
      const mine = fs.readdirSync(inc).filter((x) => x.startsWith(`yt-${job.id}.`) && !x.endsWith('.part')).map((x) => path.join(inc, x));
      file = file && mine.includes(path.resolve(file)) ? path.resolve(file) : mine[0];
      if (!file) throw httpErr(502, 'tải xong nhưng không thấy file video');
      // mã hoá lại: đúng độ dài đoạn, H.264 mp4, không tiếng (b-roll luôn giữ tiếng người nói)
      job.state = 'encode'; job.pct = 85;
      const out = `${stem}.out.mp4`;
      const enc = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-t', (s.to - s.from).toFixed(3), '-an', '-map', '0:v:0',
        '-vf', "scale='min(1920,iw)':-2:flags=lanczos,fps=30,format=yuv420p", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-movflags', '+faststart', out], { timeoutMs: 5 * 60e3 });
      if (enc.code !== 0) throw httpErr(422, 'đoạn tải về hỏng, không mã hoá lại được');
      const source = { type: 'youtube', id: info.id, url: `${info.url}&t=${Math.floor(s.from)}s`, video: info.url, channel: info.channel || null, title: info.title, from: s.from, to: s.to, license: info.license || null };
      job.item = await addToLib(out, `${info.title}.mp4`, { source });
      job.state = 'done'; job.pct = 100;
    } catch (e) {
      if (job.state !== 'cancelled') { job.state = job.ac.signal.aborted && !job.timedOut ? 'cancelled' : 'error'; job.error = job.state === 'cancelled' ? 'đã huỷ' : e.message; }
    } finally {
      clearTimeout(timer); job.endedAt = Date.now();
      try { for (const x of fs.readdirSync(inc)) if (x.startsWith(`yt-${job.id}.`)) fs.rmSync(path.join(inc, x), { force: true }); } catch { /* bỏ qua */ }
    }
  })();
  return pub(job);
}

/** Giả lập yt-dlp: clip lavfi đúng độ dài đoạn (+0,5 s như cắt theo khung khoá thật). */
async function fixtureRun({ from, to, outTpl, signal, onLine }) {
  const f = outTpl.replace('%(ext)s', 'webm').replace(/\.webm$/, '.mp4');
  onLine('@yt 100 1000 0'); await new Promise((r) => setTimeout(r, 300));
  if (signal.aborted) return { code: 1, err: 'aborted' };
  onLine('@yt 600 1000 0');
  const r = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=1280x720:r=30`, '-t', String(to - from + 0.5), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', f], { timeoutMs: 60e3 });
  if (signal.aborted) return { code: 1, err: 'aborted' };
  onLine(`@file ${f}`);
  return { code: r.code, err: r.out };
}

// ---- tìm trên YouTube ngay trong app (yt-dlp đọc trang kết quả, không cần khoá API) ---------------------------------
// Từ khoá chỉ nằm TRONG query string của URL dựng sẵn (encodeURIComponent) → không bao giờ thành cờ yt-dlp; vẫn cắt "-" đầu,
// ký tự điều khiển, giới hạn độ dài. Bộ lọc Creative Commons = tham số sp của trang kết quả YouTube. Ảnh nhỏ: chỉ
// i.ytimg.com dựng lại từ id (không dùng URL yt-dlp trả về), trình duyệt nhận qua /api/broll/yt/thumb/<id>.jpg (CSP img 'self').
export const SEARCH_MAX = 20;
export const KW_MAX = 100;
export const CC_SP = 'EgIwAQ%3D%3D';
const SEARCH_TIMEOUT = 45e3;
const SEARCH_PER_MIN = 12;
const SEARCH_RUNNING = 1;
const ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** Từ khoá gõ vào → chuỗi sạch (bỏ ký tự điều khiển/ẩn, gộp khoảng trắng, bỏ "-" ở đầu, ≤ 100 ký tự). Có thể rỗng. */
export function cleanKeyword(raw) {
  return String(raw ?? '').normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ')
    .replace(/\s+/g, ' ').trim().replace(/^[-\s]+/, '').slice(0, KW_MAX).trim();
}
/** URL trang kết quả YouTube (cc: chỉ video Creative Commons). q phải đã qua cleanKeyword. */
export const searchUrl = (q, { cc = true } = {}) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}${cc ? `&sp=${CC_SP}` : ''}`;
/** Ảnh nhỏ gốc: chỉ i.ytimg.com, dựng lại từ id. */
export const ytThumbSrc = (id, name = 'mqdefault') => (ID_RE.test(String(id)) && ['mqdefault', 'hqdefault', 'default'].includes(name) ? `https://i.ytimg.com/vi/${id}/${name}.jpg` : null);
/** Tham số yt-dlp (mảng) cho 1 lần tìm. */
export function searchArgs(q, { cc = true, max = SEARCH_MAX } = {}) {
  const url = searchUrl(q, { cc });
  if (!q || url.startsWith('-')) throw httpErr(400, 'gõ từ khoá để tìm');
  return ['--flat-playlist', '--dump-single-json', '--playlist-end', String(Math.min(SEARCH_MAX, Math.max(1, max | 0))), '--socket-timeout', '20', url];
}
/** JSON yt-dlp (--flat-playlist) → ≤ 20 video: {id, url, title, channel, duration, thumb, thumbSrc, license}. Bỏ kênh, danh sách, đang phát trực tiếp. */
export function parseSearch(j, { cc = true } = {}) {
  const out = []; const seen = new Set();
  for (const e of Array.isArray(j?.entries) ? j.entries : []) {
    if (!e || typeof e !== 'object' || !ID_RE.test(String(e.id)) || seen.has(e.id)) continue;
    if (e.ie_key && e.ie_key !== 'Youtube') continue;
    if (e.url && !parseYouTubeUrl(String(e.url))) continue;
    if (e.live_status === 'is_live' || e.live_status === 'is_upcoming' || e.live_status === 'post_live') continue;
    seen.add(e.id);
    const d = Number(e.duration);
    out.push({ id: e.id, url: `https://www.youtube.com/watch?v=${e.id}`, title: String(e.title || e.id).slice(0, 200), channel: String(e.channel || e.uploader || '').slice(0, 120),
      duration: Number.isFinite(d) && d > 0 ? Math.round(d) : null, thumb: `/api/broll/yt/thumb/${e.id}.jpg`, thumbSrc: ytThumbSrc(e.id),
      license: cc ? 'Creative Commons' : (e.license ? String(e.license).slice(0, 120) : null) });
    if (out.length >= SEARCH_MAX) break;
  }
  return out;
}
/** Lỗi khi tìm → lời thường (gợi ý cập nhật yt-dlp). */
export function searchErrorText(err) {
  const s = String(err || '');
  if (/getaddrinfo|timed? ?out|connection|network|ssl|errno/i.test(s)) return 'lỗi mạng khi tìm trên YouTube: kiểm tra mạng rồi thử lại';
  return 'chưa tìm được trên YouTube lúc này: thử lại sau, hoặc bấm "Cập nhật yt-dlp"';
}

const searchCache = new Map(); // khoá "cc|từ khoá" → {at, v}
let searchBusy = 0; let searchTimes = [];
/** Kết quả giả lập (LUMREELS_BROLL_FIXTURE): chạy qua parseSearch như thật. */
function fixtureSearch(q, cc) {
  const n = cc ? 8 : 12;
  const entries = Array.from({ length: n }, (_, i) => ({
    _type: 'url', ie_key: 'Youtube', id: i === 0 ? 'aqz-KE-bpKQ' : `fx${String(i).padStart(9, '0')}`, url: `https://www.youtube.com/watch?v=${i === 0 ? 'aqz-KE-bpKQ' : `fx${String(i).padStart(9, '0')}`}`,
    title: `${q} · cảnh mẫu ${i + 1}${i % 3 === 0 ? ' — tên dài để thử xuống dòng khi tiêu đề quá dài trên màn hình nhỏ' : ''}`, channel: i % 2 ? 'Kênh mẫu B' : 'Kênh mẫu A', duration: 30 + i * 47,
  }));
  entries.push({ _type: 'url', ie_key: 'YoutubeTab', id: 'UCxxxxxxxxxxxxxxxxxxxxxx', url: 'https://www.youtube.com/channel/UCxxxxxxxxxxxxxxxxxxxxxx', title: 'kênh (bị bỏ)' });
  return parseSearch({ entries }, { cc });
}

/**
 * Tìm video YouTube theo từ khoá. cc (mặc định true): chỉ video Creative Commons. Cache 10 phút; 1 lượt tìm cùng lúc,
 * ≤ 12 lượt/phút. runner (kiểm thử): async (args) → {code, out, err}. Trả {q, cc, results}.
 */
export async function ytSearch(raw, { cc = true, runner = null, signal } = {}) {
  const q = cleanKeyword(raw);
  if (q.length < 2) throw httpErr(400, 'gõ từ khoá để tìm (ít nhất 2 ký tự)');
  const key = `${cc ? 1 : 0}|${q.toLowerCase()}`;
  const c = searchCache.get(key);
  if (c && Date.now() - c.at < 10 * 60e3) return c.v;
  if (!runner && ytFixture()) { const v = { q, cc, results: fixtureSearch(q, cc) }; searchCache.set(key, { at: Date.now(), v }); return v; }
  if (!runner) {
    const st = ytdlpStatus();
    if (!st.installed) throw Object.assign(httpErr(412, 'chưa cài yt-dlp: bấm "Cài yt-dlp"'), { needYtdlp: true });
    if (!st.ok) throw Object.assign(httpErr(412, `yt-dlp ${st.version} quá cũ (cần ≥ ${YTDLP_MIN}): bấm "Cập nhật yt-dlp"`), { needYtdlp: true });
  }
  const now = Date.now(); searchTimes = searchTimes.filter((x) => now - x < 60e3);
  if (searchBusy >= SEARCH_RUNNING) throw httpErr(429, 'đang tìm, chờ xong rồi tìm tiếp');
  if (searchTimes.length >= SEARCH_PER_MIN) throw httpErr(429, 'tìm nhiều quá, chờ 1 phút rồi thử lại');
  const args = searchArgs(q, { cc });
  searchBusy++; searchTimes.push(now);
  try {
    const r = runner ? await runner(args) : await runYtDlp(args, { signal, timeoutMs: SEARCH_TIMEOUT });
    if (signal?.aborted) throw httpErr(499, 'đã huỷ');
    if (r.code !== 0) throw Object.assign(httpErr(502, searchErrorText(r.err)), { updateHint: true });
    let j; try { j = JSON.parse(String(r.out).trim().split(/\r?\n/).pop()); } catch { throw Object.assign(httpErr(502, searchErrorText('')), { updateHint: true }); }
    const v = { q, cc, results: parseSearch(j, { cc }) };
    searchCache.set(key, { at: Date.now(), v });
    if (searchCache.size > 200) searchCache.delete(searchCache.keys().next().value);
    return v;
  } finally { searchBusy--; }
}
/** (kiểm thử) xoá cache + bộ đếm lượt tìm. */
export function _resetSearch() { searchCache.clear(); searchTimes = []; searchBusy = 0; }
