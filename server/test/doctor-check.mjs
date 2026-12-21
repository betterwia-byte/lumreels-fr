#!/usr/bin/env node
// Kiểm "Kiểm tra máy" (server/doctor.mjs) + nhập khoá trong app (generator/user-key.mjs), không gọi Anthropic thật:
//   - máy chủ Anthropic giả (ANTHROPIC_BASE_URL): khoá GOOD → 200, khoá khác → 401
//   - bật 1 server LumReels riêng (cổng 4473, LUMREELS_HOME tạm, không có .env key, không thấy Claude Code)
//   - GET /api/doctor đúng dạng; khoá giả → báo không hợp lệ; khoá đúng → AI dựng cảnh đạt; xoá khoá
//   - không response/log nào chứa khoá; chỉ lộ 4 ký tự cuối; file khoá chỉ người dùng đọc được (Windows: icacls)
//   - runApi gặp 401 → authError + câu dễ hiểu
//   node server/test/doctor-check.mjs           (mọi phần, không cần mạng)
//   node server/test/doctor-check.mjs --live    (thêm: khoá giả gọi api.anthropic.com thật → 401 = không hợp lệ)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PORT = 4473;
const FAKE = 'sk-ant-api03-FAKEdoctorCheck0000000000000000000000-zzQ1';
const GOOD = 'sk-ant-api03-GOODdoctorCheck111111111111111111111111-ok77';
let fail = 0; let pass = 0;
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, extra); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const leaks = (s) => s.includes(FAKE) || s.includes(GOOD) || /sk-ant-[A-Za-z0-9_-]{12,}/.test(s);

// ---- máy chủ Anthropic giả ----
const seen = [];
const mock = http.createServer((req, res) => {
  const k = req.headers['x-api-key'];
  seen.push(`${req.method} ${req.url.split('?')[0]}`);
  req.resume();
  if (k === GOOD && req.url.startsWith('/v1/models')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"data":[{"id":"claude-haiku-5-5"}],"has_more":true}'); }
  res.writeHead(401, { 'content-type': 'application/json' });
  res.end('{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}');
});
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
const MOCK = `http://127.0.0.1:${mock.address().port}`;

// .env của repo: không đọc nội dung, chỉ so mtime + cỡ trước/sau
const envStamp = () => { try { const st = fs.statSync(path.join(ROOT, '.env')); return `${st.mtimeMs}:${st.size}`; } catch { return 'none'; } };
const ENV_BEFORE = envStamp();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lumreels-doctor-'));
const fakeHome = path.join(tmp, 'home'); fs.mkdirSync(fakeHome);
const lrHome = path.join(tmp, 'lumreels');

// ---- 1. runApi gặp 401 (trong tiến trình này, không đụng .env: đặt khoá trước khi nạp config) ----
process.env.LUMREELS_HOME = lrHome;
process.env.ANTHROPIC_API_KEY = FAKE;
process.env.ANTHROPIC_BASE_URL = MOCK;
const { runApi, authMessage } = await import('../../generator/api.mjs');
const { keyInfo } = await import('../../generator/config.mjs');
const { keyShapeOk, keyHint } = await import('../../generator/user-key.mjs');
ok(keyInfo().source === 'env' && keyInfo().hint === '…' + FAKE.slice(-4), 'config: khoá môi trường, chỉ lộ 4 ký tự cuối', JSON.stringify(keyInfo()));
ok(!keyShapeOk('abc') && !keyShapeOk('sk-ant-has space inside 1234567890') && keyShapeOk(FAKE), 'keyShapeOk: lọc khoá sai dạng');
ok(keyHint(FAKE) === '…zzQ1', 'keyHint chỉ 4 ký tự cuối');
const jobDir = path.join(tmp, 'job'); fs.mkdirSync(jobDir);
const r401 = await runApi({ id: 'x', templateId: '009', model: { id: 'claude-haiku-5-5' } }, jobDir, 'test', () => {});
ok(r401.ok === false && r401.authError === true && r401.status === 401, 'runApi: 401 → authError', JSON.stringify({ ok: r401.ok, authError: r401.authError, status: r401.status }));
ok(/không hợp lệ/.test(r401.error) && /Kiểm tra máy/.test(r401.error) && !leaks(r401.error), 'runApi: câu lỗi dễ hiểu, không chứa khoá', r401.error);
ok(/Claude Code/.test(authMessage(401, { claudeAvailable: true })), 'authMessage: có Claude Code → gợi ý chuyển Claude Code');

// V7: Claude Code có lệnh nhưng không đọc được `auth status` → loggedIn null = "Chưa rõ", không tính là dùng được
const fakeClaude = path.join(tmp, 'claude-cu.cmd');
fs.writeFileSync(fakeClaude, '@echo 1.0.0\r\n');
process.env.CLAUDE_BIN = fakeClaude;
const { doctor } = await import('../../server/doctor.mjs');
const dv = await doctor({ deep: true });
const cv = dv.items.find((i) => i.id === 'claude'); const av = dv.items.find((i) => i.id === 'ai');
ok(cv.installed === true && cv.loggedIn === null && cv.status === 'warn' && cv.fix?.cmd === 'claude auth login', 'V7: không đọc được auth status → Claude Code "Chưa rõ" (warn), có lệnh đăng nhập', JSON.stringify(cv));
ok(av.status === 'missing' && av.reason === 'key_invalid' && dv.requiredOk === false, 'V7: Chưa rõ đăng nhập + khoá sai → AI dựng cảnh thiếu, requiredOk=false', JSON.stringify(av));
ok(typeof dv.videosCount === 'number', 'có videosCount (thẻ Video đầu tiên theo video đã ra, không theo job)');
delete process.env.CLAUDE_BIN;

// ---- 2. server riêng ----
const env = { ...process.env, PORT: String(PORT), LUMREELS_SKIP_UPDATE: '1', LUMREELS_HOME: lrHome, ANTHROPIC_API_KEY: '', ANTHROPIC_BASE_URL: MOCK,
  USERPROFILE: fakeHome, HOME: fakeHome, CLAUDE_BIN: path.join(tmp, 'khong-co-claude.exe') };
const srv = spawn(process.execPath, ['server/server.mjs'], { cwd: ROOT, env, windowsHide: true });
let srvLog = '';
srv.stdout.on('data', (d) => { srvLog += d; });
srv.stderr.on('data', (d) => { srvLog += d; });
const H = { Host: `127.0.0.1:${PORT}` };
function req(method, p, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port: PORT, method, path: p, headers: { ...H, ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      let s = ''; res.setEncoding('utf8'); res.on('data', (c) => { s += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(s); } catch { /* không phải JSON */ } resolve({ status: res.statusCode, text: s, json: j }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
try {
  for (let i = 0; i < 60; i++) { try { if ((await req('GET', '/api/version')).status === 200) break; } catch { /* chưa lên */ } await sleep(500); }

  // dạng kết quả
  const d1 = await req('GET', '/api/doctor');
  const j = d1.json || {};
  ok(d1.status === 200, 'GET /api/doctor 200', d1.status);
  const IDS = ['node', 'ffmpeg', 'chrome', 'disk', 'ai', 'apikey', 'claude', 'voice', 'git', 'ollama'];
  ok(Array.isArray(j.items) && IDS.every((id) => j.items.some((i) => i.id === id)), 'đủ 10 mục', (j.items || []).map((i) => i.id).join(','));
  ok((j.items || []).every((i) => ['required', 'optional'].includes(i.level) && ['ok', 'missing', 'warn', 'off', 'bad'].includes(i.status) && (i.fix === null || typeof i.fix === 'object')), 'mỗi mục có level/status/fix đúng dạng');
  ok(['node', 'ffmpeg', 'chrome', 'disk', 'ai'].every((id) => j.items.find((i) => i.id === id)?.level === 'required'), 'node/ffmpeg/chrome/disk/ai là bắt buộc');
  ok(typeof j.requiredOk === 'boolean' && typeof j.jobsCount === 'number' && typeof j.videosCount === 'number' && typeof j.platform === 'string', 'requiredOk/jobsCount/videosCount/platform');
  // V3: GET /api/doctor chỉ nhận từ chính app + cache 30 s
  const ev = await req('GET', '/api/doctor', undefined, { Origin: 'https://evil.example' });
  ok(ev.status === 403, 'V3: GET /api/doctor từ Origin lạ → 403', ev.status);
  const cs = await req('GET', '/api/doctor', undefined, { 'Sec-Fetch-Site': 'cross-site' });
  ok(cs.status === 403, 'V3: GET /api/doctor Sec-Fetch-Site cross-site (img/no-cors) → 403', cs.status);
  const so = await req('GET', '/api/doctor', undefined, { 'Sec-Fetch-Site': 'same-origin', Origin: `http://127.0.0.1:${PORT}` });
  ok(so.status === 200, 'V3: GET từ chính app (same-origin) → 200', so.status);
  const t0 = Date.now(); const c2 = await req('GET', '/api/doctor'); const dt = Date.now() - t0;
  ok(c2.json?.checkedAt === j.checkedAt && dt < 500, 'V3: gọi lại trong 30 s dùng kết quả cache (không spawn lại)', `${dt} ms`);
  ok(j.firstVideo?.templateId === '009' && j.firstVideo.aspect === '9:16' && j.firstVideo.durationS >= 8 && j.firstVideo.durationS <= 15 && /[ạảãàáâậầấẩẫăắằặẳẵ]/.test(j.firstVideo.content?.vi || ''), 'firstVideo: mẫu 009, 9:16, 8–15 s, nội dung tiếng Việt');
  const ai1 = j.items.find((i) => i.id === 'ai');
  ok(j.key?.present === false && ai1.status === 'missing' && j.requiredOk === false, 'không khoá + không Claude Code → AI dựng cảnh thiếu, requiredOk=false', JSON.stringify({ key: j.key, ai: ai1 }));
  ok(j.items.find((i) => i.id === 'claude')?.status === 'off' && j.items.find((i) => i.id === 'claude').fix?.cmd, 'Claude Code chưa cài → có lệnh cài');

  // chặn ghi từ trang lạ, khoá sai dạng
  const bad = await req('POST', '/api/doctor/key', { key: FAKE }, { Origin: 'https://evil.example' });
  ok(bad.status === 403 && !fs.existsSync(path.join(lrHome, 'credentials.json')), 'Origin lạ → 403, không lưu khoá', bad.status);
  await sleep(1600);
  const shape = await req('POST', '/api/doctor/key', { key: 'abc def' });
  ok(shape.status === 400 && shape.json?.code === 'shape', 'khoá sai dạng → 400, code=shape (client tự dịch)', shape.status);
  await sleep(1600);
  const arr = await req('POST', '/api/doctor/key', { key: [FAKE] });
  ok(arr.status === 400, 'khoá gửi dạng mảng → 400', arr.status);
  await sleep(1600);
  const nopfx = await req('POST', '/api/doctor/key', { key: 'abcdefghijklmnopqrstuvwxyz0123456789' });
  ok(nopfx.status === 400, 'khoá không bắt đầu bằng sk-ant- → 400', nopfx.status);

  // khoá giả → không hợp lệ
  await sleep(1600);
  const s1 = await req('POST', '/api/doctor/key', { key: FAKE }, { Origin: `http://127.0.0.1:${PORT}` });
  ok(s1.status === 200 && s1.json?.check?.valid === false && s1.json.check.code === 'invalid' && s1.json.check.status === 401, 'khoá giả → báo không hợp lệ (401)', s1.text.slice(0, 200));
  ok(s1.json?.key?.source === 'app' && s1.json.key.hint === '…' + FAKE.slice(-4), 'nguồn khoá = app, hint 4 ký tự cuối');
  ok(!leaks(s1.text), 'response lưu khoá không chứa khoá');
  const credFile = path.join(lrHome, 'credentials.json');
  ok(fs.existsSync(credFile) && JSON.parse(fs.readFileSync(credFile, 'utf8')).anthropicApiKey === FAKE, 'khoá lưu ở LUMREELS_HOME/credentials.json');
  ok(envStamp() === ENV_BEFORE, 'không đụng .env của repo (chỉ so thời điểm sửa + cỡ file, không đọc nội dung)');
  if (process.platform === 'win32') {
    const acl = spawnSync('icacls', [credFile], { encoding: 'utf8' }).stdout;
    ok(!/Everyone|BUILTIN\\Users|Authenticated Users|Administrators/i.test(acl) && new RegExp(process.env.USERNAME, 'i').test(acl), 'file khoá: chỉ người dùng (+SYSTEM) có quyền', acl.trim());
  } else ok((fs.statSync(credFile).mode & 0o077) === 0, 'file khoá chmod 600');
  ok(s1.json?.restricted === true, 'V4: báo đã siết quyền file khoá (restricted=true)');
  const d2 = await req('GET', '/api/doctor');
  ok(d2.json?.items?.find((i) => i.id === 'apikey')?.fileRestricted === true, 'V4: Kiểm tra máy đọc lại quyền file khoá (fileRestricted=true)');
  ok(d2.json?.items?.find((i) => i.id === 'apikey')?.status === 'bad' && d2.json.items.find((i) => i.id === 'ai').status === 'missing', 'Kiểm tra máy: khoá giả = Sai khoá, AI vẫn thiếu');
  ok(!leaks(d2.text), 'GET /api/doctor không chứa khoá');

  // khoá đúng → đạt
  await sleep(1600);
  const s2 = await req('POST', '/api/doctor/key', { key: GOOD });
  ok(s2.json?.check?.valid === true && s2.json.check.code === 'ok', 'khoá đúng → hợp lệ', s2.text.slice(0, 200));
  const d3 = await req('GET', '/api/doctor');
  const ai3 = d3.json?.items?.find((i) => i.id === 'ai');
  ok(ai3?.status === 'ok' && ai3.value === 'api' && d3.json.items.find((i) => i.id === 'apikey').status === 'ok', 'khoá đúng → AI dựng cảnh đạt qua api');
  const cfg = await req('GET', '/api/config');
  ok(cfg.json?.apiAvailable === true, '/api/config thấy khoá mới ngay, không cần khởi động lại');
  await sleep(1600);
  const t1 = await req('POST', '/api/doctor/key/test');
  ok(t1.json?.check?.valid === true && !leaks(t1.text), 'POST /api/doctor/key/test hợp lệ, không lộ khoá');
  const rate = await req('POST', '/api/doctor/key/test');
  ok(rate.status === 429, 'bấm liên tục → 429', rate.status);
  ok(seen.some((s) => s === 'GET /v1/models'), 'kiểm khoá bằng GET /v1/models (không tốn token)');

  // xoá
  await sleep(1600);
  const del = await req('DELETE', '/api/doctor/key');
  ok(del.json?.removed === true && del.json.key.present === false && !fs.existsSync(credFile), 'DELETE: xoá khoá trong app, file khoá biến mất');
  ok(!leaks(srvLog), 'log server không chứa khoá');
} finally {
  srv.kill();
  mock.close();
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* bỏ qua */ }
}

// ---- 3. (tuỳ chọn) khoá giả với Anthropic thật ----
if (process.argv.includes('--live')) {
  const { checkKey } = await import('../../generator/user-key.mjs');
  delete process.env.ANTHROPIC_BASE_URL;
  const r = await checkKey(FAKE, { fresh: true });
  ok(r.valid === false && r.status === 401, 'live: khoá giả gọi api.anthropic.com → 401, không hợp lệ', JSON.stringify(r));
  await sleep(1500); // Node/Windows: để socket TLS đóng xong trước khi thoát (tránh assert libuv lúc exit)
}

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
