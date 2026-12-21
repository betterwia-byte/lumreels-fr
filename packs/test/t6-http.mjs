// T6 (P2 gói mẫu): REST packs/http.mjs trên 1 server ĐANG CHẠY với LUMREELS_HOME tạm (không đụng ~/.lumreels thật).
//   PORT=4480 LUMREELS_HOME=<thư mục tạm> node server/server.mjs      rồi      node packs/test/t6-http.mjs 4480
// Kiểm: Origin lạ → 403 cho inspect/install/export/xoá; inspect không ghi gì vào packs/; install cần đúng fileSha256 đã xem;
//       cài trùng → 409; gói tên <img onerror> bị từ chối và chữ trả về chỉ là dữ liệu; ảnh webp + nosniff;
//       /api/templates có mẫu gói với nhãn nguồn; xuất gói "Của tôi" rồi đọc lại được; tác giả dành riêng → 400; gỡ → 404 sau đó.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { check, info, done, ROOT } from './helpers.mjs';
import { readPack } from '../pack.mjs';

const PORT = Number(process.argv[2]) || 4480;
const HOST = `127.0.0.1:${PORT}`;
const SELF = `http://${HOST}`;
const PACK = path.join(ROOT, '_final', '14-goi-mau', 'thu.goi-thu-1.0.0.lumpack');

function req({ method = 'GET', p, headers = {}, body }) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, method, path: p, headers: { Host: HOST, ...headers } }, (res) => {
      const c = []; res.on('data', (d) => c.push(d));
      res.on('end', () => { const b = Buffer.concat(c); let j = null; try { j = JSON.parse(b.toString('utf8')); } catch { /* không phải JSON */ } resolve({ code: res.statusCode, headers: res.headers, buf: b, json: j }); });
    });
    r.on('error', (e) => resolve({ code: -1, json: { error: e.message }, headers: {}, buf: Buffer.alloc(0) }));
    r.end(body);
  });
}
function multipart(buf, name = 'pack.lumpack') {
  const b = 'LumT6Boundary';
  const body = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/json\r\n\r\n`), buf, Buffer.from(`\r\n--${b}--\r\n`)]);
  return { body, headers: { 'Content-Type': `multipart/form-data; boundary=${b}`, 'Content-Length': String(body.length) } };
}
const inspect = (buf, origin = SELF) => { const m = multipart(buf); return req({ method: 'POST', p: '/api/packs/inspect', headers: { ...m.headers, Origin: origin }, body: m.body }); };
const json = (method, p, obj, origin = SELF) => { const body = Buffer.from(JSON.stringify(obj)); return req({ method, p, headers: { 'Content-Type': 'application/json', 'Content-Length': String(body.length), Origin: origin }, body }); };

const list0 = await req({ p: '/api/packs' });
if (list0.code !== 200) { console.log(`Không gọi được ${SELF}/api/packs (${list0.code}). Chạy server với LUMREELS_HOME tạm trước.`); process.exit(2); }
if (list0.json.packs.some((x) => x.id === 'thu.goi-thu')) { console.log('Gói thu.goi-thu đang cài trên server này: gỡ trước rồi chạy lại.'); process.exit(2); }
const buf = fs.readFileSync(PACK);

// ---- Origin lạ ----
for (const [what, r] of [
  ['inspect', await inspect(buf, 'https://evil.example')],
  ['install', await json('POST', '/api/packs/install', { fileSha256: 'a'.repeat(64) }, 'https://evil.example')],
  ['export', await json('POST', '/api/packs/export', { id: 'a.b' }, 'https://evil.example')],
  ['gỡ gói', await req({ method: 'DELETE', p: '/api/packs/thu.goi-thu', headers: { Origin: 'null' } })],
  ['tạo job', await json('POST', '/api/jobs', { templateId: '009', content: 'xin chào các bạn' }, 'https://evil.example')],
]) check(r.code === 403, `Origin lạ → ${what}: 403`, `${r.code}`);

// ---- inspect: không ghi gì, trả dữ liệu ----
const before = (await req({ p: '/api/packs' })).json.packs.length;
const ins = await inspect(buf);
check(ins.code === 200 && ins.json.ok && ins.json.canInstall, 'inspect gói thử: 200, qua kiểm, cài được', `${ins.code} ${ins.json?.errors?.[0] || ''}`);
check((await req({ p: '/api/packs' })).json.packs.length === before, 'inspect không cài gì');
check(ins.json.items.every((x) => typeof x.text === 'string' && x.text.length > 100), 'inspect trả nguyên văn từng mục để đọc');
const pv = ins.json.items.find((x) => x.thumb);
if (pv) {
  const im = await req({ p: pv.thumb });
  check(im.code === 200 && im.headers['content-type'] === 'image/webp' && im.headers['x-content-type-options'] === 'nosniff', 'ảnh xem trước: image/webp + nosniff');
}

// ---- install ----
check((await json('POST', '/api/packs/install', { fileSha256: 'b'.repeat(64) })).code === 410, 'install với sha chưa xem → 410');
const noCt = await req({ method: 'POST', p: '/api/packs/install', headers: { 'Content-Type': 'text/plain', Origin: SELF }, body: JSON.stringify({ fileSha256: ins.json.fileSha256 }) });
check(noCt.code === 415, 'install không phải application/json → 415', `${noCt.code}`);
const inst = await json('POST', '/api/packs/install', { fileSha256: ins.json.fileSha256 });
check(inst.code === 201 && inst.json.id === 'thu.goi-thu', 'install đúng bản đã xem → 201', `${inst.code} ${inst.json?.error || ''}`);
const again = await inspect(buf);
check(again.json.install.state === 'installed' && !again.json.canInstall, 'xem lại gói đã cài: state installed, không cài lại được');
check((await json('POST', '/api/packs/install', { fileSha256: again.json.fileSha256 })).code === 409, 'cài lại cùng phiên bản → 409');

// ---- nhãn nguồn ở danh sách mẫu + cách dựng ----
const tpls = (await req({ p: '/api/templates' })).json;
const mine = tpls.find((x) => x.id === 'thu.goi-thu/mau-045');
check(!!mine && mine.source === 'pack' && mine.restricted === true && /^\/pack-thumbs\/thu\.goi-thu\/template-mau-045\.webp$/.test(mine.thumb), '/api/templates có mẫu gói: source pack, restricted, ảnh /pack-thumbs/…');
check(tpls.filter((x) => x.source === 'builtin').length >= 143, '/api/templates vẫn đủ mẫu gốc (source builtin)');
const th = await req({ p: mine.thumb });
check(th.code === 200 && th.headers['content-type'] === 'image/webp', 'ảnh mẫu gói phục vụ được (image/webp)');
check((await req({ p: '/pack-thumbs/thu.goi-thu/template-..%2F..%2Fx.webp' })).code === 404, 'ảnh gói: đường dẫn lạ → 404');
const eo = (await req({ p: '/api/edit-options' })).json;
const st = eo?.styles?.find((x) => x.id === 'thu.goi-thu/sach-gon');
check(!!st && st.source === 'pack', '/api/edit-options có cách dựng của gói, source pack', st ? st.thumb : 'không thấy');

// ---- gói có HTML trong tên: bị từ chối, chữ chỉ là dữ liệu ----
const j = JSON.parse(buf.toString('utf8'));
const evil = Buffer.from(JSON.stringify({ ...j, id: 'xss.ten-goi', name: '<img src=x onerror=alert(1)>', author: { name: '<script>alert(2)</script>' } }));
const ev = await inspect(evil);
check(ev.code === 200 && !ev.json.ok && ev.json.code === 'rejected' && !ev.json.canInstall, 'gói tên <img onerror>: bị từ chối (rejected), không cài được');
check(ev.json.pack?.name === '<img src=x onerror=alert(1)>', 'tên trả về nguyên chữ (UI đưa vào textContent)');
check((await json('POST', '/api/packs/install', { fileSha256: ev.json.fileSha256 })).code === 422, 'cố cài gói bị từ chối → 422');
const notPack = await inspect(Buffer.from('xin chào, không phải JSON'));
check(notPack.json?.code === 'not-pack', 'file không phải gói → code not-pack', `${notPack.code} ${notPack.json?.code}`);

// ---- xuất gói ----
const exRes = await json('POST', '/api/packs/export', { id: 'local.thu', name: 'x', author: 'y', items: ['template:thu.goi-thu/mau-045'] });
check(exRes.code === 400, 'xuất với tác giả dành riêng "local" → 400');
const ex = await json('POST', '/api/packs/export', { id: 'nguoi-thu.goi-xuat', name: 'Gói xuất thử', author: 'Người thử', license: 'CC-BY-4.0', version: '1.0.0', items: ['template:thu.goi-thu/mau-045', 'style:thu.goi-thu/sach-gon'] });
const back = ex.code === 200 ? readPack(ex.buf) : null;
check(ex.code === 200 && /attachment; filename="nguoi-thu\.goi-xuat-1\.0\.0\.lumpack"/.test(ex.headers['content-disposition'] || '') && back && !back.report.errors.length && back.items.length === 2,
  'xuất gói → file .lumpack đọc lại được, 2 mục, 0 lỗi', `${ex.code} ${back?.report.errors[0] || ''}`);

// ---- gỡ ----
check((await req({ method: 'DELETE', p: '/api/packs/thu.goi-thu/items/template/mau-045', headers: { Origin: SELF } })).code === 400, 'xoá 1 mục của gói cộng đồng → 400 (chỉ gỡ cả gói)');
const rm = await req({ method: 'DELETE', p: '/api/packs/thu.goi-thu', headers: { Origin: SELF } });
check(rm.code === 200, 'gỡ gói → 200');
check(!(await req({ p: '/api/templates' })).json.some((x) => x.id === 'thu.goi-thu/mau-045'), 'gỡ xong: mẫu gói biến khỏi /api/templates');
check((await req({ method: 'DELETE', p: '/api/packs/thu.goi-thu', headers: { Origin: SELF } })).code === 404, 'gỡ lần 2 → 404');
info(`server ${SELF}`);
done('T6');
