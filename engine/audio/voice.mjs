// Giọng đọc. Tiếng Việt: VieNeu (chạy trên máy, mặc định) → edge-tts (dự phòng, cần mạng).
// Tiếng Anh: Kokoro-82M (chạy trên máy) → edge-tts tiếng Anh (dự phòng).
// Mỗi câu ra 1 WAV 48 kHz mono đã cắt lặng đầu/cuối và đưa RMS về −16 dBFS; có cache theo nội dung.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { run } from '../lib.mjs';
import { readWav, writeWav, normalizeRms, SR } from './dsp.mjs';
import { isCloneVoice, cloneRef } from './voice-store.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_VOICE = 'Hải Đăng';
export const DEFAULT_VOICE_EN = 'af_heart';
export const DEFAULT_VOICE_FR = 'ff_siwis';
const PY = process.env.LUMREELS_PYTHON || 'python';

/** Giọng Kokoro: a/b = Mỹ/Anh, f/m = nữ/nam (af_heart, bm_george…); ff_siwis = tiếng Pháp. */
export const isKokoroVoice = (v) => /^([ab][fm]|ff)_[a-z]+$/.test(String(v));
/** Giọng Kokoro tiếng Pháp (ff_siwis). */
export const isKokoroFrVoice = (v) => /^ff_[a-z]+$/.test(String(v));
/** Giọng có sẵn của macOS (lệnh `say`), viết "say:Thomas". Chỉ chạy trên máy Mac, không cần mạng. */
export const isSayVoice = (v) => /^say:[\p{L} ()-]+$/u.test(String(v));
/** Ngôn ngữ của 1 giọng: ff_/fr-FR/say:Thomas… → 'fr'; Kokoro af_/bf_ và edge en-* → 'en'; còn lại 'vi'. */
export function voiceLang(v) {
  const s = String(v || '').replace(/^edge:/, '');
  if (isKokoroFrVoice(s) || /^fr-[A-Z]{2}-/.test(s) || (isSayVoice(s) && SAY_FR_NAMES.test(s.slice(4)))) return 'fr';
  return isKokoroVoice(s) || /^en-[A-Z]{2}-/.test(s) ? 'en' : 'vi';
}
// Tên giọng Pháp của macOS (xem `say -v '?'` → fr_FR / fr_CA).
const SAY_FR_NAMES = /^(Thomas|Amélie|Jacques|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/;
// Chữ cái chỉ tiếng Việt có (không tính á/é/í… vì tiếng Tây Ban Nha/Pháp cũng có; cũng không tính â/ê/ô vì tiếng Pháp có).
const VI_CHARS = /[ăđơưạảãấầẩẫậắằẳẵặẹẻẽếềểễệỉĩịọỏõốồổỗộớờởỡợụủũứừửữựỳỵỷỹ]/i;
// Chữ cái không có trong tiếng Việt, đủ để kết luận tiếng Pháp (è/ù/é/à/â/ê/ô thì Việt hay Pháp đều có).
const FR_ONLY_CHARS = /[çœëïûî]/i;
const ACCENTED = /[éèàùâêô]/i;
// Từ chức năng đặc trưng tiếng Pháp (không trùng tiếng Anh/Việt; Tây Ban Nha: bỏ de/la/que/en).
const FR_WORDS = new Set(['le', 'les', 'des', 'une', 'est', 'sont', 'pour', 'dans', 'avec', 'sur', 'pas', 'vous', 'nous', 'cette', 'qui', 'du', 'au', 'aux', 'ça', 'je', 'tu', 'il', 'elle', 'ils', 'ne', 'ce', 'mais', 'ou', 'où', 'très', 'chaque', 'votre', 'notre', 'être', 'avoir', 'faire', 'comme', 'aussi', 'sans', 'chez', 'mon', 'ton', 'ses', 'mes', 'ces', 'et', "c'est", "l'", "d'", "qu'"]);
const frWordHits = (s) => {
  const toks = s.toLowerCase().match(/[a-zà-ÿœ]+(?:'[a-zà-ÿ]+)?|[a-zà-ÿ]+'/g) || [];
  const hits = new Set();
  for (const t of toks) {
    if (FR_WORDS.has(t)) hits.add(t);
    const m = t.match(/^([ldcjmnst]|qu)'/); // l'été, d'un, qu'il → l' d' qu'
    if (m) hits.add(m[1] === 'qu' ? "qu'" : m[1] + "'");
  }
  return hits.size;
};
/** Đoán ngôn ngữ nội dung: dấu tiếng Việt → 'vi'; dấu/từ tiếng Pháp → 'fr'; còn lại có chữ → 'en'. Trống → 'vi'. */
export function detectLang(text) {
  const s = String(text || '');
  if (VI_CHARS.test(s)) return 'vi';
  const hits = frWordHits(s);
  if (hits >= 2 || FR_ONLY_CHARS.test(s) || (hits >= 1 && ACCENTED.test(s))) return 'fr';
  if (/[âêô]/i.test(s)) return 'vi'; // như cũ: â/ê/ô đứng một mình (không có từ Pháp) vẫn coi là Việt
  return /[a-z]{2}/i.test(s) ? 'en' : 'vi';
}

// Cách đọc cho TTS; chữ trên màn hình giữ nguyên. "Lum phin" là cách duy nhất whisper nghe ra đúng "Lumfin" (đã thử 7 cách).
const SAY = [
  // founder chốt 28/11: LumReels = "Lum Riu", Lumtek = "Lum Tếch", linh vật LUM = "Lum"
  [/\breels\.lumtek\.net\b/gi, 'riu chấm Lum Tếch chấm nét'],
  [/\blumreels\b/gi, 'Lum Riu'],
  [/\blumtek\b/gi, 'Lum Tếch'],
  [/\blumfin\.net\b/gi, 'Lum phin chấm nét'],
  [/\blumfin\b/gi, 'Lum phin'],
  [/\blumi\b/gi, 'Lu mi'],
  [/&/g, ' và '],
  [/(\d+(?:[.,]\d+)?)\s*%/g, '$1 phần trăm'],
];

// ---------- tiếng Anh: số, %, $, năm ----------
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
function under1000(n) {
  const h = Math.floor(n / 100), r = n % 100, out = [];
  if (h) out.push(ONES[h], 'hundred');
  if (r) out.push(r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? '-' + ONES[r % 10] : ''));
  return out.join(' ');
}
/** Số nguyên ≥ 0 → chữ tiếng Anh (tới hàng nghìn tỷ). */
export function intToEnglish(n) {
  n = Math.floor(Math.abs(n));
  if (n < 20) return ONES[n];
  const out = [];
  for (const [v, w] of SCALES) if (n >= v) { out.push(under1000(Math.floor(n / v)), w); n %= v; }
  if (n) out.push(under1000(n));
  return out.join(' ');
}
/** "3.5" → "three point five"; "1,200" → "one thousand two hundred". */
function numToEnglish(str) {
  const [i, d] = String(str).replace(/,/g, '').split('.');
  const w = intToEnglish(Number(i || 0));
  return d ? `${w} point ${[...d].map((c) => ONES[+c]).join(' ')}` : w;
}
/** Năm 1100–2099 kiểu Anh: 1999 → nineteen ninety-nine, 2005 → two thousand five, 2024 → twenty twenty-four. */
function yearToEnglish(y) {
  const hi = Math.floor(y / 100), lo = y % 100;
  if (y >= 2000 && y < 2010) return intToEnglish(y);
  if (lo === 0) return `${intToEnglish(hi)} hundred`;
  return `${intToEnglish(hi)} ${lo < 10 ? 'oh ' + ONES[lo] : intToEnglish(lo)}`;
}
const MULT = { k: 'thousand', K: 'thousand', m: 'million', M: 'million', b: 'billion', B: 'billion', bn: 'billion', tn: 'trillion' };
const ORD = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
function ordinal(n) {
  const w = intToEnglish(n), parts = w.split(/([ -])/), last = parts.pop();
  const o = ORD[last] || (last.endsWith('y') ? last.slice(0, -1) + 'ieth' : last + 'th');
  return parts.join('') + o;
}
const NUM = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;
const SAY_EN = [
  [/&/g, ' and '],
  [/\+/g, ' plus '],
  // $1.5M, $20k, $5, $4.99
  [new RegExp(String.raw`\$\s?(${NUM})(?:\s?(bn|tn|[kKmMbB]|thousand|million|billion|trillion)\b)?`, 'g'), (_, n, m) => {
    if (m) return `${numToEnglish(n)} ${MULT[m] || m} dollars`;
    const [i, c] = n.replace(/,/g, '').split('.');
    const d = `${intToEnglish(+i)} ${+i === 1 ? 'dollar' : 'dollars'}`;
    return c && +c ? `${d} and ${intToEnglish(+c.padEnd(2, '0').slice(0, 2))} cents` : d;
  }],
  [new RegExp(String.raw`(${NUM})\s?%`, 'g'), (_, n) => `${numToEnglish(n)} percent`],
  [/\b(\d+)(st|nd|rd|th)\b/gi, (_, n) => ordinal(+n)],
  [/\b(1[1-9]\d0|20\d0)s\b/g, (_, y) => yearToEnglish(+y).replace(/y$/, 'ies').replace(/(hundred|thousand)$/, '$1s')], // the 1990s
  [/\b(\d{2})s\b/g, (_, n) => (+n % 10 ? `${intToEnglish(+n)}s` : intToEnglish(+n).replace(/y$/, 'ies'))], // the 90s
  [/\b(1[1-9]\d\d|20\d\d)\b(?![.,]\d)/g, (_, y) => yearToEnglish(+y)],
  [new RegExp(String.raw`\b(${NUM})\s?(bn|tn|[kKmMbB])\b`, 'g'), (_, n, m) => `${numToEnglish(n)} ${MULT[m]}`],
  [new RegExp(String.raw`(${NUM})`, 'g'), (_, n) => numToEnglish(n)],
];
// ---------- tiếng Pháp: %, &, €, $, ký hiệu (số thì TTS Pháp tự đọc) ----------
const SAY_FR = [
  [/&/g, ' et '],
  [/\+/g, ' plus '],
  [/(\d+(?:[.,]\d+)?)\s*%/g, '$1 pour cent'],
  [/(\d+(?:[.,]\d+)?)\s*(?:€|EUR\b)/g, '$1 euros'],
  [/€\s*(\d+(?:[.,]\d+)?)/g, '$1 euros'],
  [/\$\s*(\d+(?:[.,]\d+)?)/g, '$1 dollars'],
  [/\b(\d+)\s?[kK]\b/g, '$1 mille'],
  [/\bn°\s?(\d+)/gi, 'numéro $1'],
  [/\bhttps?:\/\//gi, ''],
  [/\.(com|fr|net|org)\b/gi, ' point $1'],
  [/@/g, ' arobase '],
];
/** Chữ trên màn hình → chữ đưa vào TTS. 'en' đọc số/%, $, năm kiểu Anh; 'fr' đọc %, €, & kiểu Pháp; 'vi' giữ cách đọc tiếng Việt. */
export function toSpeech(text, lang = 'vi') {
  let s = String(text);
  for (const [re, rep] of lang === 'en' ? SAY_EN : lang === 'fr' ? SAY_FR : SAY) s = s.replace(re, rep);
  return s.replace(/[*_#]/g, '').replace(/\s+/g, ' ').trim();
}

/** Giọng edge-tts tương ứng khi phải dự phòng. */
const EDGE = { female: 'vi-VN-HoaiMyNeural', male: 'vi-VN-NamMinhNeural' };
// Kokoro → edge-tts cùng giọng vùng + giới: a/b = Mỹ/Anh, f/m = nữ/nam.
// Pháp: mặc định nữ (Denise) / nam (Henri); giọng Kokoro ff_siwis là nữ.
const EDGE_FR = { female: 'fr-FR-DeniseNeural', male: 'fr-FR-HenriNeural' };
const EDGE_EN = { af: 'en-US-AvaMultilingualNeural', am: 'en-US-AndrewNeural', bf: 'en-GB-SoniaNeural', bm: 'en-GB-RyanNeural' };
// Giọng nữ có sẵn của VieNeu v3 Turbo (còn lại là nam): Trúc Ly, Mai Anh, Thùy Dung, Ngọc Huyền, Ngọc Trân,
// Ngọc Linh, Đoan Trang, Thục Đoan, Mỹ Duyên, Quỳnh Anh, Kim Thanh. Nam hay dùng: Hải Đăng (mặc định), Thiện Minh (kể chuyện).
const FEMALE = /trúc ly|mai anh|thùy dung|ngọc|đoan|mỹ duyên|quỳnh anh|kim thanh/i;
/** Tên giọng edge-tts dùng khi dự phòng cho 1 giọng bất kỳ. */
export function edgeVoiceFor(voice) {
  const v = String(voice || '');
  if (/^[a-z]{2}-[A-Z]{2}-\w+Neural$/.test(v)) return v;
  if (isKokoroFrVoice(v)) return EDGE_FR.female;
  if (isSayVoice(v)) return /^say:(Thomas|Jacques|Reed|Rocko|Grandpa|Eddy)\b/.test(v) ? EDGE_FR.male : EDGE_FR.female;
  if (isKokoroVoice(v)) return EDGE_EN[v.slice(0, 2)];
  return FEMALE.test(v) ? EDGE.female : EDGE.male;
}

/** Giọng macOS (`say -v Thomas`): đọc `text` ra AIFF rồi đổi sang WAV 48 kHz. Chỉ có trên máy Mac. */
async function saySynth(voice, text, dst) {
  if (process.platform !== 'darwin') throw new Error('giọng say: chỉ có trên macOS');
  const name = String(voice).replace(/^say:/, ''), aiff = dst.replace(/\.wav$/, '.aiff');
  const r = await run('say', ['-v', name, '-o', aiff, '--', text]);
  if (r.code !== 0 || !fs.existsSync(aiff)) throw new Error(`say -v "${name}" lỗi: ` + r.out.slice(-200));
  await toWav48(aiff, dst); fs.rmSync(aiff, { force: true });
}

async function toWav48(src, dst) {
  const r = await run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', dst]);
  if (r.code !== 0) throw new Error('ffmpeg đổi giọng sang WAV lỗi: ' + r.out.slice(-300));
}
/** Cắt lặng đầu/cuối (ngưỡng −40 dBFS, chừa 30 ms) và chuẩn hoá RMS. */
function trimNormalize(file) {
  const { chans } = readWav(file), x = chans[0], th = 0.01, pad = Math.round(0.03 * SR);
  let a = 0, b = x.length - 1;
  while (a < x.length && Math.abs(x[a]) < th) a++;
  while (b > a && Math.abs(x[b]) < th) b--;
  const y = x.slice(Math.max(0, a - pad), Math.min(x.length, b + pad));
  normalizeRms([y], -16, -1);
  writeWav(file, [y]);
  return y.length / SR;
}

/**
 * lines: [{t, text, say?}] → [{t, text, file, dur}]. workDir chứa cache voice-<hash>.wav.
 * engine: 'vieneu' | 'kokoro' | 'edge'. Lỗi VieNeu/Kokoro thì tự chuyển edge-tts (cùng ngôn ngữ, cùng giới),
 * trừ khi fallback = false (khi đó throw). voice "vc-…" = giọng nhân bản (VieNeu đọc theo ref.wav / ref.npz).
 */
// Mỗi lúc chỉ 1 lượt TTS (VieNeu/Kokoro nạp mô hình nặng): xếp hàng trong tiến trình.
let ttsChain = Promise.resolve();
export function synthVoice(...args) {
  const p = ttsChain.then(() => synthVoiceNow(...args));
  ttsChain = p.catch(() => {});
  return p;
}
const hasEdgeTts = () => spawnSync(PY, ['-c', "import importlib.util,sys;sys.exit(0 if importlib.util.find_spec('edge_tts') else 1)"], { windowsHide: true, timeout: 20000 }).status === 0;
async function synthVoiceNow(lines, workDir, { engine = 'vieneu', voice = DEFAULT_VOICE, log = console.log, fallback = true } = {}) {
  fs.mkdirSync(workDir, { recursive: true });
  if (engine === 'vieneu' && isSayVoice(voice)) engine = 'say';
  if (engine === 'vieneu' && isKokoroVoice(voice)) engine = 'kokoro';
  // giọng nhân bản: lỗi rõ ràng nếu đã xoá; cache theo cả đoạn mẫu (refHash)
  const clone = engine === 'vieneu' && isCloneVoice(voice) ? cloneRef(voice) : null;
  if (isCloneVoice(voice) && engine === 'edge') log(`CẢNH BÁO: máy không có VieNeu, giọng nhân bản "${voice}" đọc tạm bằng edge-tts (không giống giọng gốc)`);
  const lang = voiceLang(voice);
  const items = lines.map((l) => {
    const spoken = toSpeech(l.say || l.text, lang);
    const h = crypto.createHash('sha1').update(`${engine}|${voice}${clone ? '|' + clone.stamp : ''}|${spoken}`).digest('hex').slice(0, 12);
    return { ...l, spoken, file: path.join(workDir, `voice-${h}.wav`) };
  });
  const todo = items.filter((it) => !fs.existsSync(it.file));
  if (engine === 'say') {
    for (const it of todo) { log(`giọng: macOS ${voice}: "${it.spoken}"`); await saySynth(voice, it.spoken, it.file); }
    todo.length = 0;
  }
  const LOCAL = { vieneu: ['VieNeu', 'tts_vieneu.py'], kokoro: ['Kokoro', 'tts_kokoro.py'] }[engine];
  if (todo.length && LOCAL) {
    const [label, script] = LOCAL;
    const raw = todo.map((it) => ({ text: it.spoken, voice: clone ? null : voice, out: it.file.replace(/\.wav$/, '.raw.wav'),
      ...(clone ? { clone: { wav: clone.wav, npz: clone.npz, text: clone.text } } : {}) }));
    const jf = path.join(workDir, 'tts-jobs.json');
    fs.writeFileSync(jf, JSON.stringify(raw, null, 1));
    log(`giọng: ${label} "${clone ? clone.name + ' (nhân bản ' + voice + ')' : voice}" đọc ${todo.length} câu (nạp mô hình lần đầu hơi lâu)…`);
    const r = await run(PY, [path.join(HERE, script), jf], { env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    let miss = 0;
    for (let i = 0; i < todo.length; i++) {
      if (fs.existsSync(raw[i].out)) { await toWav48(raw[i].out, todo[i].file); fs.rmSync(raw[i].out, { force: true }); } else miss++;
    }
    if (r.code !== 0 || miss) {
      const errs = r.out.split(/\r?\n/).filter((l) => l.includes('"ok": false')).slice(-1).map((l) => l.slice(0, 300)).join(' ');
      if (!fallback) throw new Error(`${label} lỗi${miss ? ` (${miss}/${todo.length} câu)` : ''}: ` + (errs || r.out.trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 400)));
      log(`CẢNH BÁO: ${label} lỗi${miss ? ` (${miss}/${todo.length} câu)` : ''}, chuyển edge-tts. ` + (errs || r.out.trim().split(/\r?\n/).pop().slice(0, 300)));
    }
  }
  for (const it of items.filter((x) => !fs.existsSync(x.file))) {
    if (!fallback) throw new Error(`Không tạo được giọng đọc ${engine} cho "${it.spoken}"`);
    const ev = edgeVoiceFor(voice), mp3 = it.file.replace(/\.wav$/, '.mp3');
    log(`giọng: edge-tts ${ev}: "${it.spoken}"`);
    const edgeOk = hasEdgeTts();
    if (!edgeOk && lang === 'fr' && process.platform === 'darwin') { // pas de edge-tts : voix française intégrée à macOS
      const sv = /^say:/.test(voice) ? voice : 'say:' + (/^fr-FR-Henri/.test(ev) ? 'Thomas' : 'Amélie');
      log(`giọng: không có edge-tts, dùng giọng macOS ${sv}`);
      await saySynth(sv, it.spoken, it.file);
      continue;
    }
    const r = await run(PY, ['-m', 'edge_tts', '--voice', ev, '--text', it.spoken, '--write-media', mp3], { env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    if (r.code !== 0 || !fs.existsSync(mp3)) throw new Error(`Không tạo được giọng đọc (${LOCAL ? LOCAL[0] + ' và ' : ''}edge-tts đều lỗi): ` + r.out.slice(-300));
    await toWav48(mp3, it.file); fs.rmSync(mp3, { force: true });
  }
  const out = [];
  const meta = path.join(workDir, 'voice-meta.json');
  const cache = fs.existsSync(meta) ? JSON.parse(fs.readFileSync(meta, 'utf8')) : {};
  for (const it of items) {
    const key = path.basename(it.file);
    if (!cache[key]) cache[key] = { dur: trimNormalize(it.file), spoken: it.spoken };
    out.push({ t: it.t, text: it.text, spoken: it.spoken, file: it.file, dur: cache[key].dur });
  }
  fs.writeFileSync(meta, JSON.stringify(cache, null, 1));
  return out;
}
