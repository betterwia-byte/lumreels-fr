// REST cho "Giọng của tôi" (giọng nhân bản). server/server.mjs gọi handleVoiceRoute trước các route khác.
//   GET    /api/voices/mine                 → {voices[], support{vieneu, whisper}, limits}
//   POST   /api/voices/mine                 → multipart: name, consent=1, refText?, audio=<file> (wav/mp3/m4a/ogg/webm, 10 s – 3 phút, ≤ 30 MB)
//                                             202 + giọng ở trạng thái "processing"; xong thì "ready" (có sample.wav)
//   PATCH  /api/voices/mine/:id             → JSON {name?, refText?}
//   DELETE /api/voices/mine/:id
//   GET    /api/voices/mine/:id/sample.wav  (câu nghe thử) · /ref.wav (đoạn mẫu đã chọn)
// Lệnh ghi chặn Origin lạ. Id chỉ nhận dạng vc-<8 hex> (không thành đường dẫn khác được).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseMultipart, originOk, sendAndClose } from '../edit/http.mjs';
import { VOICES_DIR, CLONE_ID_RE, NAME_MAX, readClone, listClones, cloneView, cloneDir, renameClone, setRefText, deleteClone, markStaleClones, cleanName } from '../engine/audio/voice-store.mjs';
import { prepareClone, finishClone, activeClones, cloneSupport, CLONE_LIMITS, CLONE_EXT } from '../engine/audio/voice-clone.mjs';

const httpErr = (code, msg) => Object.assign(new Error(msg), { code });
const CONSENT_OK = (v) => v === '1' || v === 'true' || v === 'on';
let uploading = false;

export function initVoices() { markStaleClones(activeClones); }

/** Trả true nếu đã xử lý route. */
export async function handleVoiceRoute(req, res, p, { send, readBody, serveFile, allowedHosts }) {
  if (p !== '/api/voices/mine' && !p.startsWith('/api/voices/mine/')) return false;
  if (['POST', 'DELETE', 'PUT', 'PATCH'].includes(req.method) && !originOk(req, allowedHosts)) { sendAndClose(res, req, send, 403, { error: 'origin không hợp lệ' }); return true; }

  if (p === '/api/voices/mine') {
    if (req.method === 'GET') {
      const sup = cloneSupport();
      send(res, 200, { voices: listClones().map(cloneView), support: { vieneu: sup.vieneu, whisper: sup.whisper }, limits: { ...CLONE_LIMITS, nameMax: NAME_MAX, ext: [...CLONE_EXT] } });
      return true;
    }
    if (req.method === 'POST') { await createFromUpload(req, res, send); return true; }
    send(res, 405, { error: 'method' });
    return true;
  }

  const m = /^\/api\/voices\/mine\/([^/]*)(?:\/([^/]*))?$/.exec(p);
  if (!m || !CLONE_ID_RE.test(m[1])) { send(res, 400, { error: 'id giọng không hợp lệ' }); return true; }
  const id = m[1];
  if (m[2] !== undefined) {
    if (!['sample.wav', 'ref.wav'].includes(m[2]) || !['GET', 'HEAD'].includes(req.method)) { send(res, 404, { error: 'không thấy file' }); return true; }
    if (!readClone(id)) { send(res, 404, { error: 'không thấy giọng' }); return true; }
    serveFile(req, res, cloneDir(id), m[2]);
    return true;
  }
  try {
    if (req.method === 'GET') {
      const v = cloneView(readClone(id));
      send(res, v ? 200 : 404, v || { error: 'không thấy giọng' });
    } else if (req.method === 'PATCH') {
      const body = await readBody(req, 8 * 1024);
      if (!readClone(id)) throw httpErr(404, 'không thấy giọng');
      if (body.name === undefined && body.refText === undefined) throw httpErr(400, 'cần name hoặc refText');
      if (body.name !== undefined) renameClone(id, body.name);
      if (body.refText !== undefined) setRefText(id, body.refText);
      send(res, 200, cloneView(readClone(id)));
    } else if (req.method === 'DELETE') {
      if (activeClones.has(id)) throw httpErr(409, 'giọng đang xử lý, chờ xong rồi xoá');
      deleteClone(id);
      send(res, 200, { ok: true, id });
    } else send(res, 405, { error: 'method' });
  } catch (e) {
    send(res, Number.isInteger(e.code) ? e.code : 400, { error: e.message });
  }
  return true;
}

async function createFromUpload(req, res, send) {
  const ct = String(req.headers['content-type'] || '');
  if (!/^multipart\/form-data/i.test(ct)) { sendAndClose(res, req, send, 415, { error: 'cần multipart/form-data (trường audio + name + consent)' }); return; }
  const len = Number(req.headers['content-length']);
  const maxBody = CLONE_LIMITS.maxBytes + 256 * 1024;
  if (!Number.isFinite(len) || len <= 0) { sendAndClose(res, req, send, 411, { error: 'cần Content-Length (trình duyệt tự gửi)' }); return; }
  if (len > maxBody) { sendAndClose(res, req, send, 413, { error: 'File quá lớn (tối đa 30 MB)' }); return; }
  if (!cloneSupport().vieneu) { sendAndClose(res, req, send, 503, { error: 'Máy chưa có VieNeu-TTS (pip install vieneu) nên chưa nhân bản giọng được' }); return; }
  if (uploading) { sendAndClose(res, req, send, 429, { error: 'Đang nhận 1 giọng khác, chờ xong rồi gửi tiếp' }); return; }
  uploading = true;
  const tmp = path.join(VOICES_DIR, '_upload-' + crypto.randomBytes(4).toString('hex'));
  try {
    fs.mkdirSync(tmp, { recursive: true });
    const { fields, files } = await parseMultipart(req, {
      maxBytes: maxBody,
      tooBig: 'File quá lớn (tối đa 30 MB)',
      fileTarget: (field, filename, early) => {
        if (field !== 'audio') return null;
        // trường chữ gửi trước file → kiểm luôn, khỏi nhận cả file mới báo lỗi
        if (early.name !== undefined) cleanName(early.name);
        if (early.consent !== undefined && !CONSENT_OK(early.consent)) throw httpErr(400, 'Cần tick xác nhận: đây là giọng của bạn, hoặc bạn được người đó cho phép dùng');
        const ext = path.extname(filename).toLowerCase();
        if (!CLONE_EXT.has(ext)) throw httpErr(415, `Định dạng ${ext || '?'} chưa hỗ trợ (wav, mp3, m4a, ogg, webm)`);
        return path.join(tmp, 'upload' + ext);
      },
    });
    if (!files.audio?.size) throw httpErr(400, 'Thiếu file âm thanh');
    if (files.audio.size > CLONE_LIMITS.maxBytes) throw httpErr(413, 'File quá lớn (tối đa 30 MB)');
    const meta = await prepareClone({ src: files.audio.path, filename: files.audio.filename, name: fields.name, consent: fields.consent, refText: fields.refText });
    uploading = false;
    finishClone(meta.id, { log: (l) => console.log('[voice] ' + l) }).catch((e) => console.error('[voice]', meta.id, e.message));
    send(res, 202, cloneView(readClone(meta.id)));
  } catch (e) {
    uploading = false;
    const code = Number.isInteger(e.code) ? e.code : 422;
    if (!res.headersSent) { if (req.complete) send(res, code, { error: e.message }); else sendAndClose(res, req, send, code, { error: e.message }); }
  } finally {
    uploading = false;
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
