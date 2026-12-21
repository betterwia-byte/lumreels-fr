// Màn "Kiểm tra máy": GET /api/doctor + nhập/kiểm khoá Anthropic.
//   GET    /api/doctor             → { requiredOk, items[], key, jobsCount, videosCount, firstVideo }   (?refresh=1: dò lại giọng đọc)
//          chỉ nhận từ chính app (Origin / Sec-Fetch-Site), kết quả cache 30 s + gộp các lượt gọi trùng.
//   POST   /api/doctor/key         { key }  → lưu khoá vào ~/.lumreels/credentials.json rồi kiểm ngay
//   POST   /api/doctor/key/test             → kiểm khoá đang dùng (GET /v1/models, không tốn token)
//   DELETE /api/doctor/key                  → xoá khoá đã nhập trong app (quay về biến môi trường / .env nếu có)
// Mỗi mục: { id, level: required|optional, status: ok|missing|warn|off|bad (khoá sai), value, fix: { cmd | url | action } }.
// Chữ hiển thị (tên mục, giải thích, cách sửa) nằm ở client (i18n), server chỉ trả dữ liệu + lệnh copy được.
// KHÔNG trả khoá: chỉ 4 ký tự cuối. Không đọc file token của Claude Code: chỉ chạy `claude --version` và `claude auth status`.
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { ROOT, JOBS, listJobs } from '../generator/jobs.mjs';
import { findClaude, spawnClaude } from '../generator/claude.mjs';
import { applyKeyPriority, keyInfo } from '../generator/config.mjs';
import { saveUserKey, removeUserKey, checkKey, cachedCheck, keyShapeOk, readUserKey, credFileRestricted } from '../generator/user-key.mjs';
import { publicLlm, saveProvider, removeProviderKey, testConnection, activeProviderId, LLMError, isProvider } from '../generator/llm.mjs';
import { ttsAvailable } from '../engine/audio/prefs.mjs';
import { findChrome } from '../engine/fontcheck.mjs';
import { stripSecrets } from '../engine/sandbox.mjs';

export const MIN_NODE = 22;
export const MIN_FREE_GB = 2; // dưới mức này: thiếu (bắt buộc); dưới 5 GB: cảnh báo
const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';

/** Video đầu tiên: 1 mẫu 2D nhẹ (009, độ khó 2, SVG/DOM), nội dung mẫu ngắn tiếng Việt, dọc 9:16, 10 giây. */
export const FIRST_VIDEO = {
  templateId: '009',
  durationS: 10,
  aspect: '9:16',
  content: {
    vi: 'Mỗi tháng để dành 2 triệu, lãi giả định 6%/năm, gộp lãi hằng tháng. Sau 10 năm có khoảng 328 triệu, trong đó tiền tự bỏ vào là 240 triệu, phần lãi khoảng 88 triệu. Kênh: LumReels. CTA: Theo dõi để xem thêm mẹo tiền.',
    en: 'Save $200 a month at an assumed 6% a year, compounded monthly. After 10 years you have about $32,800: $24,000 you put in and about $8,800 of interest. Channel: LumReels. CTA: Follow for more money tips.',
  },
};

const FIX = {
  node: WIN ? { cmd: 'winget install --id OpenJS.NodeJS.LTS -e', url: 'https://nodejs.org' } : MAC ? { cmd: 'brew install node', url: 'https://nodejs.org' } : { url: 'https://nodejs.org' },
  ffmpeg: WIN ? { cmd: 'winget install --id Gyan.FFmpeg -e' } : MAC ? { cmd: 'brew install ffmpeg' } : { cmd: 'sudo apt install ffmpeg' },
  chrome: WIN ? { cmd: 'winget install --id Google.Chrome -e', url: 'https://www.google.com/chrome/' } : { url: 'https://www.google.com/chrome/' },
  claudeInstall: WIN ? { cmd: 'irm https://claude.ai/install.ps1 | iex', url: 'https://claude.com/claude-code' } : { cmd: 'curl -fsSL https://claude.ai/install.sh | bash', url: 'https://claude.com/claude-code' },
  claudeLogin: { cmd: 'claude auth login' },
  voice: { cmd: 'pip install vieneu edge-tts' },
  voiceEn: { cmd: 'pip install kokoro soundfile' },
  ollama: WIN ? { cmd: 'winget install --id Ollama.Ollama -e', url: 'https://ollama.com/download' } : { url: 'https://ollama.com/download' },
  git: WIN ? { cmd: 'winget install --id Git.Git -e' } : MAC ? { cmd: 'xcode-select --install' } : { cmd: 'sudo apt install git' },
};

/** Chạy lệnh ngắn, không shell, ẩn cửa sổ. Trả { ok, out }. */
function sh(cmd, args, { timeout = 8000, env } = {}) {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { timeout, windowsHide: true, encoding: 'utf8', env: env || stripSecrets(process.env) }, (err, stdout, stderr) => {
        resolve({ ok: !err, out: String(stdout || '') + String(stderr || '') });
      });
    } catch { resolve({ ok: false, out: '' }); }
  });
}

function checkNode() {
  const v = process.versions.node;
  const ok = Number(v.split('.')[0]) >= MIN_NODE;
  return { id: 'node', level: 'required', status: ok ? 'ok' : 'missing', value: 'v' + v, min: MIN_NODE, fix: ok ? null : FIX.node };
}

async function checkFfmpeg() {
  const r = await sh('ffmpeg', ['-hide_banner', '-version']);
  const m = /ffmpeg version (\S+)/.exec(r.out);
  return { id: 'ffmpeg', level: 'required', status: r.ok && m ? 'ok' : 'missing', value: m ? m[1] : null, fix: r.ok && m ? null : FIX.ffmpeg };
}

function checkChrome() {
  const p = findChrome();
  const edge = !!p && /msedge/i.test(p);
  return { id: 'chrome', level: 'required', status: p ? (edge ? 'warn' : 'ok') : 'missing', value: p, edge, fix: p && !edge ? null : { ...FIX.chrome, env: 'CHROME_PATH' } };
}

function checkDisk() {
  try {
    const s = fs.statfsSync(ROOT);
    const freeGB = Math.round((Number(s.bavail) * Number(s.bsize)) / 1e8) / 10;
    const status = freeGB < MIN_FREE_GB ? 'missing' : freeGB < 5 ? 'warn' : 'ok';
    return { id: 'disk', level: 'required', status, value: `${freeGB} GB`, freeGB, min: MIN_FREE_GB, path: ROOT, fix: null };
  } catch {
    return { id: 'disk', level: 'required', status: 'warn', value: null, path: ROOT, fix: null };
  }
}

async function checkClaude() {
  const bin = findClaude();
  if (!bin) return { id: 'claude', level: 'optional', status: 'off', installed: false, loggedIn: false, value: null, fix: FIX.claudeInstall };
  const env = stripSecrets(process.env, { keep: ['CLAUDE_CODE_OAUTH_TOKEN'] }); // không mang ANTHROPIC_API_KEY: chỉ hỏi phiên đăng nhập
  const run = (args) => new Promise((resolve) => {
    let out = '';
    let p;
    try { p = spawnClaude(args, { windowsHide: true, env }); } catch { return resolve({ code: -1, out: '' }); }
    const timer = setTimeout(() => { try { p.kill(); } catch { /* bỏ qua */ } }, 15000);
    p.stdout.on('data', (d) => { out += d; });
    p.on('error', () => { clearTimeout(timer); resolve({ code: -1, out }); });
    p.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
    p.stdin?.end();
  });
  const [ver, st] = await Promise.all([run(['--version']), run(['auth', 'status', '--json'])]);
  const version = (/(\d+\.\d+\.\d+)/.exec(ver.out) || [])[1] || null;
  let loggedIn = null; let authMethod = null;
  try { const j = JSON.parse(st.out.trim()); if (typeof j.loggedIn === 'boolean') loggedIn = j.loggedIn; authMethod = typeof j.authMethod === 'string' ? j.authMethod.slice(0, 40) : null; } catch { /* bản cũ không có `auth status` */ }
  // không đọc được trạng thái (bản cũ / lỗi) → "Chưa rõ", KHÔNG coi là đã đăng nhập
  const status = loggedIn === true ? 'ok' : 'warn';
  return { id: 'claude', level: 'optional', status, installed: true, loggedIn, authMethod, value: version, fix: loggedIn === true ? null : FIX.claudeLogin };
}

async function checkKeyItem({ deep = true } = {}) {
  const info = keyInfo();
  if (!info.present) return { id: 'apikey', level: 'optional', status: 'off', ...info, check: null, fix: { action: 'key', url: 'https://console.anthropic.com/settings/keys' } };
  const key = process.env.ANTHROPIC_API_KEY;
  const check = deep ? await checkKey(key) : cachedCheck(key);
  // khoá nhập trong app mà file không siết được quyền (người khác trên máy đọc được) → cảnh báo
  const fileRestricted = info.source === 'app' ? credFileRestricted() : null;
  let status = check?.valid === false ? 'bad' : check?.valid === true ? 'ok' : 'warn';
  if (status === 'ok' && fileRestricted === false) status = 'warn';
  return { id: 'apikey', level: 'optional', status, ...info, check, fileRestricted, fix: check?.valid === true ? null : { action: 'key', url: 'https://console.anthropic.com/settings/keys' } };
}

/** Nhà cung cấp AI qua API (Anthropic mặc định, hoặc OpenRouter/DeepSeek/Gemini/Ollama/LM Studio/tuỳ chỉnh). Không có khoá trong kết quả. */
function llmItem() {
  const pub = publicLlm();
  const cur = pub.providers.find((p) => p.id === pub.active);
  if (pub.active === 'anthropic') return { id: 'llm', level: 'optional', status: 'off', value: 'Anthropic', active: 'anthropic', label: 'Anthropic', ready: pub.ready, cur, fix: null };
  const t = cur.lastTest;
  const status = !pub.ready ? 'warn' : t && !t.ok && ['invalid', 'forbidden'].includes(t.code) ? 'bad' : t?.ok ? 'ok' : 'warn';
  return { id: 'llm', level: 'optional', status, value: cur.label, active: pub.active, label: cur.label, kind: cur.kind, ready: pub.ready, missing: cur.missing, lastTest: t, cur, fix: null };
}

function checkVoice(refresh) {
  const t = ttsAvailable(refresh);
  const local = t.vieneu || t.kokoro;
  const engines = ['vieneu', 'kokoro', 'edge'].filter((k) => t[k]);
  return { id: 'voice', level: 'optional', status: local ? 'ok' : t.edge ? 'warn' : 'off', value: engines.join(', ') || null, vieneu: t.vieneu, kokoro: t.kokoro, edge: t.edge, fix: t.vieneu ? (t.kokoro ? null : FIX.voiceEn) : FIX.voice };
}

async function checkOllama() {
  try {
    const r = await fetch('http://127.0.0.1:11434/api/version', { signal: AbortSignal.timeout(800) });
    if (r.ok) { const j = await r.json().catch(() => ({})); return { id: 'ollama', level: 'optional', status: 'ok', running: true, value: j.version ? 'v' + j.version : null, fix: null }; }
  } catch { /* chưa chạy */ }
  const v = await sh('ollama', ['--version'], { timeout: 4000 });
  const m = /(\d+\.\d+\.\d+)/.exec(v.out);
  if (v.ok && m) return { id: 'ollama', level: 'optional', status: 'warn', running: false, value: 'v' + m[1], fix: { cmd: 'ollama serve' } };
  return { id: 'ollama', level: 'optional', status: 'off', running: false, value: null, fix: FIX.ollama };
}

async function checkGit() {
  const r = await sh('git', ['--version'], { timeout: 4000 });
  const m = /git version (\S+)/.exec(r.out);
  return { id: 'git', level: 'optional', status: r.ok && m ? 'ok' : 'off', value: m ? m[1] : null, fix: r.ok && m ? null : FIX.git };
}

/** Toàn bộ kết quả kiểm. */
export async function doctor({ refresh = false, deep = true } = {}) {
  const [ffmpeg, claude, apikey, ollama, git] = await Promise.all([checkFfmpeg(), checkClaude(), checkKeyItem({ deep }), checkOllama(), checkGit()]);
  const node = checkNode(); const chrome = checkChrome(); const disk = checkDisk(); const voice = checkVoice(refresh);
  const llm = llmItem();
  const third = llm.active !== 'anthropic';
  // AI dựng cảnh (bắt buộc): khoá hợp lệ (hoặc chưa kiểm được) hoặc Claude Code đã đăng nhập.
  // Đang dùng nhà cung cấp khác Anthropic: cấu hình đủ và chưa bị từ chối khoá.
  const keyUsable = third ? llm.ready && !['invalid', 'forbidden'].includes(llm.cur.lastTest?.code) : apikey.present && apikey.check?.valid !== false;
  const claudeUsable = claude.installed && claude.loggedIn === true;
  const ai = {
    id: 'ai', level: 'required', status: keyUsable || claudeUsable ? 'ok' : 'missing',
    value: keyUsable ? 'api' : claudeUsable ? 'claude' : null,
    via: [keyUsable && 'api', claudeUsable && 'claude'].filter(Boolean),
    provider: keyUsable && third ? llm.label : null,
    reason: !keyUsable && !claudeUsable ? (third ? 'llm_unready' : apikey.present ? 'key_invalid' : claude.installed ? (claude.loggedIn === null ? 'claude_unknown' : 'claude_logged_out') : 'none') : null,
    fix: keyUsable || claudeUsable ? null : { action: 'key', ...(claude.installed ? FIX.claudeLogin : FIX.claudeInstall) },
  };
  const { cur: _cur, ...llmRow } = llm;
  const items = [node, ffmpeg, chrome, disk, ai, llmRow, apikey, claude, voice, git, ollama];
  let jobsCount = 0; let videosCount = 0;
  try {
    const jobs = listJobs();
    jobsCount = jobs.length;
    videosCount = jobs.filter((j) => j.status === 'done' && fs.existsSync(path.join(JOBS, j.id, 'out.mp4'))).length;
  } catch { /* bỏ qua */ }
  return {
    platform: process.platform,
    requiredOk: items.filter((i) => i.level === 'required').every((i) => i.status !== 'missing'),
    items,
    key: { ...keyInfo(), check: apikey.check || null },
    llm: publicLlm(),
    jobsCount,
    videosCount,
    firstVideo: FIRST_VIDEO,
    checkedAt: new Date().toISOString(),
  };
}

let lastKeyOp = 0;
const CACHE_MS = 30_000;
let cached = null; // { at, opts, data }
let inflight = null; // { key, promise }
/** Bỏ cache (khoá vừa đổi). */
export function invalidateDoctor() { cached = null; }
/** /api/doctor có cache 30 s và gộp các lượt gọi đang chạy dở (mỗi lượt spawn claude/ffmpeg/git/python). */
async function doctorCached({ refresh, deep }) {
  const key = `${refresh ? 1 : 0}${deep ? 1 : 0}`;
  if (!refresh && cached && cached.key === key && Date.now() - cached.at < CACHE_MS) return cached.data;
  if (inflight && (inflight.key === key || !refresh)) return inflight.promise;
  const promise = doctor({ refresh, deep }).then((data) => { cached = { at: Date.now(), key: `0${deep ? 1 : 0}`, data }; return data; }).finally(() => { inflight = null; });
  inflight = { key, promise };
  return promise;
}
/**
 * GET từ trang lạ cũng chạy được (img / fetch no-cors) → chỉ nhận khi là chính app: Origin (nếu có) phải hợp lệ,
 * Sec-Fetch-Site (nếu có) phải same-origin/none. Không có cả hai = curl/agent cục bộ → cho qua.
 */
function sameApp(req, originOk) {
  const site = String(req.headers['sec-fetch-site'] || '');
  if (site && !['same-origin', 'none'].includes(site)) return false;
  if (req.headers.origin !== undefined && !originOk(req)) return false;
  return true;
}
/** Router. Trả true nếu đã xử lý. */
export async function handleDoctorRoute(req, res, p, url, { send, readBody, originOk }) {
  if (!p.startsWith('/api/doctor')) return false;
  if (originOk && !sameApp(req, originOk)) { send(res, 403, { error: 'origin không hợp lệ' }); return true; }
  if (p === '/api/doctor' && req.method === 'GET') {
    send(res, 200, await doctorCached({ refresh: url.searchParams.get('refresh') === '1', deep: url.searchParams.get('deep') !== '0' }));
    return true;
  }
  if (p === '/api/doctor/key' || p === '/api/doctor/key/test') {
    if (!['POST', 'DELETE'].includes(req.method) || (p.endsWith('/test') && req.method !== 'POST')) { send(res, 405, { error: 'method' }); return true; }
    if (Date.now() - lastKeyOp < 1500) { send(res, 429, { error: 'Bấm chậm lại chút (cách nhau 2 giây)' }); return true; }
    lastKeyOp = Date.now();
    if (p === '/api/doctor/key' && req.method === 'DELETE') {
      let removed;
      try { removed = removeUserKey(); } catch (e) { if (CRED_ERR.has(e.code)) { send(res, e.code === 'restrict' ? 500 : 409, { error: e.message, code: e.code }); return true; } throw e; }
      const info = applyKeyPriority();
      invalidateDoctor();
      console.log(`[doctor] xoá khoá trong app (${removed ? 'đã xoá' : 'không có'}); đang dùng: ${info.source || 'không có khoá'}`);
      send(res, 200, { removed, key: info });
      return true;
    }
    if (p === '/api/doctor/key') {
      const body = await readBody(req, 4096);
      const k = typeof body.key === 'string' ? body.key.trim() : '';
      if (!keyShapeOk(k) || !k.startsWith('sk-ant-')) { send(res, 400, { error: 'Khoá không đúng dạng: dán nguyên khoá bắt đầu bằng sk-ant-, không có dấu cách.', code: 'shape' }); return true; }
      let saved;
      try { saved = saveUserKey(k); } catch (e) { if (CRED_ERR.has(e.code)) { send(res, e.code === 'restrict' ? 500 : 409, { error: e.message, code: e.code }); return true; } throw e; }
      const info = applyKeyPriority();
      invalidateDoctor();
      const check = await checkKey(k, { fresh: true });
      console.log(`[doctor] lưu khoá trong app ${saved.hint} (siết quyền file: ${saved.restricted ? 'có' : 'không'}), kiểm: ${check.code}`);
      send(res, 200, { saved: true, restricted: saved.restricted, key: info, check });
      return true;
    }
    const info = keyInfo();
    if (!info.present) { send(res, 200, { key: info, check: { valid: false, status: null, code: 'missing' } }); return true; }
    const check = await checkKey(process.env.ANTHROPIC_API_KEY, { fresh: true });
    invalidateDoctor();
    console.log(`[doctor] kiểm khoá ${info.hint} (${info.source}): ${check.code}`);
    send(res, 200, { key: info, check });
    return true;
  }
  // ---- nhà cung cấp AI (generator/llm.mjs) ----
  //   POST   /api/doctor/llm        { provider, kind?, baseURL, models{gen,review,rewrite}, price{in,out}, vision, maxTokens, key? } → lưu + chọn dùng
  //   POST   /api/doctor/llm/test   { provider, kind?, baseURL?, model?, key? } → 1 yêu cầu rất ngắn (giá trị đang gõ, chưa cần lưu)
  //   DELETE /api/doctor/llm/key    { provider } → xoá khoá đã lưu của nhà đó
  if (p === '/api/doctor/llm' || p === '/api/doctor/llm/test' || p === '/api/doctor/llm/key') {
    const allowed = p === '/api/doctor/llm/key' ? 'DELETE' : 'POST';
    if (req.method !== allowed) { send(res, 405, { error: 'method' }); return true; }
    if (Date.now() - lastLlmOp < 800) { send(res, 429, { error: 'Bấm chậm lại chút (cách nhau 1 giây)' }); return true; }
    lastLlmOp = Date.now();
    const body = await readBody(req, 8192);
    const provider = isProvider(body.provider) ? body.provider : null; // Object.hasOwn: 'constructor'/'__proto__' không lọt
    if (!provider) { send(res, 400, { error: 'Nhà cung cấp không hợp lệ.', code: 'bad_provider' }); return true; }
    if (p === '/api/doctor/llm/test') {
      const r = await testConnection({ provider, kind: body.kind, baseURL: body.baseURL, model: body.model, models: body.models && typeof body.models === 'object' ? body.models : undefined, key: typeof body.key === 'string' ? body.key : undefined });
      invalidateDoctor();
      console.log(`[doctor] thử kết nối ${provider}${r.model ? ' · ' + r.model : ''}: ${r.code}${r.status ? ' ' + r.status : ''}${r.ms ? ` (${r.ms} ms)` : ''}`);
      send(res, 200, { result: r, llm: publicLlm() });
      return true;
    }
    if (p === '/api/doctor/llm/key') {
      let removed;
      try { removed = removeProviderKey(provider); } catch (e) {
        if (CRED_ERR.has(e.code)) { send(res, e.code === 'restrict' ? 500 : 409, { error: e.message, code: e.code, llm: publicLlm() }); return true; }
        throw e;
      }
      invalidateDoctor();
      console.log(`[doctor] xoá khoá ${provider} (${removed ? 'đã xoá' : 'không có'})`);
      send(res, 200, { removed, llm: publicLlm() });
      return true;
    }
    try {
      const r = saveProvider({
        provider, kind: body.kind, baseURL: body.baseURL,
        models: body.models && typeof body.models === 'object' ? body.models : {},
        price: body.price && typeof body.price === 'object' ? body.price : {},
        vision: typeof body.vision === 'boolean' ? body.vision : undefined, maxTokens: body.maxTokens,
        key: typeof body.key === 'string' ? body.key : undefined,
      });
      invalidateDoctor();
      console.log(`[doctor] lưu nhà cung cấp AI: ${provider}${r.keySaved ? ' + khoá mới' : ''}${r.keyCleared ? ' (đổi host: đã bỏ khoá cũ)' : ''}; đang dùng: ${activeProviderId()}`);
      send(res, 200, { saved: true, ...r, llm: publicLlm() });
    } catch (e) {
      if (e instanceof LLMError) { send(res, 400, { error: e.message, code: e.code }); return true; }
      if (CRED_ERR.has(e.code)) { send(res, e.code === 'restrict' ? 500 : 409, { error: e.message, code: e.code, llm: publicLlm() }); return true; }
      throw e;
    }
    return true;
  }
  send(res, 404, { error: 'không có API này' });
  return true;
}
let lastLlmOp = 0;
const CRED_ERR = new Set(['cred_corrupt', 'cred_unreadable', 'restrict']); // lỗi file khoá: báo lên UI, không ghi đè
