// Khoá Anthropic người dùng nhập trong app (màn "Kiểm tra máy"), lưu ngoài repo: <LUMREELS_HOME|~/.lumreels>/credentials.json.
// Thứ tự ưu tiên (config.mjs áp lúc khởi động và mỗi lần lưu/xoá):
//   1. khoá nhập trong app (file này)  2. biến môi trường ANTHROPIC_API_KEY của tiến trình  3. ANTHROPIC_API_KEY trong .env ở gốc repo
// KHÔNG BAO GIỜ ghi khoá ra log/response: ra ngoài chỉ có 4 ký tự cuối (keyHint).
// File: POSIX chmod 600; Windows icacls bỏ quyền kế thừa, chỉ cấp cho người dùng hiện tại (+ SYSTEM).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

export const userHome = () => path.resolve(process.env.LUMREELS_HOME || path.join(os.homedir(), '.lumreels'));
export const credFile = () => path.join(userHome(), 'credentials.json');

/** Khoá trông hợp lệ về hình thức (không gọi mạng): 20–300 ký tự, không khoảng trắng, không ký tự điều khiển. */
export function keyShapeOk(k) {
  return typeof k === 'string' && /^[\x21-\x7e]{20,300}$/.test(k);
}
/** Chỉ 4 ký tự cuối, để người dùng nhận ra khoá nào đang dùng. Khoá ngắn (< 16 ký tự) không lộ ký tự nào. */
export const keyHint = (k) => (!k ? null : String(k).length < 16 ? '••••' : '…' + String(k).slice(-4));
const fp = (k) => crypto.createHash('sha256').update(String(k)).digest('hex').slice(0, 16);

/**
 * ANTHROPIC_BASE_URL (nếu có) qua cùng luật với base URL nhà cung cấp: https://, hoặc http:// chỉ cho localhost;
 * không user:pass, không ?query/#. Trả URL (không "/" cuối), mặc định https://api.anthropic.com; sai luật → null (không gửi khoá).
 */
export function anthropicBaseURL() {
  const raw = String(process.env.ANTHROPIC_BASE_URL || '').trim();
  if (!raw) return 'https://api.anthropic.com';
  try {
    const u = new URL(raw);
    const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(u.hostname);
    if (!(u.protocol === 'https:' || (u.protocol === 'http:' && local)) || u.username || u.password || u.search || u.hash) return null;
    return (u.origin + u.pathname).replace(/\/+$/, '');
  } catch { return null; }
}

// File hỏng (không phải JSON): đổi tên thành credentials.json.corrupt-<thời điểm> để không ghi đè mất khoá, và nhớ để báo lên UI.
let corrupt = null; // { file, at }
/** File khoá hỏng đã được dời đi (để Kiểm tra máy báo), hoặc null. */
export const credCorruption = () => corrupt;
/**
 * Đọc credentials.json. Không có file → {}. JSON hỏng → dời file sang .corrupt-<ts>, trả {}.
 * Lỗi đọc khác (quyền, khoá file…): forWrite → ném lỗi (KHÔNG ghi đè), đọc thường → {}.
 */
function readCred({ forWrite = false } = {}) {
  const file = credFile();
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return {};
    if (forWrite) throw Object.assign(new Error('Không đọc được file khoá ~/.lumreels/credentials.json (' + e.code + '), không ghi đè.'), { code: 'cred_unreadable' });
    return {};
  }
  try {
    const j = JSON.parse(text);
    if (j && typeof j === 'object' && !Array.isArray(j)) return j;
  } catch { /* hỏng → dời đi bên dưới */ }
  const moved = `${file}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  try { fs.renameSync(file, moved); corrupt = { file: path.basename(moved), at: new Date().toISOString() }; } catch (e) {
    throw Object.assign(new Error('File khoá ~/.lumreels/credentials.json bị hỏng và không dời đi được, không ghi đè.'), { code: 'cred_corrupt' });
  }
  return {};
}

/** Siết quyền file chỉ chủ sở hữu đọc/ghi. Trả true nếu làm được. */
function restrict(file) {
  if (process.platform !== 'win32') { try { fs.chmodSync(file, 0o600); return true; } catch { return false; } }
  const user = process.env.USERDOMAIN && process.env.USERNAME ? `${process.env.USERDOMAIN}\\${process.env.USERNAME}` : process.env.USERNAME;
  if (!user) return false;
  const r = spawnSync('icacls', [file, '/inheritance:r', '/grant:r', `${user}:(R,W,D)`, '/grant:r', '*S-1-5-18:(F)'], { windowsHide: true, encoding: 'utf8', timeout: 10000 });
  return r.status === 0;
}

/** File khoá có đang chỉ người dùng đọc được không: true | false | null (không có file / không kiểm được). */
export function credFileRestricted() {
  const file = credFile();
  if (!fs.existsSync(file)) return null;
  if (process.platform !== 'win32') { try { return (fs.statSync(file).mode & 0o077) === 0; } catch { return null; } }
  const r = spawnSync('icacls', [file], { windowsHide: true, encoding: 'utf8', timeout: 10000 });
  if (r.status !== 0) return null;
  const out = String(r.stdout || '');
  // còn quyền kế thừa (I) hoặc cấp cho nhóm rộng → chưa siết
  if (/\(I\)/.test(out) || /Everyone|\\Users:|Authenticated Users|BUILTIN\\/i.test(out) || /\*S-1-1-0|\*S-1-5-11|\*S-1-5-32-545/.test(out)) return false;
  return true;
}

/**
 * Ghi đè toàn bộ credentials.json nguyên tử (file tạm đã siết quyền → đổi tên). Trả true nếu file cuối siết được quyền.
 * Không siết được quyền file tạm → xoá file tạm, ném lỗi code 'restrict' (không ghi khoá ra file người khác đọc được).
 */
function writeCred(data) {
  fs.mkdirSync(userHome(), { recursive: true });
  const file = credFile();
  if (!Object.keys(data).length) { fs.rmSync(file, { force: true }); return true; }
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  if (!restrict(tmp)) {
    fs.rmSync(tmp, { force: true });
    throw Object.assign(new Error('Không khoá được quyền file khoá (chỉ tài khoản của bạn đọc được), nên không lưu. Dùng biến môi trường thay thế.'), { code: 'restrict' });
  }
  fs.renameSync(tmp, file);
  return restrict(file);
}

// ---- nhà cung cấp AI bên thứ 3 (generator/llm.mjs): cài đặt + mỗi nhà 1 khoá, cùng file, cùng cách siết quyền ----
//   credentials.json: { llm: { active, providers: { <id>: {kind, baseURL, models, price, vision, maxTokens} } },
//                       llmKeys: { <id>: { key, origin, savedAt } } }
//   origin = scheme://host:port của base URL lúc lưu khoá: đổi base URL sang host khác thì khoá cũ KHÔNG được gửi tới host mới.
/** Khoá nhà cung cấp hợp lệ về hình thức: 8–500 ký tự in được, không khoảng trắng. */
export const providerKeyShapeOk = (k) => typeof k === 'string' && /^[\x21-\x7e]{8,500}$/.test(k);
/** Cài đặt nhà cung cấp (không có khoá). */
export function readLlmSettings() {
  const l = readCred().llm;
  return l && typeof l === 'object' ? { active: typeof l.active === 'string' ? l.active : null, providers: l.providers && typeof l.providers === 'object' ? l.providers : {} } : { active: null, providers: {} };
}
/** Ghi cài đặt nhà cung cấp. Trả { restricted }. */
export function saveLlmSettings(settings) {
  const data = readCred({ forWrite: true });
  data.llm = { active: settings.active || null, providers: settings.providers || {} };
  return { restricted: writeCred(data) };
}
/** { key, origin } của 1 nhà cung cấp, hoặc null. */
export function readProviderKey(id) {
  const all = readCred().llmKeys;
  const e = all && typeof all === 'object' && Object.hasOwn(all, id) ? all[id] : null; // 'constructor'/'__proto__' không lọt
  return e && providerKeyShapeOk(e.key) ? { key: e.key, origin: typeof e.origin === 'string' ? e.origin : null } : null;
}
/** Danh sách id nhà cung cấp có khoá + 4 ký tự cuối (không bao giờ trả khoá). */
export function providerKeyHints() {
  const out = {};
  for (const [id, e] of Object.entries(readCred().llmKeys || {})) if (e && providerKeyShapeOk(e.key)) out[id] = { hint: keyHint(e.key), origin: e.origin || null };
  return out;
}
export function saveProviderKey(id, key, origin) {
  const k = String(key || '').trim();
  if (!providerKeyShapeOk(k)) throw new Error('Khoá không đúng dạng (8–500 ký tự, không có dấu cách)');
  const data = readCred({ forWrite: true });
  data.llmKeys = { ...(data.llmKeys || {}), [id]: { key: k, origin, savedAt: new Date().toISOString() } };
  return { hint: keyHint(k), restricted: writeCred(data) };
}
export function removeProviderKey(id) {
  const data = readCred({ forWrite: true });
  if (!data.llmKeys || !Object.hasOwn(data.llmKeys, id)) return false;
  delete data.llmKeys[id];
  if (!Object.keys(data.llmKeys).length) delete data.llmKeys;
  writeCred(data);
  return true;
}

// ---- khoá cảnh miễn phí (b-roll: Pexels, Pixabay — edit/broll-stock.mjs): cùng file, cùng cách siết quyền ----
//   credentials.json: { brollKeys: { pexels: { key, origin: 'https://api.pexels.com', savedAt }, pixabay: {…} } }
//   origin gắn lúc lưu: chỉ gửi khoá tới đúng origin đó (đổi địa chỉ API trong code thì khoá cũ không đi theo).
export const BROLL_PROVIDERS = Object.freeze({ pexels: 'https://api.pexels.com', pixabay: 'https://pixabay.com' });
/** Khoá cảnh miễn phí hợp lệ về hình thức: 10–200 ký tự chữ/số/gạch, không khoảng trắng. */
export const brollKeyShapeOk = (k) => typeof k === 'string' && /^[A-Za-z0-9_-]{10,200}$/.test(k);
/** { key, origin } của 1 nguồn cảnh, chỉ khi origin đã lưu khớp origin chính thức; không thì null. */
export function readBrollKey(provider) {
  if (!Object.hasOwn(BROLL_PROVIDERS, provider)) return null;
  const all = readCred().brollKeys;
  const e = all && typeof all === 'object' && Object.hasOwn(all, provider) ? all[provider] : null;
  if (!e || !brollKeyShapeOk(e.key) || e.origin !== BROLL_PROVIDERS[provider]) return null;
  return { key: e.key, origin: e.origin };
}
/** Nguồn nào đã có khoá + 4 ký tự cuối (không bao giờ trả khoá). */
export function brollKeyHints() {
  const out = {};
  for (const p of Object.keys(BROLL_PROVIDERS)) { const k = readBrollKey(p); out[p] = k ? { saved: true, hint: keyHint(k.key) } : { saved: false, hint: null }; }
  return out;
}
export function saveBrollKey(provider, key) {
  if (!Object.hasOwn(BROLL_PROVIDERS, provider)) throw new Error('nguồn cảnh không hợp lệ');
  const k = String(key || '').trim();
  if (!brollKeyShapeOk(k)) throw Object.assign(new Error('Khoá không đúng dạng (10–200 ký tự chữ/số, không có dấu cách)'), { code: 'shape' });
  const data = readCred({ forWrite: true });
  data.brollKeys = { ...(data.brollKeys || {}), [provider]: { key: k, origin: BROLL_PROVIDERS[provider], savedAt: new Date().toISOString() } };
  return { hint: keyHint(k), restricted: writeCred(data) };
}
export function removeBrollKey(provider) {
  const data = readCred({ forWrite: true });
  if (!data.brollKeys || !Object.hasOwn(data.brollKeys, provider)) return false;
  delete data.brollKeys[provider];
  if (!Object.keys(data.brollKeys).length) delete data.brollKeys;
  writeCred(data);
  return true;
}

/** Khoá đã lưu trong app, hoặc null. */
export function readUserKey() {
  const k = readCred().anthropicApiKey;
  return keyShapeOk(k) ? k : null;
}

/** Lưu khoá (ghi đè). Trả { hint, restricted }. */
export function saveUserKey(key) {
  const k = String(key || '').trim();
  if (!keyShapeOk(k)) throw new Error('Khoá không đúng dạng (20–300 ký tự, không có dấu cách)');
  const data = { ...readCred({ forWrite: true }), anthropicApiKey: k, savedAt: new Date().toISOString() };
  const restricted = writeCred(data);
  return { hint: keyHint(k), restricted };
}

/** Xoá khoá đã lưu trong app (giữ các mục khác của credentials.json nếu có; ghi nguyên tử). */
export function removeUserKey() {
  const data = readCred({ forWrite: true });
  if (!('anthropicApiKey' in data)) return false;
  delete data.anthropicApiKey; delete data.savedAt;
  writeCred(data);
  return true;
}

// ---- kiểm khoá bằng API rẻ nhất: GET /v1/models?limit=1 (không tốn token) ----
const cache = new Map(); // fingerprint → { at, result }
const CACHE_MS = 10 * 60 * 1000;

/**
 * Kiểm khoá với Anthropic. Trả { valid: true|false|null, status, code, checkedAt }
 *   valid null = không kết luận được (mất mạng, máy chủ lỗi, quá tải).
 *   code: ok | invalid (401) | forbidden (403) | rate_limited (429) | network | server | unknown
 * Không ném lỗi, không đưa khoá vào kết quả.
 */
export async function checkKey(key, { fresh = false, timeoutMs = 10000 } = {}) {
  if (!key) return { valid: false, status: null, code: 'missing', checkedAt: new Date().toISOString() };
  const f = fp(key);
  const hit = cache.get(f);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.result;
  const base = anthropicBaseURL();
  if (!base) return { valid: null, status: null, code: 'bad_url', checkedAt: new Date().toISOString() }; // ANTHROPIC_BASE_URL sai luật: không gửi khoá
  let result;
  try {
    const r = await fetch(`${base}/v1/models?limit=1`, {
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      signal: AbortSignal.timeout(timeoutMs), redirect: 'manual', // không theo chuyển hướng: khoá không đi sang host khác
    });
    const s = r.status;
    const code = s === 200 ? 'ok' : s === 401 ? 'invalid' : s === 403 ? 'forbidden' : s === 429 ? 'rate_limited' : s >= 500 ? 'server' : 'unknown';
    // 429: khoá đúng nhưng đang bị giới hạn → vẫn coi là hợp lệ
    result = { valid: s === 200 || s === 429 ? true : s === 401 || s === 403 ? false : null, status: s, code, checkedAt: new Date().toISOString() };
    try { await r.body?.cancel(); } catch { /* bỏ qua */ }
  } catch {
    result = { valid: null, status: null, code: 'network', checkedAt: new Date().toISOString() };
  }
  if (result.valid !== null) cache.set(f, { at: Date.now(), result });
  return result;
}
/** Kết quả kiểm gần nhất của 1 khoá (không gọi mạng), hoặc null. */
export function cachedCheck(key) {
  const hit = key && cache.get(fp(key));
  return hit && Date.now() - hit.at < CACHE_MS ? hit.result : null;
}
/** Ghi nhận khoá vừa bị API trả 401/403 lúc dựng (để Kiểm tra máy báo đúng mà không cần gọi lại). */
export function markKeyRejected(key, status) {
  if (key) cache.set(fp(key), { at: Date.now(), result: { valid: false, status, code: status === 403 ? 'forbidden' : 'invalid', checkedAt: new Date().toISOString() } });
}
