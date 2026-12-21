// B-roll cho Edit video: kho cảnh của tôi (file người dùng tự quay), chọn chỗ chèn theo lời nói, luật đặt cảnh,
// chuẩn bị clip (cắt/scale/crop theo khung ra) và lớp đè ở bước ghép. Cảnh miễn phí (Pexels/Pixabay) ở broll-stock.mjs.
//
// Kho: <LUMREELS_BROLL_LIB | <gốc repo>/broll-lib>/  (gitignore)
//   <tên>.mp4|.mov|.jpg…   file đã đổi tên an toàn (chữ thường, a-z0-9-, tự sinh từ tên gốc — không nhận đường dẫn)
//   tags.txt               nhãn, tương thích askeditor match.py: "ruong-lua.mp4: ruộng lúa, cánh đồng"
//   .meta.json             {tên: {kind, duration, width, height, size, addedAt, orig}}
//   .thumbs/<tên>.jpg      ảnh nhỏ   ·   .trash/<thời điểm>-<tên>   file đã xoá (không xoá hẳn)
//   .cache/                kết quả tìm cảnh miễn phí (24 giờ), ảnh xem trước, clip mẫu chế độ giả lập
// EDL: edl.broll = [{start, end (GIÂY NGUỒN như mọi mốc khác), file (đường dẫn tuyệt đối), source, word, credit}].
// Bản ra: cảnh phủ toàn khung trên hình người nói, GIỮ tiếng gốc; phụ đề, đồ hoạ, kính mờ vẫn nằm trên (pipeline ghép).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { run } from '../engine/lib.mjs';
import { ROOT } from './env.mjs';
import { timelineOf, toOutputNearest, outputDuration, inKeep, hookDur, OUT } from './edl.mjs';
import { outputToSource } from './graphics.mjs';

export const BROLL_MODES = ['off', 'mine', 'free'];
export const SOURCES = ['mine', 'pexels', 'pixabay'];
export const VIDEO_EXT = new Set(['.mp4', '.mov', '.m4v', '.mkv', '.webm']);
export const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);
export const MAX_LIB_VIDEO = 1024 ** 3; // 1 GB mỗi clip
export const MAX_LIB_IMAGE = 30 * 1024 ** 2;
/** Tên file trong kho (tự sinh): chữ thường, số, gạch; đuôi cho phép. */
export const LIB_NAME_RE = /^[a-z0-9][a-z0-9-]{0,70}\.(mp4|mov|m4v|mkv|webm|jpg|jpeg|png|webp)$/;
/** Tên file cảnh miễn phí đã tải về edits/<id>/broll/. */
export const STOCK_NAME_RE = /^(pexels|pixabay)-\d{1,14}-[0-9a-f]{6}\.mp4$/;
const httpErr = (code, msg) => Object.assign(new Error(msg), { code });
const r2 = (x) => Math.round(x * 100) / 100;

// ---- luật đặt cảnh (mặc định) -------------------------------------------------------------------------------------
export const RULES = Object.freeze({ minLen: 1.5, maxLen: 3.5, minGap: 4, hook: 1.5, maxShare: 0.3, tailPad: 0.3 });
/** Giới hạn chỉnh tay trong Studio (giây bản ra). */
export const MANUAL_LEN = [0.5, 10];

export const libDir = () => path.resolve(process.env.LUMREELS_BROLL_LIB || path.join(ROOT, 'broll-lib'));
const metaFile = () => path.join(libDir(), '.meta.json');
const tagsFile = () => path.join(libDir(), 'tags.txt');
export const thumbOf = (name) => path.join(libDir(), '.thumbs', name.replace(/\.[^.]+$/, '') + '.jpg');
export const cacheDir = () => path.join(libDir(), '.cache');
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
function writeJsonAtomic(f, data) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, f);
}

// ---- chữ: chuẩn hoá, bỏ dấu, từ đệm -------------------------------------------------------------------------------
export const norm = (w) => String(w).toLowerCase().normalize('NFC').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
export const fold = (w) => norm(w).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
const ascii = (s) => /^[\x00-\x7f]*$/.test(s);
// chữ trong tên file không nói gì về hình (máy ảnh, điện thoại, phần mềm) — như match.py _CAMERA
const CAMERA = new Set(`img dsc dscf dscn dji mvi mov pxl vid video videos gopr gp clip clips broll roll final edit edited copy export
untitled new raw take shot cam camera iphone android photo pic image hdr sdr lut graded proxy screen recording footage stock version
screenshot screenshots snapshot capture photos pics images picture pictures scan scanned download downloaded file unnamed mp4 jpg png
whatsapp cleanshot snapchat telegram messenger zalo facebook fb tiktok capcut
official fps hd uhd fhd 4k 8k 1080p 720p full trailer teaser review vlog episode ep part youtube shorts reels free download`.split(/\s+/));
const STOP_EN = new Set('a an the and or of in on at to for with from by into my your our their his her its this that these those is are was were be been it i we you they me us them'.split(' '));
// từ chức năng / đại từ / từ đệm tiếng Việt: không bao giờ là "vật được nhắc tới"
const STOP_VI = new Set(`và là của có không được cho này đó thì mà với các những một cái con chiếc để khi nếu như rồi cũng đã đang sẽ bị ra vào lên xuống ở tại từ trong ngoài
trên dưới về nhé nha ạ à ừ ờ ờm ừm ơ hừm thế vậy nào gì ai đâu sao bạn mình tôi tao mày anh chị em nó họ chúng ta ok oke okay rất lắm quá hơn nhất nhiều ít
thôi luôn đi làm nói biết muốn cần phải nên hay hoặc nhưng vì do bởi theo đến tới lại còn chỉ đều hết nữa vẫn chưa đây kia ấy thật thực sự chính
việc điều cách lúc giờ ngày tháng năm lần mọi mỗi tất cả cả người ta chúng tôi mình ơi nhỉ nhá đấy đó kìa vâng dạ có thể thể sau trước giữa
xem thấy nghĩ coi bảo rằng là gọi đúng sai được rồi luôn nữa ấy thế này thế kia bao giờ hôm nay mai qua
đằng hẳn chứ kiểu quái chuyện đợi lắm hãy cứ vừa mới sắp nhé đợt hồi khoảng cỡ tầm bên phía chừng`.split(/\s+/));
// cụm 2 tiếng trừu tượng / chức năng: bỏ CẢ cụm (không tách lẻ "cấp" khỏi "nâng cấp" — tách lẻ sẽ cắt nhầm "nhà cung | cấp")
const STOP_PAIRS = new Set(['nhu cầu', 'vấn đề', 'ăn thua', 'nâng cấp', 'trực tiếp', 'ảnh hưởng', 'nguyên nhân', 'đặc biệt', 'ví dụ',
  'xảy ra', 'tình hình', 'thông tin', 'lý do', 'kết quả', 'quan trọng', 'thực tế', 'hiện tại', 'thời điểm', 'cơ bản']);
const HESIT = new Set(['um', 'umm', 'uh', 'uhh', 'erm', 'er', 'hmm', 'hm', 'mm', 'mhm', 'ờ', 'ờm', 'ừm', 'ơ', 'hừm', 'à', 'ừ']);
export const isStop = (w) => { const k = norm(w); return !k || STOP_VI.has(k) || STOP_EN.has(k) || HESIT.has(k) || /^\d+$/.test(k); };

/** Tên an toàn (a-z0-9-) từ tên gốc, giữ chữ có nghĩa (bỏ dấu). Không bao giờ chứa đường dẫn. */
export function slugName(orig) {
  const base = path.basename(String(orig || '')).replace(/\.[^.]*$/, '');
  const ext = path.extname(String(orig || '')).toLowerCase();
  const s = base.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return `${s || 'canh'}${ext}`;
}

/** Âm tiết tiếng Việt (viết có dấu, hoặc không dấu nhưng đúng dạng phụ âm đầu + vần): "tinh", "linh", "cà". */
const VI_SYL = /^(ngh|ng|nh|ch|gh|gi|kh|ph|qu|th|tr|[bcdghklmnpqrstvx])?[aeiouy]{1,3}(ch|ng|nh|[cmnpt])?$/;
export const isViSyllable = (w) => { const k = norm(w); return !!k && (!ascii(k) || VI_SYL.test(fold(k))); };

/**
 * Nhãn gợi ý từ tên file gốc (bỏ tên kiểu IMG_1234, chữ của máy ảnh/app, số). Giữ CỤM, không tách tiếng Việt thành từng chữ:
 * "Cà phê sữa đá.mp4" → "cà phê sữa đá", "cà phê", "sữa đá"; "IMG_2041 card VGA.mov" → "card vga", "card", "vga".
 * Chữ tiếng Việt đứng 1 mình không thành nhãn ("cà" sẽ khớp nhầm "cà chua"); chữ tiếng Anh / viết tắt thì được.
 */
export function suggestTags(orig) {
  const stem = path.basename(String(orig || '')).replace(/\.[^.]*$/, '')
    .replace(/(whatsapp|cleanshot|screenshot|snapchat|telegram|messenger|zalo)/gi, ' ')
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2');
  const toks = [];
  for (const tok of stem.split(/[^\p{L}]+/u)) {
    const k = norm(tok);
    if ([...k].length < 2 || CAMERA.has(fold(k)) || isStop(k)) continue;
    toks.push({ k, vi: isViSyllable(k) && !/^[A-Z]{2,6}$/.test(tok) });
  }
  const out = [];
  const add = (t) => { if (t && !out.includes(t)) out.push(t); };
  if (toks.length >= 2 && toks.length <= 6) add(toks.map((t) => t.k).join(' '));
  else if (toks.length > 6) add(toks.slice(0, toks[0].vi ? 4 : 3).map((t) => t.k).join(' ')); // tên dài (tiêu đề video): 3 chữ đầu thường là chủ đề
  // cụm tiếng Việt: ghép từng đôi âm tiết liền nhau (từ ghép 2 tiếng là phổ biến nhất); chữ tiếng Anh / viết tắt: giữ riêng
  for (let i = 0; i < toks.length;) {
    if (!toks[i].vi) { add(toks[i].k); i++; continue; }
    let j = i; while (j < toks.length && toks[j].vi) j++;
    if (j - i >= 2) for (let a = i; a + 1 < j; a += 2) add(`${toks[a].k} ${toks[a + 1].k}`);
    i = j;
  }
  return out.slice(0, 8);
}

// ---- kho: tags.txt + .meta.json -------------------------------------------------------------------------------------
/** tags.txt → {tên(thường): [nhãn…]} (dòng # là ghi chú; "tên: a, b" hoặc "tên = a; b"). */
export function readTags() {
  let text = '';
  try { text = fs.readFileSync(tagsFile(), 'utf8'); } catch { return {}; }
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(.+?)\s*[:=]\s*(.*)$/.exec(line);
    if (!m) continue;
    const tags = m[2].split(/[,;]/).map((x) => x.trim().toLowerCase().normalize('NFC')).filter(Boolean);
    out[m[1].trim().replace(/^["']|["']$/g, '').toLowerCase()] = [...new Set(tags)].slice(0, 20);
  }
  return out;
}
function writeTags(all) {
  const lines = ['# Nhãn cảnh của tôi (LumReels): "tên file: nhãn, nhãn". Sửa trong app hoặc sửa tay file này.'];
  for (const [name, tags] of Object.entries(all).sort(([a], [b]) => a.localeCompare(b))) if (tags.length) lines.push(`${name}: ${tags.join(', ')}`);
  fs.mkdirSync(libDir(), { recursive: true });
  const tmp = `${tagsFile()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, lines.join('\n') + '\n');
  fs.renameSync(tmp, tagsFile());
}
const readMeta = () => readJson(metaFile(), {}) || {};

/** Danh sách kho (mới thêm trước). */
export function listLib() {
  const dir = libDir();
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => LIB_NAME_RE.test(f) && fs.statSync(path.join(dir, f)).isFile()); } catch { return []; }
  const meta = readMeta(); const tags = readTags();
  return files.map((name) => {
    const m = meta[name] || {};
    const st = fs.statSync(path.join(dir, name));
    const ext = path.extname(name);
    return {
      name, kind: IMAGE_EXT.has(ext) ? 'image' : 'video', duration: m.duration ?? null, width: m.width ?? null, height: m.height ?? null,
      size: st.size, addedAt: m.addedAt || st.mtime.toISOString(), orig: m.orig || name, source: m.source || null,
      tags: tags[name] || tags[name.replace(/\.[^.]+$/, '')] || [],
      url: `/broll-lib/files/${name}?v=${Math.round(st.mtimeMs)}`,
      thumb: fs.existsSync(thumbOf(name)) ? `/broll-lib/thumbs/${name.replace(/\.[^.]+$/, '')}.jpg?v=${Math.round(st.mtimeMs)}` : null,
    };
  }).sort((a, b) => String(b.addedAt).localeCompare(String(a.addedAt)));
}
export const libCount = () => { try { return fs.readdirSync(libDir()).filter((f) => LIB_NAME_RE.test(f)).length; } catch { return 0; } };

/** Đường dẫn file trong kho theo tên (kiểm tên bằng regex, không nhận đường dẫn); không có → throw 404. */
export function libFile(name) {
  if (!LIB_NAME_RE.test(String(name))) throw httpErr(400, 'tên cảnh không hợp lệ');
  const f = path.join(libDir(), name);
  if (!fs.existsSync(f)) throw httpErr(404, 'không thấy cảnh ' + name + ' trong kho');
  return f;
}

/** ffprobe 1 file ảnh/video: {kind, duration, width, height}. ext: đuôi thật (file tạm .part). Hỏng / không có hình → throw 422. */
export async function probeMedia(file, ext = path.extname(file).toLowerCase()) {
  const r = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', file], { timeoutMs: 30000 });
  let j = null; try { j = JSON.parse(r.out); } catch { /* bỏ qua */ }
  const v = j?.streams?.find((s) => s.codec_type === 'video');
  if (!v || !(v.width > 0) || !(v.height > 0)) throw httpErr(422, 'file không có hình hoặc bị hỏng');
  const kind = IMAGE_EXT.has(ext) ? 'image' : 'video';
  const duration = kind === 'video' ? Number(j.format?.duration) : null;
  if (kind === 'video' && !(duration > 0.2)) throw httpErr(422, 'clip quá ngắn hoặc hỏng (dưới 0,2 giây)');
  return { kind, duration: kind === 'video' ? +duration.toFixed(2) : null, width: v.width, height: v.height };
}

/** Ảnh nhỏ 320 px (khung ở 1/3 clip, tối đa giây 1). */
export async function makeThumb(file, out, duration = null) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const ss = duration ? Math.min(1, duration / 3) : 0;
  const r = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...(ss ? ['-ss', ss.toFixed(2)] : []), '-i', file, '-frames:v', '1', '-vf', 'scale=320:-2', '-q:v', '4', out], { timeoutMs: 60000 });
  if (r.code !== 0) throw new Error('không tạo được ảnh nhỏ: ' + r.out.trim().split(/\r?\n/).pop());
  return out;
}

/** Chuyển 1 file đã tải lên (tmp) vào kho: kiểm đuôi, dung lượng, ffprobe; đặt tên an toàn; nhãn gợi ý; ảnh nhỏ. */
export async function addToLib(tmp, origName, { source = null } = {}) {
  const ext = path.extname(String(origName || '')).toLowerCase();
  if (!VIDEO_EXT.has(ext) && !IMAGE_EXT.has(ext)) throw httpErr(415, `định dạng ${ext || '?'} chưa hỗ trợ (video mp4/mov/mkv/webm hoặc ảnh jpg/png/webp)`);
  const size = fs.statSync(tmp).size;
  if (size > (IMAGE_EXT.has(ext) ? MAX_LIB_IMAGE : MAX_LIB_VIDEO)) throw httpErr(413, `file ${path.basename(origName)} quá lớn`);
  const info = await probeMedia(tmp, ext);
  const dir = libDir(); fs.mkdirSync(dir, { recursive: true });
  let name = slugName(origName);
  const stem = name.replace(/\.[^.]+$/, '');
  // tên đã dùng (kể cả file đã vào thùng rác) không dùng lại: bản dựng cũ trỏ tới tên đó không bị đổi cảnh ngầm
  const trashed = new Set(); try { for (const f of fs.readdirSync(path.join(dir, '.trash'))) { const m = /^\d{4}-\d\d-\d\dT[\d-]+Z-(.+)$/.exec(f); if (m) trashed.add(m[1]); } } catch { /* chưa có thùng rác */ }
  const taken = (n) => fs.existsSync(path.join(dir, n)) || trashed.has(n);
  for (let n = 2; taken(name); n++) name = `${stem.slice(0, 56)}-${n}${ext === '.jpeg' ? '.jpeg' : ext}`;
  fs.renameSync(tmp, path.join(dir, name));
  try { await makeThumb(path.join(dir, name), thumbOf(name), info.duration); } catch { /* không có ảnh nhỏ: vẫn dùng được */ }
  const meta = readMeta(); meta[name] = { ...info, size, addedAt: new Date().toISOString(), orig: path.basename(String(origName)).slice(0, 120), ...(source ? { source } : {}) };
  writeJsonAtomic(metaFile(), meta);
  const tags = suggestTags(origName);
  if (tags.length) { const all = readTags(); all[name] = tags; writeTags(all); }
  return listLib().find((x) => x.name === name);
}

/** Đặt nhãn (thay toàn bộ) cho 1 cảnh. */
export function setTags(name, tags) {
  libFile(name);
  const list = [...new Set((Array.isArray(tags) ? tags : []).map((x) => String(x).trim().toLowerCase().normalize('NFC').replace(/[,;:=\r\n#]/g, ' ').replace(/\s+/g, ' ').trim()).filter((x) => x && x.length <= 40))].slice(0, 20);
  const all = readTags(); all[name] = list; if (!list.length) delete all[name];
  writeTags(all);
  return list;
}

/** Xoá vào thùng rác (.trash/<thời điểm>-<tên>), không xoá hẳn. Nhãn giữ trong .trash/tags-<…>.json để khôi phục tay. */
export function trashLib(name) {
  const f = libFile(name);
  const trash = path.join(libDir(), '.trash'); fs.mkdirSync(trash, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.renameSync(f, path.join(trash, `${stamp}-${name}`));
  const all = readTags(); const tags = all[name] || [];
  if (tags.length) { fs.writeFileSync(path.join(trash, `${stamp}-${name}.tags.json`), JSON.stringify({ name, tags })); delete all[name]; writeTags(all); }
  try { fs.rmSync(thumbOf(name), { force: true }); } catch { /* bỏ qua */ }
  const meta = readMeta(); delete meta[name]; writeJsonAtomic(metaFile(), meta);
  return true;
}

/** Dọn thùng rác: xoá hẳn file nằm trong .trash quá maxDays ngày (gọi lúc server khởi động). Trả số file đã xoá. */
export function sweepTrash(maxDays = 30) {
  const trash = path.join(libDir(), '.trash'); let n = 0;
  let files = []; try { files = fs.readdirSync(trash); } catch { return 0; }
  const limit = Date.now() - maxDays * 86400e3;
  for (const f of files) {
    const fp = path.join(trash, f);
    try { const st = fs.lstatSync(fp); if (st.isFile() && st.mtimeMs < limit) { fs.rmSync(fp, { force: true }); n++; } } catch { /* bỏ qua */ }
  }
  return n;
}

// ---- khớp nhãn với lời nói -------------------------------------------------------------------------------------------
/** Cụm nhãn khớp chuỗi chữ bắt đầu ở k? Nhãn có dấu: so đúng dấu; nhãn không dấu (từ tên file): so bỏ dấu. */
const PUNCT_END = /[.,!?;:…)\]"”»]$/u;
/** 2 chữ liền nhau là 1 mạch (không có dấu câu / khoảng lặng giữa)? */
const joined = (a, b) => !!a && !!b && !PUNCT_END.test(String(a.w).trim()) && !/^[("“«]/u.test(String(b.w).trim())
  && !(Number.isFinite(a.end) && Number.isFinite(b.start) && b.start - a.end > 0.35);
function phraseAt(words, k, tag) {
  const toks = tag.split(/\s+/).map(norm).filter((x) => x && !STOP_EN.has(x));
  if (!toks.length || k + toks.length > words.length) return 0;
  for (let j = 0; j < toks.length; j++) {
    const w = norm(words[k + j].w);
    if (ascii(toks[j]) ? fold(w) !== toks[j] && fold(w) !== toks[j].replace(/s$/, '') : w !== toks[j]) return 0;
    if (j < toks.length - 1 && !joined(words[k + j], words[k + j + 1])) return 0; // cụm không vắt qua dấu câu
  }
  // ranh giới từ: nhãn 1 âm tiết tiếng Việt ("cà") không khớp khi là phần của từ ghép ("cà chua"): chữ liền sau là chữ nội dung
  if (toks.length === 1 && isViSyllable(toks[0])) {
    const nx = words[k + 1];
    if (nx && joined(words[k], nx) && !isStop(nx.w)) return 0; // từ ghép tiếng Việt: tiếng chính đứng trước ("cà chua")
  }
  return toks.length;
}
/** Chữ gắn với cảnh: nối các chữ, bỏ dấu câu ở đầu/cuối. */
export const spotWord = (ws) => ws.map((w) => String(w.w).trim()).join(' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
/** Chỗ nói trúng nhãn của cảnh trong kho: [{from, to, name, tag}] (from/to: chỉ số trong words). */
export function libraryHits(words, lib) {
  const hits = [];
  for (const it of lib) {
    const tags = [...it.tags, ...(it.tags.length ? [] : suggestTags(it.orig || it.name))];
    for (let k = 0; k < words.length; k++) {
      for (const tg of tags) {
        const n = phraseAt(words, k, tg);
        if (n && !isStop(words[k].w)) { hits.push({ from: k, to: k + n - 1, name: it.name, tag: tg }); break; }
      }
    }
  }
  return hits;
}
/** Cảnh trong kho hợp với 1 chữ/cụm (cho "Đổi cảnh"): khớp nhãn với chữ hoặc truy vấn tiếng Anh. */
export function libraryFor(text, lib, query = '') {
  const ws = String(text || '').split(/\s+/).filter(Boolean).map((w) => ({ w }));
  const qs = String(query || '').split(/\s+/).filter(Boolean).map((w) => ({ w }));
  const score = (it) => { let s = 0; for (const tg of it.tags) for (const arr of [ws, qs]) for (let k = 0; k < arr.length; k++) s += phraseAt(arr, k, tg) * 2; return s; };
  return lib.map((it) => ({ it, s: score(it) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.it);
}

// ---- chọn chỗ theo luật (khi LLM lỗi / tắt) — ý từ match.py: bỏ từ đệm, từ bị nói lại ---------------------------------
/** Chữ bị nói lại ngay sau (trong 3 s) → lần đầu là nói hỏng, không đặt cảnh lên nó. */
export function retaken(words) {
  const bad = new Set();
  for (let k = 0; k < words.length; k++) {
    const key = norm(words[k].w); if (!key || isStop(key)) continue;
    for (let j = k + 1; j < words.length && words[j].start - words[k].start < 3; j++) if (norm(words[j].w) === key) { bad.add(k); break; }
  }
  return bad;
}
/**
 * Cụm danh từ đoán theo luật: lấy TRỌN 1 mạch chữ nội dung liền nhau (giữa 2 từ chức năng / dấu câu / khoảng lặng),
 * không cắt giữa từ ghép ("ảnh hưởng trực|tiếp"): mạch 2–4 chữ thì lấy cả mạch, dài hơn (cả mệnh đề) thì bỏ.
 * 1 chữ đứng riêng chỉ lấy khi là viết tắt (VGA, PC) hoặc chữ tiếng Anh dài.
 */
export function ruleSpots(words) {
  const bad = retaken(words); const out = [];
  const pair = new Set();
  for (let i = 0; i + 1 < words.length; i++) if (STOP_PAIRS.has(`${norm(words[i].w)} ${norm(words[i + 1].w)}`) && joined(words[i], words[i + 1])) { pair.add(i); pair.add(i + 1); }
  const content = (i) => !isStop(words[i].w) && !pair.has(i);
  for (let k = 0; k < words.length; k++) {
    if (!content(k)) continue;
    let j = k;
    while (j + 1 < words.length && content(j + 1) && joined(words[j], words[j + 1])) j++;
    const n = j - k + 1; const from = k; k = j;
    if (n > 4) continue;
    if (words.slice(from, j + 1).some((_, i) => bad.has(from + i))) continue; // có chữ nói hỏng / nói lại: bỏ cả mạch, không cắt giữa
    const raw = String(words[from].w).replace(/[^\p{L}\p{N}]/gu, '');
    const acr = n === 1 && /^[A-Z0-9]{2,6}$/.test(raw) && /[A-Z]/.test(raw);
    if (n === 1 && !acr && (isViSyllable(raw) || [...raw].length < 5)) continue;
    const text = words.slice(from, j + 1).map((w) => norm(w.w)).join(' ');
    out.push({ from, to: j, text, query: text, score: (acr ? 1.5 : 0) + Math.min(n, 3) + [...text].length / 20 });
  }
  return out;
}

/** Prompt cho LLM: chọn chỗ đáng chèn cảnh + truy vấn tiếng Anh ngắn. */
export function spotPrompt(words, { max, tags = [] }) {
  const list = words.map((w, k) => `${k}:${w.w}`).join(' ');
  return `Bạn là biên tập viên video ngắn. Dưới đây là lời nói (chỉ số:chữ) của 1 video người nói trước máy.
Chọn tối đa ${max} chỗ đáng chèn cảnh minh hoạ (b-roll): chỗ nhắc tới DANH TỪ CỤ THỂ nhìn thấy được (đồ vật, địa điểm, con vật, món ăn, phương tiện, hoạt động cụ thể).
Không chọn: từ đệm, đại từ, khái niệm trừu tượng, câu đầu video, chữ bị nói lại (nói hỏng rồi nói lại).
Mỗi chỗ trả: from/to = chỉ số chữ đầu/cuối của cụm, query = truy vấn TIẾNG ANH ngắn 1–3 từ để tìm video stock (vd "rice field", "coffee cup").
${tags.length ? `Người dùng có sẵn cảnh với các nhãn: ${tags.slice(0, 80).join(', ')}. Ưu tiên chỗ khớp các nhãn này.\n` : ''}Chỉ trả JSON: {"spots":[{"from":0,"to":1,"query":"..."}]}
Lời nói: ${list}`;
}
/** Đọc JSON LLM → [{from, to, query}] hợp lệ. */
export function parseSpots(text, n) {
  const m = /\{[\s\S]*\}/.exec(String(text || ''));
  if (!m) return [];
  let j; try { j = JSON.parse(m[0]); } catch { return []; }
  const out = [];
  for (const s of Array.isArray(j?.spots) ? j.spots : []) {
    const from = Number(s?.from); const to = Number(s?.to ?? s?.from);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to >= n || to - from > 5) continue;
    const query = String(s?.query || '').replace(/[^\p{L}\p{N} -]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    out.push({ from, to, query });
  }
  return out;
}

// ---- luật đặt (giây bản ra) ------------------------------------------------------------------------------------------
/** Khoảng bản ra không chèn: zoom (nhấn mạnh), đồ hoạ lớn, trích dẫn, chữ móc. */
export function avoidSpans(edl) {
  const tl = timelineOf(edl); const out = [];
  for (const z of edl.zooms || []) { const a = toOutputNearest(tl, z.at); out.push([a, a + z.dur]); }
  for (const g of edl.graphics || []) {
    if (['sticker', 'price_tag'].includes(g.type) && !(g.box && g.box.w * g.box.h > 0.25 * OUT.width * OUT.height)) continue;
    out.push([toOutputNearest(tl, g.start), toOutputNearest(tl, g.end)]);
  }
  if (edl.quote) out.push([toOutputNearest(tl, edl.quote.start), toOutputNearest(tl, edl.quote.end)]);
  if (edl.hookText) out.push([0, edl.hookText.until]);
  return out;
}
/**
 * Đặt cảnh: cands [{a (giây bản ra chữ đầu), b (giây bản ra chữ cuối), score, …}] → [{start, end, …}] (giây bản ra).
 * Luật: dài minLen–maxLen, cách nhau ≥ minGap, không trong hook đầu, tổng ≤ maxShare × thời lượng, không đè avoid.
 */
export function placeBroll(cands, { duration, avoid = [], hookEnd = 0, taken = [], rules = RULES } = {}) {
  const R = { ...RULES, ...rules };
  const t0 = Math.max(R.hook, hookEnd);
  const budget = R.maxShare * duration;
  const chosen = taken.map((x) => ({ ...x, fixed: true }));
  let used = chosen.reduce((s, x) => s + (x.end - x.start), 0);
  const clash = (a, b) => avoid.some(([x, y]) => a < y - 1e-3 && x < b - 1e-3)
    || chosen.some((c) => a < c.end + R.minGap - 1e-3 && c.start < b + R.minGap - 1e-3);
  const order = [...cands].sort((p, q) => (q.score || 0) - (p.score || 0) || p.a - q.a);
  for (const c of order) {
    // chỗ bắt đầu: ngay trước chữ; vướng zoom/đồ hoạ thì thử lùi ra sau khoảng cấm (≤ 0,6 s sau chữ) và cắt ngắn trước khoảng sau
    const s0 = Math.max(t0, c.a - 0.15);
    const starts = [s0, ...avoid.map(([, y]) => y + 0.02).filter((y) => y > s0 && y <= c.a + 0.6)].map(r2);
    for (const start of starts) {
      if (start > c.a + 0.6) continue; // chữ nằm trong hook / quá xa chữ
      let len = Math.min(R.maxLen, Math.max(R.minLen, c.b - c.a + 1.2));
      len = Math.min(len, duration - R.tailPad - start);
      const nextAv = avoid.reduce((m, [x]) => (x > start + 1e-3 && x < m ? x : m), Infinity);
      if (start + len > nextAv - 0.02) len = nextAv - 0.02 - start;
      if (len < R.minLen - 1e-6) continue;
      if (used + len > budget + 1e-6) { len = budget - used; if (len < R.minLen - 1e-6) continue; }
      const end = r2(start + len);
      if (clash(start, end)) continue;
      chosen.push({ ...c, start, end }); used += end - start;
      break;
    }
  }
  return chosen.filter((x) => !x.fixed).sort((p, q) => p.start - q.start);
}

// ---- EDL: danh sách b-roll -----------------------------------------------------------------------------------------
/** Đổi đoạn bản ra [a, b] → mục EDL (giây nguồn). */
export function toEdlItem(edl, a, b, rest) {
  const tl = timelineOf(edl);
  return { start: +outputToSource(tl, a).toFixed(3), end: +outputToSource(tl, b).toFixed(3), ...rest };
}
/** Khoảng bản ra của 1 mục: chỉ lấy mốc đầu (giây nguồn) rồi cộng độ dài bản ra (đoạn qua vết cắt vẫn liền một khối). */
export function outSpan(edl, it, tl = timelineOf(edl)) {
  const a = toOutputNearest(tl, it.start); const b = toOutputNearest(tl, it.end);
  return [a, Math.max(a, b)];
}
/**
 * Lọc danh sách b-roll (state / chỉnh tay) cho EDL hiện tại: bỏ mục mà đầu rơi vào đoạn bỏ, file đã mất, quá ngắn, đè
 * mục trước. Trả {list, warnings}.
 */
export function fitBroll(edl, list) {
  const tl = timelineOf(edl); const out = []; const warnings = []; let last = -1;
  for (const it of [...(list || [])].sort((p, q) => p.start - q.start)) {
    if (!inKeep(tl, it.start)) { warnings.push(`b-roll "${it.word || path.basename(it.file)}" rơi vào đoạn bị bỏ, không chèn`); continue; }
    if (!fs.existsSync(it.file)) { warnings.push(`b-roll ${path.basename(it.file)} không còn file (đã xoá khỏi kho?), không chèn`); continue; }
    const [a, b] = outSpan(edl, it, tl);
    if (b - a < 0.3) continue;
    if (a < last - 1e-3) { warnings.push(`b-roll ở ${a.toFixed(1)} s đè cảnh trước, bỏ`); continue; }
    out.push({ start: it.start, end: it.end, file: it.file, source: it.source, word: String(it.word || '').slice(0, 80), credit: it.credit || null });
    last = b;
  }
  return { list: out, warnings };
}

/** Lời ghi nguồn cho mục cảnh miễn phí (đọc file .json cạnh clip). */
export function creditOf(file) {
  const j = readJson(file.replace(/\.[^.]+$/, '.json'));
  if (!j) return null;
  const s = (x, n = 300) => (typeof x === 'string' ? x.slice(0, n) : null);
  return { id: String(j.id ?? ''), author: s(j.author, 120), authorUrl: s(j.authorUrl), page: s(j.pageUrl), license: s(j.license, 120) };
}

/** Giải tên (từ Studio / API) → đường dẫn tuyệt đối, chỉ trong kho hoặc edits/<id>/broll/. */
export function resolveBrollFile(dir, source, name) {
  if (!SOURCES.includes(source)) throw httpErr(400, 'nguồn b-roll không hợp lệ');
  if (source === 'mine') return libFile(name);
  if (!STOCK_NAME_RE.test(String(name)) || !String(name).startsWith(source + '-')) throw httpErr(400, 'tên cảnh tải về không hợp lệ');
  const f = path.join(dir, 'broll', name);
  if (!fs.existsSync(f)) throw httpErr(404, 'chưa tải cảnh ' + name);
  return f;
}

/** Cho Studio: mục EDL → {start, end (giây bản ra), source, file (tên), word, credit, url, thumb, kind}. */
export function brollView(edl, id, dir) {
  const tl = timelineOf(edl); const lib = libDir();
  return (edl.broll || []).map((it) => {
    const [a, b] = outSpan(edl, it, tl);
    const name = path.basename(it.file);
    const mine = it.source === 'mine' && path.dirname(path.resolve(it.file)) === lib;
    const stock = it.source !== 'mine' && path.dirname(path.resolve(it.file)) === path.join(dir, 'broll');
    let st = null; try { st = fs.statSync(it.file); } catch { /* mất file */ }
    const v = st ? `?v=${Math.round(st.mtimeMs)}` : '';
    const kind = IMAGE_EXT.has(path.extname(name).toLowerCase()) ? 'image' : 'video';
    return {
      start: r2(a), end: r2(b), source: it.source, file: name, word: it.word || '', credit: it.credit || null, kind, missing: !st,
      url: mine ? `/broll-lib/files/${name}${v}` : stock ? `/edits/${id}/broll/${name}${v}` : null,
      thumb: mine ? (fs.existsSync(thumbOf(name)) ? `/broll-lib/thumbs/${name.replace(/\.[^.]+$/, '')}.jpg${v}` : null)
        : stock && fs.existsSync(it.file.replace(/\.mp4$/, '.jpg')) ? `/edits/${id}/broll/${name.replace(/\.mp4$/, '.jpg')}${v}` : null,
    };
  });
}

// ---- lên kế hoạch khi dựng --------------------------------------------------------------------------------------------
/**
 * Chọn chỗ + cảnh cho 1 bản dựng. mode: 'mine' | 'free'. words = edl.captions.words (giây nguồn, chỉ chữ được giữ).
 * llm(prompt) → chuỗi (tuỳ chọn; lỗi → luật). stock: {available(), pick(query, {orientation}) → {file, credit, source}} (tuỳ chọn).
 * Trả {items (mục EDL), spots, warnings, engine}.
 */
/** Chỗ ứng viên (giây bản ra) từ nhãn kho + LLM/luật. Trả {cands, engine, warnings, duration, max, lib}. */
export async function brollCandidates(edl, { llm = null, lib = listLib() } = {}) {
  const warnings = [];
  const words = (edl.captions?.words || []).filter((w) => w && Number.isFinite(w.start));
  const tl = timelineOf(edl); const duration = outputDuration(tl);
  const max = Math.max(1, Math.min(12, Math.floor(duration / 6)));
  if (!words.length || duration < 6) return { cands: [], engine: null, warnings: ['video quá ngắn / không có lời: không chèn b-roll'], duration, max, lib };
  const outOf = (k) => toOutputNearest(tl, words[k].start); const endOf = (k) => toOutputNearest(tl, words[k].end);
  // 1. chỗ khớp nhãn kho (chắc nhất: người dùng tự đặt tên/nhãn)
  const hits = libraryHits(words, lib);
  // 2. chỗ LLM chọn (có truy vấn tiếng Anh); lỗi → luật
  let picks = []; let engine = 'rules';
  if (llm) {
    try {
      const tags = [...new Set(lib.flatMap((x) => x.tags))];
      picks = parseSpots(await llm(spotPrompt(words, { max: max * 2, tags })), words.length);
      if (picks.length) engine = 'llm'; else warnings.push('LLM không chọn được chỗ chèn b-roll: dùng luật đơn giản');
    } catch (e) { warnings.push(`LLM chọn chỗ b-roll lỗi (${String(e.message).slice(0, 80)}): dùng luật đơn giản`); }
  }
  if (!picks.length) picks = ruleSpots(words).map((s) => ({ from: s.from, to: s.to, query: s.query, score: s.score, rule: true }));
  const bad = retaken(words);
  const cands = [];
  // lang: ngôn ngữ của từ khoá tìm cảnh miễn phí (LLM dịch sang tiếng Anh; luật / nhãn giữ tiếng Việt → Pexels vi-VN, Pixabay vi)
  const langOf = (q) => (/[^\x00-\x7f]/.test(q) || q.split(/\s+/).some((w) => isViSyllable(w) && w.length > 1) ? 'vi' : 'en');
  for (const h of hits) if (!bad.has(h.from)) cands.push({ a: outOf(h.from), b: endOf(h.to), from: h.from, to: h.to, word: spotWord(words.slice(h.from, h.to + 1)), query: h.tag, lang: langOf(h.tag), mine: h.name, score: 10 + (h.to - h.from) });
  for (const p of picks) {
    if (bad.has(p.from)) continue;
    const word = spotWord(words.slice(p.from, p.to + 1));
    if (!word) continue;
    const m = libraryFor(word, lib, p.query)[0];
    const query = p.query || norm(word);
    cands.push({ a: outOf(p.from), b: endOf(p.to), from: p.from, to: p.to, word, query, lang: p.rule ? 'vi' : langOf(query), mine: m?.name || null, score: (m ? 8 : 4) + (p.score || 0) / 10, rule: !!p.rule });
  }
  return { cands, engine, warnings, duration, max, lib };
}

/** Gợi ý chỗ cho nút "Tìm b-roll": đặt theo luật, né cảnh đã có. Trả {spots: [{start, end, word, query, mine: [tên…]}], engine, warnings}. */
export async function suggestSpots(edl, { llm = null, taken: cur = null } = {}) {
  const c = await brollCandidates(edl, { llm });
  const tl = timelineOf(edl);
  // cur: b-roll đang có trong Studio (giây bản ra, chưa xuất bản) — ưu tiên hơn edl.broll trên đĩa
  const taken = Array.isArray(cur) ? cur.map((x) => ({ start: x.start, end: x.end }))
    : (edl.broll || []).map((it) => { const [start, end] = outSpan(edl, it, tl); return { start, end }; });
  // 1 chỗ cho mỗi cụm chữ (lời nhắc lại "RAM … RAM" không ra 2 gợi ý giống nhau): giữ chỗ điểm cao nhất
  const seenW = new Set();
  const uniq = [...c.cands].sort((p, q) => (q.score || 0) - (p.score || 0) || p.a - q.a).filter((x) => { const k = fold(x.word); if (seenW.has(k)) return false; seenW.add(k); return true; });
  const placed = placeBroll(uniq, { duration: c.duration, avoid: avoidSpans(edl), hookEnd: hookDur(tl), taken }).slice(0, c.max);
  const spots = placed.map((p) => ({
    start: p.start, end: p.end, word: p.word, query: p.query, lang: p.lang || 'vi',
    mine: [...new Set([p.mine, ...libraryFor(p.word, c.lib, p.query).map((x) => x.name)].filter(Boolean))].slice(0, 4),
  }));
  return { spots, engine: c.engine, warnings: c.warnings };
}

/**
 * Chọn chỗ + cảnh cho 1 bản dựng. mode: 'mine' | 'free'. (xem brollCandidates)
 * stock: {available(), pick(query, {orientation}) → {file, credit, source}} (tuỳ chọn). Trả {items (mục EDL), spots, warnings, engine}.
 */
export async function planBroll(edl, { mode, dir, llm = null, stock = null, log = () => {} }) {
  const { cands, engine, warnings, duration, max } = await brollCandidates(edl, { llm });
  if (!cands.length) return { items: [], spots: [], warnings, engine };
  const tl = timelineOf(edl);
  // chỉ cảnh của tôi: chỗ không có cảnh khớp thì bỏ (không lấp bừa bằng cảnh không liên quan)
  const usable = mode === 'free' ? cands : cands.filter((c) => c.mine);
  const placed = placeBroll(usable, { duration, avoid: avoidSpans(edl), hookEnd: hookDur(tl) }).slice(0, max);
  const items = []; const spots = [];
  const orientation = OUT.width < OUT.height ? 'portrait' : OUT.width > OUT.height ? 'landscape' : 'square';
  const usedMine = new Map();
  for (const c of placed) {
    spots.push({ start: c.start, end: c.end, word: c.word, query: c.query });
    // cùng 1 cảnh của tôi không lặp quá 2 lần
    if (c.mine && (usedMine.get(c.mine) || 0) < 2) {
      usedMine.set(c.mine, (usedMine.get(c.mine) || 0) + 1);
      items.push(toEdlItem(edl, c.start, c.end, { file: libFile(c.mine), source: 'mine', word: c.word.slice(0, 80), credit: null }));
      continue;
    }
    if (mode !== 'free' || !stock?.available()) continue;
    try {
      const got = await stock.pick(c.query, { orientation, dir, minDur: c.end - c.start });
      if (got) items.push(toEdlItem(edl, c.start, c.end, { file: got.file, source: got.source, word: c.word.slice(0, 80), credit: got.credit || null }));
    } catch (e) { warnings.push(`không lấy được cảnh miễn phí cho "${c.word}": ${String(e.message).slice(0, 120)}`); }
  }
  if (mode === 'free' && !stock?.available()) warnings.push('chưa có khoá Pexels/Pixabay: chỉ dùng cảnh của tôi');
  log(`  b-roll (${engine}): ${items.length} cảnh · ${items.map((x) => `${x.source} "${x.word}"`).join(', ') || 'không có chỗ hợp'}`);
  return { items, spots, warnings, engine };
}

// ---- chuẩn bị clip + lớp đè (bước ghép) ---------------------------------------------------------------------------------
/** Khoảng bản ra cần đè: [{t0, t1, file, kind}] theo khung 30 fps. */
export function brollWindows(edl) {
  const tl = timelineOf(edl); const dur = outputDuration(tl);
  return (edl.broll || []).map((it) => {
    const [a, b] = outSpan(edl, it, tl);
    const t0 = Math.round(a * OUT.fps) / OUT.fps; const t1 = Math.min(Math.floor(dur * OUT.fps) / OUT.fps, Math.round(b * OUT.fps) / OUT.fps);
    return { t0: +t0.toFixed(4), t1: +t1.toFixed(4), file: it.file, kind: IMAGE_EXT.has(path.extname(it.file).toLowerCase()) ? 'image' : 'video' };
  }).filter((w) => w.t1 - w.t0 >= 2 / OUT.fps);
}

/**
 * Lệnh ffmpeg dựng 1 clip b-roll đúng khung ra W×H, đúng D giây, 30 fps, không tiếng: phủ kín khung (scale tăng + cắt giữa,
 * không méo). Clip dài hơn → lấy đoạn ở 1/3; ngắn hơn → làm chậm tới 0,75× rồi giữ khung cuối.
 */
export function prepArgs({ file, kind, srcDur, D, W, H, out }) {
  const cover = `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1`;
  const enc = ['-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(OUT.fps), '-t', D.toFixed(4), '-movflags', '+faststart', out];
  if (kind === 'image') return ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-framerate', String(OUT.fps), '-t', D.toFixed(4), '-i', file, '-vf', `${cover},format=yuv420p`, ...enc];
  if (srcDur >= D) {
    const ss = Math.max(0, Math.min(srcDur - D, (srcDur - D) / 3));
    return ['-hide_banner', '-loglevel', 'error', '-y', '-ss', ss.toFixed(3), '-i', file, '-vf', `${cover},fps=${OUT.fps},format=yuv420p`, ...enc];
  }
  const f = Math.max(0.75, srcDur / D); // tốc độ (< 1 = chậm)
  return ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-vf', `setpts=PTS/${f.toFixed(4)},${cover},fps=${OUT.fps},tpad=stop_mode=clone:stop_duration=${(D + 1).toFixed(2)},format=yuv420p`, ...enc];
}

/** Dựng (hoặc dùng lại từ cache edits/<id>/broll-cache/) các clip đè. Trả [{t0, t1, clip}]. */
export async function prepBroll(dir, edl, { log = () => {} } = {}) {
  const wins = brollWindows(edl);
  if (!wins.length) return [];
  const cdir = path.join(dir, 'broll-cache'); fs.mkdirSync(cdir, { recursive: true });
  const W = OUT.width; const H = OUT.height; const out = []; const keep = new Set();
  for (const w of wins) {
    const D = +(w.t1 - w.t0).toFixed(4);
    let st; try { st = fs.statSync(w.file); } catch { log(`  b-roll: không thấy ${path.basename(w.file)}, bỏ qua`); continue; }
    const sig = crypto.createHash('sha1').update(JSON.stringify(['br-v1', w.file, st.size, Math.round(st.mtimeMs), D, W, H])).digest('hex').slice(0, 16);
    const clip = path.join(cdir, `${sig}.mp4`); keep.add(path.basename(clip));
    if (!fs.existsSync(clip)) {
      let srcDur = D;
      if (w.kind === 'video') { const info = await probeMedia(w.file); srcDur = info.duration; }
      const tmp = clip.replace(/\.mp4$/, '.part.mp4');
      const r = await run('ffmpeg', prepArgs({ file: w.file, kind: w.kind, srcDur, D, W, H, out: tmp }), { timeoutMs: 10 * 60e3 });
      if (r.code !== 0 || !fs.existsSync(tmp)) { fs.rmSync(tmp, { force: true }); throw new Error(`dựng b-roll ${path.basename(w.file)} lỗi: ${r.out.trim().split(/\r?\n/).pop()}`); }
      fs.renameSync(tmp, clip);
      log(`  b-roll ${path.basename(w.file)} → ${w.t0.toFixed(2)}–${w.t1.toFixed(2)} s${w.kind === 'video' && srcDur < D ? ` (clip ${srcDur.toFixed(1)} s: làm chậm/giữ khung cuối)` : ''}`);
    }
    out.push({ t0: w.t0, t1: w.t1, clip, sig });
  }
  try { for (const f of fs.readdirSync(cdir)) if (!keep.has(f)) fs.rmSync(path.join(cdir, f), { force: true }); } catch { /* bỏ qua */ }
  return out;
}

/** Thêm lớp b-roll vào filter_complex của bước ghép: trên nền, dưới kính/đồ hoạ/phụ đề. Trả nhãn luồng mới. */
export function brollOverlay(items, { args, fc, cur, next }) {
  items.forEach((b, k) => {
    args.push('-itsoffset', b.t0.toFixed(4), '-i', b.clip);
    const i = next();
    fc.push(`${cur}[${i}:v]overlay=0:0:eof_action=pass:enable='between(t,${b.t0.toFixed(4)},${(b.t1 - 0.5 / OUT.fps).toFixed(4)})'[br${k}]`);
    cur = `[br${k}]`;
  });
  return cur;
}
