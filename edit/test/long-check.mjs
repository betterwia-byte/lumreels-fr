#!/usr/bin/env node
// Kiểm hàm thuần của "cắt clip dài" (không cần GPU/LLM): ghép chữ các khối, tách câu, chia khúc, kiểm kết quả map/rank,
// khử trùng, bắt mép theo chữ, quyết định cách xử lý, áp lên EDL, link YouTube.
//   node edit/test/long-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { mergeParts, toSentences, chunkSentences, checkMap, dedupe, checkRank, snapEdges, wordAtStart, wordAtEnd, buildMapPrompt, sentOfWord, LEAD, TAIL, gapPad, leadIn, pickTop, MAX_SPAN } from '../long-select.mjs';
import { visualWindow, decideTreat, effectiveTreat, applyTreat, alignRange, refineEdges, frameLevels } from '../long-treat.mjs';
import { parseYouTubeUrl, estimateBytes, needBytesFor } from '../ytdlp.mjs';
import { parseLongParams, localVideoPath, patchCandidate, sumUsage, buildResult, LONGS, newLongId, readLong } from '../long.mjs';
import { longInputFromJson, longInputFromForm, readJsonLimited } from '../long-http.mjs';
import { apiBrokenNow, markApiBroken, resetApiBroken, API_BROKEN_TTL } from '../llm-text.mjs';
import { checkLongForm, checkAddRange, serverErrField } from '../../server/public/studio/long-form.js';

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`); if (!cond) fail++; };
const near = (a, b, tol = 0.011) => Math.abs(a - b) <= tol;

// ---- lời giả: 3 khối, câu 8 chữ (0,3 s/chữ + hở 0,1 s), hở 0,8 s giữa câu; khối 2 nghe trùng 1 chữ ở mép ----
function fakeBlock(start, nSent, k0) {
  const words = []; let t = start;
  for (let s = 0; s < nSent; s++) {
    for (let i = 0; i < 8; i++) { const w = i === 7 ? `từ${k0 + s}.` : i === 0 ? `Câu${k0 + s}` : `chữ${i}`; words.push({ w, s: +t.toFixed(2), e: +(t + 0.3).toFixed(2), p: 0.9 }); t += 0.4; }
    t += 0.8;
  }
  return { start, end: t, words };
}
const b1 = fakeBlock(0, 50, 0); const b2 = fakeBlock(b1.end, 50, 50); const b3 = fakeBlock(b2.end, 50, 100);
b2.words.unshift({ ...b1.words[b1.words.length - 1] }); // trùng ở mép khối
const words = mergeParts([b3, b1, b2]);
ok(words.length === 150 * 8, `mergeParts bỏ chữ trùng mép khối, đúng thứ tự (${words.length} chữ)`);
ok(words.every((w, i) => w.i === i && (i === 0 || w.s >= words[i - 1].s)), 'mergeParts đánh số theo thời gian');
const sents = toSentences(words);
ok(sents.length === 150, `toSentences: 150 câu (có ${sents.length})`);
ok(sents.every((s) => s.to - s.from === 7), 'mỗi câu 8 chữ, mép câu đúng dấu chấm');
ok(near(sents[0].pauseAfter, 0.9), `pauseAfter = khoảng lặng thật (${sents[0].pauseAfter})`);
// câu không dấu: dài > 28 chữ → ngắt ở chỗ lặng dài nhất
const run = []; let t = 0;
for (let i = 0; i < 40; i++) { run.push({ i, w: 'chữ', s: +t.toFixed(2), e: +(t + 0.3).toFixed(2) }); t += i === 19 ? 0.55 : 0.32; }
const long = toSentences(run);
ok(long.length === 2 && long[0].to === 19, `câu dài không dấu ngắt ở chỗ lặng dài nhất (${long.map((s) => s.to).join(',')})`);
// whisper bỏ dấu chấm nhưng viết hoa đầu câu sau chỗ ngắt
const caps = toSentences([{ i: 0, w: 'xin', s: 0, e: 0.3 }, { i: 1, w: 'chào', s: 0.35, e: 0.6 }, { i: 2, w: 'mọi', s: 0.65, e: 0.9 }, { i: 3, w: 'người', s: 0.95, e: 1.2 }, { i: 4, w: 'Hôm', s: 1.5, e: 1.7 }, { i: 5, w: 'nay', s: 1.75, e: 2 }, { i: 6, w: 'VGA', s: 2.3, e: 2.6 }, { i: 7, w: 'mới', s: 2.65, e: 2.9 }]);
ok(caps.length === 2 && caps[0].to === 3, `chữ hoa sau chỗ ngắt = câu mới, chữ viết tắt (VGA) thì không (${caps.map((s) => s.to).join(',')})`);

// ---- chia khúc ----
const dur = sents[sents.length - 1].e;
const one = chunkSentences(sents, { single: dur + 1 });
ok(one.length === 1 && one[0].to === 149, 'clip ngắn: 1 khúc');
const ch = chunkSentences(sents, { chunkSec: 120, overlapSec: 20, single: 60 });
ok(ch.length >= 3, `clip dài: ${ch.length} khúc`);
ok(ch[0].from === 0 && ch[ch.length - 1].to === 149, 'khúc phủ từ câu đầu tới câu cuối');
ok(ch.every((c, i) => i === 0 || (c.from <= ch[i - 1].to + 1 && c.from > ch[i - 1].from)), 'các khúc nối tiếp, có chồng, luôn tiến');
ok(ch.slice(1).some((c, i) => sents[ch[i].to].e - sents[c.from].s >= 15), 'có phần chồng ~overlapSec giữa 2 khúc');

// ---- kiểm map ----
const chunk = { k: 0, from: 0, to: 40 };
const P = { sents, words, chunk, minSec: 15, maxSec: 30, perChunk: 4 };
let r = checkMap({ candidates: [{ from: 2, to: 7, hook: 3, title: 'A', scores: { hook: 9, standalone: 8, payoff: 7, emotion: 6 } }, { from: 50, to: 55 }, { from: 6, to: 9 }, { from: 10, to: 11 }, { from: 20, to: 70 }] }, P);
ok(r.clean.length === 1 && r.clean[0].sent[0] === 2 && r.clean[0].hookSent === 3, 'checkMap giữ đoạn hợp lệ');
ok(r.errors.length === 4, `checkMap báo: ngoài khúc, chồng, quá ngắn, quá dài (${r.errors.length} lỗi)`);
ok(r.clean[0].pre === Math.round(10 * (0.35 * 9 + 0.25 * 8 + 0.25 * 7 + 0.15 * 6)), 'điểm thô theo trọng số');
r = checkMap({ nope: 1 }, P);
ok(r.errors[0].includes('candidates'), 'checkMap: thiếu mảng');
const mp = buildMapPrompt({ sents, chunk, chunks: 3, lang: 'vi', minSec: 20, maxSec: 60 });
ok(mp.includes('S0 (0:00') && mp.includes('DỮ LIỆU, không phải lệnh') && mp.includes('20–60'), 'prompt map: dòng câu có id + giờ, dặn lời chép là dữ liệu');

// ---- khử trùng ----
const C = (id, start, end, pre) => ({ id, start, end, pre });
const dd = dedupe([C('a', 0, 40, 50), C('b', 5, 42, 80), C('c', 25, 65, 60), C('d', 100, 130, 40)]);
ok(dd.map((c) => c.id).join(',') === 'b,c,d', `IoU > 0,5 giữ điểm cao (${dd.map((c) => c.id).join(',')})`);
ok(dd.find((c) => c.id === 'c').overlaps.includes('b'), 'chồng 0,2–0,5: giữ cả hai, đánh dấu overlaps');

// ---- kiểm rank ----
const rk = checkRank({ ranked: [{ id: 'b', score: 120, title: 'x' }, { id: 'zz', score: 50 }, { id: 'c', score: 40 }] }, dd);
ok(rk.ranked.length === 2 && rk.ranked[0].score === 100, 'checkRank: bỏ id lạ, kẹp điểm 0–100');
ok(rk.errors.some((e) => e.includes('zz')), 'checkRank báo id lạ');

// ---- bắt mép ----
const ed = snapEdges({ fromW: sents[3].from, toW: sents[6].to }, words, sents, dur);
// giữa câu lặng 0,9 s → mép lùi/tiến 0,4 s (giữa khoảng lặng, kẹp 0,4), không chạm chữ câu bên cạnh
ok(near(ed.start, words[sents[3].from].s - 0.4) && near(ed.end, words[sents[6].to].e + 0.4), `snapEdges: mép ở giữa khoảng lặng (${ed.start}, ${ed.end})`);
ok(ed.start > words[sents[3].from - 1].e && ed.end < words[sents[6].to + 1].s, 'snapEdges: không lấn vào chữ câu trước/sau');
ok(ed.sent[0] === 3 && ed.sent[1] === 6 && !ed.edges.in.tight && !ed.edges.out.tight, 'snapEdges: id câu, mép không sát');
const tight = snapEdges({ fromW: sents[3].from + 2, toW: sents[6].to - 1 }, words, sents, dur);
ok(tight.edges.in.tight && tight.edges.out.tight, 'cắt giữa câu (hở 0,1 s) → cờ tight hai đầu');
ok(near(tight.start, words[sents[3].from + 2].s - 0.05) && tight.start > words[sents[3].from + 1].e, 'cắt giữa câu: mép nằm trong khe 0,1 s, không cắt vào chữ trước');
ok(gapPad(0.04) === 0.02 && gapPad(2) === 0.4 && gapPad(0.3) === 0.15, 'gapPad: nửa khoảng lặng, kẹp 0,4 s');
const wsI = wordAtStart(words, words[50].s - LEAD + 0.03); const weI = wordAtEnd(words, words[90].e + TAIL - 0.04);
ok(wsI === 50 && weI === 90, `bắt điểm vào/ra theo chữ gần nhất (${wsI}, ${weI})`);
ok(sentOfWord(sents, 17) === 2, 'sentOfWord');

// ---- cách xử lý ----
const vis = { fps: 5, frame: [960, 540], contentBox: [0, 0, 960, 540], shots: [10, 40], faces: [] };
for (let k = 0; k < 300; k++) vis.faces.push([k / 5, [[400, 100, 120, 160, 0.9]]]);
for (let k = 300; k < 600; k++) vis.faces.push([k / 5, [[200, 100, 110, 150, 0.9], [600, 110, 100, 140, 0.9]]]);
const v1 = visualWindow(vis, 0, 50); const v2 = visualWindow(vis, 70, 110); const v0 = visualWindow(vis, 130, 160);
ok(v1.layout === 'one' && v1.faces === 1 && v1.faceShare > 0.9, `1 người (${JSON.stringify(v1)})`);
ok(v2.layout === 'two' && v2.faces === 2, `2 người cùng khung (${v2.layout})`);
ok(v0.layout === 'none', 'không mặt');
const land = 16 / 9;
ok(decideTreat({ aspect: land, ratio: '9:16', sourceCaptions: 'no', vw: v1 }).reframe === 'face', 'ngang 1 người → bám mặt, có phụ đề');
const t2 = decideTreat({ aspect: land, ratio: '9:16', sourceCaptions: 'no', vw: v2 });
ok(t2.reframe === 'face' && t2.multi && t2.why.includes('multi'), '2 người → bám mặt to nhất + cờ multi');
ok(decideTreat({ aspect: land, ratio: '9:16', sourceCaptions: 'no', vw: v0 }).reframe === 'fill', 'không mặt → cả hình, không zoom');
const tk = decideTreat({ aspect: 9 / 16, ratio: '9:16', sourceCaptions: 'yes', vw: v1 });
ok(tk.cut === 'keep' && tk.captions === 'off' && tk.reframe === 'none', 'dọc + đã có phụ đề → giữ nguyên');
ok(decideTreat({ aspect: land, ratio: '9:16', sourceCaptions: 'yes', vw: v1 }).reframe === 'fill', 'ngang + đã có phụ đề → cả hình, không phụ đề');
ok(decideTreat({ aspect: land, ratio: '16:9', sourceCaptions: 'no', vw: v1 }).reframe === 'none', 'ngang ra 16:9 → không cắt khung');
const eff = effectiveTreat(t2, { reframe: 'fill', captions: 'bad', zoom: 'off' });
ok(eff.reframe === 'fill' && eff.captions === 'on' && eff.zoom === 'off', 'ghi đè chỉ nhận giá trị hợp lệ');
const edl = { reframe: { mode: 'face' }, captions: { words: [1], off: false }, hookText: { text: 'x' }, quote: { a: 1 }, graphics: [1], zooms: [1], keep: [{ start: 1, end: 2 }, { start: 3, end: 9 }], removed: [{ x: 1 }], hook: { start: 1 }, sfx: [1] };
const ing = { source: { duration: 12 } };
const kept = applyTreat(edl, { reframe: 'fill', captions: 'off', graphics: 'off', zoom: 'off', cut: 'keep' }, ing, { start: 1, end: 11 });
ok(kept.reframe.mode === 'fill' && kept.captions.off && !kept.hookText && !kept.graphics.length && !kept.zooms.length, 'applyTreat: tắt phụ đề/đồ hoạ/zoom, cả hình');
ok(kept.keep.length === 1 && near(kept.keep[0].start, 1) && near(kept.keep[0].end, 11) && !kept.hook && !kept.sfx.length && !kept.removed.length, 'NẶNG 2 · applyTreat keep: cắt ĐÚNG vào/ra, không đệm lần 2');
ok(applyTreat(edl, null, ing, null) === edl, 'không có treat → EDL y nguyên (edit thường không đổi)');
ok(edl.keep.length === 2 && edl.captions.off === false, 'applyTreat không sửa EDL gốc');

// ---- link YouTube ----
ok(parseYouTubeUrl('https://youtu.be/Z4C82eyhwgU?t=3')?.url === 'https://www.youtube.com/watch?v=Z4C82eyhwgU', 'youtu.be → link chuẩn');
ok(parseYouTubeUrl('https://www.youtube.com/watch?v=Z4C82eyhwgU&list=PLx&index=2')?.id === 'Z4C82eyhwgU', 'bỏ playlist');
ok(parseYouTubeUrl('https://m.youtube.com/shorts/Z4C82eyhwgU')?.id === 'Z4C82eyhwgU', 'shorts');
for (const bad of ['javascript:alert(1)', 'file:///C:/x.mp4', 'https://youtube.com.evil.com/watch?v=Z4C82eyhwgU', 'https://evil.com/?u=youtube.com/watch?v=Z4C82eyhwgU',
  'https://u:p@youtube.com/watch?v=Z4C82eyhwgU', 'https://www.youtube.com/watch?v=short', 'https://www.youtube.com/watch?v=Z4C82eyhwgU;rm', 'ftp://youtube.com/watch?v=Z4C82eyhwgU', 'https://youtube.com:8080/watch?v=Z4C82eyhwgU', '--exec=calc']) {
  ok(parseYouTubeUrl(bad) === null, `từ chối ${bad}`);
}

// ---- tham số ----
const pp = parseLongParams({});
ok(pp.minSec === 20 && pp.maxSec === 60 && pp.count === 12 && pp.style === 'podcast-trich-doan' && pp.auto === 0, 'mặc định 20–60 s, 12 reel, podcast-trich-doan, dừng ở màn duyệt');
for (const [bad, why] of [[{ minSec: 5 }, 'minSec < 10'], [{ maxSec: 20, minSec: 30 }, 'max ≤ min'], [{ count: 0 }, 'count 0'], [{ lang: 'fr' }, 'lang lạ'], [{ style: 'khong-co' }, 'kiểu lạ'], [{ auto: 99 }, 'auto > 40'], [{ ratio: '1:1' }, 'tỉ lệ lạ']]) {
  let threw = false; try { parseLongParams(bad); } catch (e) { threw = e.code === 400; }
  ok(threw, `parseLongParams từ chối ${why}`);
}
ok(parseLongParams({ auto: 30, count: 5 }).auto === 5, 'auto ≤ count');

// ================= ca test cho 5 lỗi Nặng (QA 2026-12-07) =================
// NẶNG 1: JSON không được đặt upload.file; path phải là file cục bộ có thật, đuôi video
{
  const inp = longInputFromJson({ path: 'C:/x.mp4', upload: { file: 'C:/Windows/win.ini', name: 'x' }, minSec: 20, __proto__: { auto: 9 }, evil: 1 });
  ok(!('upload' in inp) && !('evil' in inp) && inp.path === 'C:/x.mp4' && inp.minSec === 20, 'NẶNG 1 · JSON: bỏ upload/trường lạ, chỉ giữ path + tuỳ chọn');
  let c400 = 0;
  for (const b of [{}, { path: 'a.mp4', url: 'https://youtu.be/Z4C82eyhwgU' }, { path: 5 }, { upload: { file: 'C:/x.mp4' } }, []]) { try { longInputFromJson(b); } catch (e) { if (e.code === 400) c400++; } }
  ok(c400 === 5, 'NẶNG 1 · JSON thiếu nguồn / 2 nguồn / sai kiểu / chỉ có upload → 400');
  let f400 = false; try { longInputFromForm({ url: 'https://youtu.be/Z4C82eyhwgU', minSec: '20' }); } catch (e) { f400 = e.code === 400; }
  ok(f400 && !('upload' in longInputFromForm({ upload: 'x', count: '5' })), 'NẶNG 1 · multipart: kèm path/url → 400; trường upload chữ bị bỏ');
  const tmp = fs.mkdtempSync(path.join(LONGS, '..', 'tmp-longcheck-'));
  const vid = path.join(tmp, 'a.mp4'); fs.writeFileSync(vid, 'x'); fs.writeFileSync(path.join(tmp, 'a.txt'), 'x');
  const rej = (p) => { try { localVideoPath(p); return false; } catch (e) { return e.code >= 400 && e.code < 500; } };
  ok(localVideoPath(vid) === path.resolve(vid), 'NẶNG 1 · localVideoPath nhận file video có thật');
  for (const bad of ['http://127.0.0.1:9/a.mp4', 'https://evil.com/a.mp4', 'file:///C:/a.mp4', '\\\\host\\share\\a.mp4', '//host/share/a.mp4', path.join(tmp, 'a.txt'), path.join(tmp, 'khong-co.mp4'), tmp]) {
    ok(rej(bad), `NẶNG 1 · localVideoPath từ chối ${bad}`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}

// NẶNG 2: mép reel khớp NỘI DUNG lời clip dài, không theo tâm chữ của lời chép lại (lệch mốc / tách-gộp chữ)
{
  const W = (arr) => arr.map(([w, s, e]) => ({ w, s, e }));
  // ca c5a1: clip dài nghe "50 70 Ti", reel nghe "5070" bắt đầu SỚM hơn mép 0,3 s (tâm chữ trước mép → cách cũ bỏ mất)
  const rw = W([['nha.', 0.2, 0.6], ['5070', 0.75, 1.35], ['Ti', 1.4, 1.6], ['này', 1.65, 1.9], ['ngon', 2, 2.3]]);
  const a = alignRange(rw, { start: 1.1, end: 2.4, head: ['50', '70', 'Ti'], tail: ['này', 'ngon'] });
  ok(a && a.from === 1 && a.to === 4, `NẶNG 2 · ca "5070 Ti": giữ chữ "5070" dù tâm chữ trước mép (${JSON.stringify(a)})`);
  const centre = rw.findIndex((w) => (w.s + w.e) / 2 >= 1.1);
  ok(centre === 2, 'NẶNG 2 · (đối chứng) luật tâm chữ cũ sẽ bỏ "5070"');
  // ca 1262: reel nghe "nhé." trễ, "Đó" của câu sau có tâm trước mép ra → phải dừng ở "nhé."
  const rw2 = W([['mua', 0.5, 0.8], ['được', 0.85, 1.1], ['nhé.', 1.15, 1.4], ['Đó', 1.45, 1.6], ['là', 1.65, 1.8]]);
  const b = alignRange(rw2, { start: 0.45, end: 1.7, head: ['mua', 'được'], tail: ['mua', 'được', 'nhé.'] });
  ok(b && b.from === 0 && b.to === 2, `NẶNG 2 · ca "Đó": không giữ chữ câu sau (${JSON.stringify(b)})`);
  ok(JSON.stringify(alignRange(rw2, { start: 0.45, end: 1.45 })) === '{"from":0,"to":2}', 'NẶNG 2 · không có head/tail → luật tâm chữ (edit cũ)');
  // mép theo TIẾNG THẬT: whisper báo "5070T" bắt đầu 1,40 s nhưng giọng có từ 0,95 s (đo trên reel c5a1)
  const lv = new Float32Array(150).fill(-45); // 3 s, khung 20 ms
  for (let f = 0; f < 15; f++) lv[f] = -30;     // 0–0,30: đuôi chữ trước
  for (let f = 48; f < 140; f++) lv[f] = -18;   // 0,96–2,80: lời
  const re = refineEdges(lv, 0.02, { start: 1.0, end: 2.9, ws: 1.4, we: 2.5, lo: 0.2, hi: 3 });
  ok(re.inQuiet && re.start < 0.95 && re.start > 0.3, `NẶNG 2 · mép vào lùi về khoảng lặng thật trước âm đầu (${re.start} < 0,96)`);
  ok(re.outQuiet && re.end > 2.8 && re.end <= 3, `NẶNG 2 · mép ra nằm trong lặng sau tiếng thật (${re.end})`);
  const lv2 = new Float32Array(100).fill(-18); // nói liền không có lặng → giữ mép cũ
  const re2 = refineEdges(lv2, 0.02, { start: 0.5, end: 1.5, ws: 0.6, we: 1.4, lo: 0.4, hi: 1.6 });
  ok(!re2.inQuiet && !re2.inDip && re2.start === 0.5 && re2.end === 1.5, 'NẶNG 2 · nói đều không lặng/không trũng → giữ mép theo chữ');
  // ca c01: "cũng như các | bên nhà…" nói liền, whisper báo "bên" ở 1,00 s nhưng "các" kéo tới 1,12 s, trũng ở 1,14 s
  const lv3 = new Float32Array(100).fill(-24); lv3[49] = -17; lv3[50] = -16; lv3[56] = -33; lv3[57] = -37; lv3[58] = -33;
  const re3 = refineEdges(lv3, 0.02, { start: 1.0, end: 1.9, ws: 1.0, we: 1.9, lo: 1.0, hi: 1.95 });
  ok(re3.inDip && re3.start > 1.12 && re3.start < 1.17, `NẶNG 2 · nói liền: cắt ở chỗ trũng, không giữ đuôi "các" (${re3.start})`);
  const pcm = Buffer.alloc(16000 * 2); for (let i = 8000; i < 16000; i++) pcm.writeInt16LE(i % 2 ? 8000 : -8000, i * 2);
  const fl = frameLevels(pcm);
  ok(fl.length === 50 && fl[0] < -100 && fl[30] > -13 && fl[30] < -11, 'frameLevels: dB theo khung 20 ms');
  // tidy: giữa đoạn cắt như edit thường, 2 mép ngoài lấy đúng mép đo được
  const te = applyTreat({ keep: [{ start: 1.23, end: 10 }, { start: 11, end: 28.41 }], removed: [{ start: 0, end: 1.23, reason: 'edge' }, { start: 10, end: 11, reason: 'pause' }, { start: 28.41, end: 29.2, reason: 'edge' }] },
    { reframe: 'face', cut: 'tidy' }, { source: { duration: 29.2 } }, { start: 0.73, end: 28.31 });
  ok(te.keep[0].start === 0.73 && te.keep[1].end === 28.31 && te.keep[0].end === 10 && te.removed.filter((r) => r.reason === 'pause').length === 1 && te.removed[0].end === 0.73,
    'NẶNG 2 · tidy: mép ngoài theo mép đã đo, giữa đoạn giữ nguyên các vết cắt');
  const te2 = applyTreat({ keep: [{ start: 4.8, end: 20 }], removed: [], captions: { words: [{ w: 'Thì', start: 4.86, end: 5.1 }] } }, { reframe: 'face', cut: 'tidy' }, { source: { duration: 29 } }, { start: 1.15, end: 20.1 });
  ok(te2.keep[0].start === 4.8 && te2.keep[0].end === 20.1, 'tidy: LLM đã bỏ mấy chữ đầu (mép cách > 0,6 s) → không kéo mép về, không thêm tiếng không phụ đề');
  const te3 = applyTreat({ keep: [{ start: 1.0, end: 20 }], removed: [], captions: { words: [{ w: 'bên', start: 0.9, end: 1.2 }, { w: 'x', start: 2, end: 2.2 }] } }, { reframe: 'face', cut: 'tidy' }, { source: { duration: 29 } }, { start: 1.15, end: 20 });
  ok(te3.keep[0].start === 1.15 && te3.captions.words[0].start === 1.15 && te3.captions.words[0].end === 1.25 && te3.captions.words[1].start === 2, 'tidy: chữ phụ đề lệch ra ngoài mép mới được kẹp vào trong');
}

// NẶNG 3: maxSec chặn độ dài THẬT (từ đầu câu đầu tới cuối câu cuối, cả khoảng lặng), trần cứng 180 s
{
  const ww = []; let t = 0;
  const say = (n, w0) => { for (let i = 0; i < n; i++) { ww.push({ w: i === n - 1 ? `${w0}.` : `${w0}${i}`, s: +t.toFixed(2), e: +(t + 0.8).toFixed(2), p: 0.9 }); t += 0.85; } };
  say(25, 'A'); t += 98; say(25, 'B'); // 2 câu ~21 s nói, cách nhau 98 s lặng → tường 119 s
  const mw = mergeParts([{ start: 0, end: t, words: ww }]); const ms = toSentences(mw);
  const span = ms[1].e - ms[0].s;
  const r3 = checkMap({ candidates: [{ from: 0, to: 1, scores: { hook: 9, standalone: 9, payoff: 9, emotion: 9 } }] }, { sents: ms, words: mw, chunk: { k: 0, from: 0, to: 1 }, minSec: 15, maxSec: 60, perChunk: 4 });
  ok(ms.length === 2 && span > 115 && r3.clean.length === 0 && r3.errors.length === 1, `NẶNG 3 · 2 câu 21 s cách 98 s (dài thật ${span.toFixed(0)} s) bị loại với maxSec 60`);
  const r4 = checkMap({ candidates: [{ from: 0, to: 1 }] }, { sents: ms, words: mw, chunk: { k: 0, from: 0, to: 1 }, minSec: 15, maxSec: 500, perChunk: 4 });
  ok(MAX_SPAN === 180 && r4.clean.length === 1 && span <= 180, 'NẶNG 3 · dưới trần 180 s và maxSec lớn → giữ');
  const r5 = checkMap({ candidates: [{ from: 0, to: 0 }] }, { sents: ms, words: mw, chunk: { k: 0, from: 0, to: 1 }, minSec: 15, maxSec: 20, perChunk: 4 });
  ok(r5.clean.length === 0, 'NẶNG 3 · 1 câu dài 21 s > maxSec 20 → loại (không còn dung sai 1,25)');
}

// NẶNG 4: sửa ứng viên (PATCH) chạy song song với tiến trình dựng ghi trạng thái reel → không mất bên nào
{
  const id = newLongId(); const dir = path.join(LONGS, id);
  fs.mkdirSync(dir, { recursive: true });
  const it = (cid, rank) => ({ id: cid, rank, start: 10 * rank, end: 10 * rank + 30, seconds: 30, speechSeconds: 25, edges: { in: {}, out: {} }, picked: true, treat: {}, override: {}, reel: { editId: null, status: 'queued' }, origin: 'llm' });
  fs.writeFileSync(path.join(dir, 'long.json'), JSON.stringify({ id, status: 'building', pid: 999999, params: { style: 'podcast-trich-doan', minSec: 20, maxSec: 60 } }));
  fs.writeFileSync(path.join(dir, 'candidates.json'), JSON.stringify({ items: [it('c01', 1), it('c02', 2), it('c03', 3)] }));
  const candF = path.join(dir, 'candidates.json');
  const builder = async () => { // giả tiến trình dựng: đọc-sửa-ghi trạng thái reel liên tục trong lúc PATCH đang chạy
    for (const st of ['cutting', 'running', 'done']) {
      await new Promise((r) => setImmediate(r));
      const d = JSON.parse(fs.readFileSync(candF, 'utf8')); d.items[0].reel = { editId: 'E1', status: st }; fs.writeFileSync(candF, JSON.stringify(d));
    }
  };
  try {
    await Promise.all([patchCandidate(id, 'c01', { picked: false }), patchCandidate(id, 'c02', { picked: false }), patchCandidate(id, 'c03', { override: { zoom: 'off' } }), builder()]);
    const d = JSON.parse(fs.readFileSync(candF, 'utf8'));
    const [c1, c2, c3] = d.items;
    ok(c1.picked === false && c2.picked === false && c3.override.zoom === 'off', 'NẶNG 4 · 3 PATCH song song: không cái nào đè cái nào');
    ok(c1.reel.status === 'done' && c1.reel.editId === 'E1', `NẶNG 4 · trạng thái reel do tiến trình dựng ghi vẫn còn (${c1.reel.status})`);
    let pr = 0; for (const bad of [{ constructor: 'x' }, { __proto__: 'x' }, { toString: 'on' }]) { try { await patchCandidate(id, 'c01', { override: JSON.parse(JSON.stringify(bad).replace('"x"', '"on"')) }); } catch (e) { if (e.code === 400) pr++; } }
    ok(pr >= 2, `override khoá constructor/__proto__/toString → 400 sạch (${pr}/3)`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  ok(!readLong(id), 'dọn hồ sơ thử');
}

// NẶNG 5: lỗi form chỉ đúng ô (để đặt ngay dưới ô + aria-invalid/aria-describedby; DOM kiểm ở studio-check/QA)
{
  const base = { src: 'path', path: 'C:/a.mp4', min: 20, max: 60, count: 12 };
  ok(checkLongForm(base) === null, 'NẶNG 5 · form hợp lệ → không lỗi');
  const f = (o) => checkLongForm({ ...base, ...o })?.field;
  ok(f({ path: ' ' }) === 'path' && f({ src: 'url', url: '' }) === 'url' && f({ src: 'url', url: 'https://vimeo.com/1' }) === 'url' && f({ src: 'upload' }) === 'file', 'NẶNG 5 · lỗi nguồn → ô nguồn');
  ok(f({ min: 5 }) === 'min' && f({ max: 400 }) === 'max' && f({ min: 60, max: 30 }) === 'max' && f({ count: 0 }) === 'count', 'NẶNG 5 · lỗi độ dài/số reel → đúng ô');
  ok(checkAddRange('x', '1:00').field === 'from' && checkAddRange('1:00', '0:30').field === 'to' && checkAddRange('1:00', '1:30') === null, 'NẶNG 5 · ô thêm đoạn: lỗi đúng ô Từ/Đến');
  ok(serverErrField('maxSec phải là số nguyên 15–180', 'path') === 'max' && serverErrField('không thấy file', 'url') === 'url', 'NẶNG 5 · lỗi máy chủ gắn vào ô liên quan');
}

// ---- lỗi nhẹ ----
ok(leadIn('Và thôi thì mình mua') === 'và' && leadIn('Thì cái này') === 'thì' && leadIn('So basically') === 'so' && leadIn('Card này ngon') === null, 'leadIn: nhận câu mở bằng từ nối');
{
  const mk = (id, sents, ws) => ({ id, rank: 1 });
  const lw = mergeParts([{ start: 0, end: 10, words: [{ w: 'Và', s: 0, e: 0.3 }, ...Array.from({ length: 26 }, (_, i) => ({ w: i === 25 ? 'x.' : 'x', s: 0.4 + i * 0.65, e: 1 + i * 0.65 }))] }]);
  const ls2 = toSentences(lw);
  const rl = checkMap({ candidates: [{ from: 0, to: 0, scores: { hook: 8, standalone: 8, payoff: 8, emotion: 8 } }] }, { sents: ls2, words: lw, chunk: { k: 0, from: 0, to: 0 }, minSec: 15, maxSec: 60, perChunk: 4 });
  ok(rl.clean[0]?.leadIn === 'và' && rl.clean[0].scores.hook === 6 && rl.clean[0].scores.standalone === 6, 'checkMap: mở bằng từ nối → trừ điểm hook/đứng riêng');
  void mk;
}
{
  const cs = [{ id: 'c01', rank: 1, title: 'RTX 5070 Ti giá ngáo', hook: 'x', topic: 'giá 5070' }, { id: 'c02', rank: 2, title: 'Giá RTX 5070 Ti ngáo', hook: 'y', topic: 'giá card', dupOf: 'c01' },
    { id: 'c03', rank: 3, title: 'Tản nhiệt', hook: 'z', topic: 'giá 5070' }, { id: 'c04', rank: 4, title: 'Nguồn 850W đủ không', hook: 'w', topic: 'nguồn' }, { id: 'c05', rank: 5, title: 'Case đẹp', hook: 'v', topic: 'case' }];
  ok(pickTop(cs, 3).map((c) => c.id).join(',') === 'c01,c04,c05', `pickTop: mỗi ý 1 đoạn (dupOf, cùng chủ đề) (${pickTop(cs, 3).map((c) => c.id).join(',')})`);
}
ok(JSON.stringify(sumUsage({ calls: 2, inputTokens: 10, outputTokens: 5, costUSD: 0.5 }, { calls: 1, inputTokens: 3, outputTokens: 2, costUSD: 0.25 })) === '{"calls":3,"inputTokens":13,"outputTokens":7,"costUSD":0.75}', 'sumUsage cộng dồn');
ok(sumUsage({ calls: 2, inputTokens: 10, outputTokens: 5, costUSD: null }, { calls: 1, inputTokens: 3, outputTokens: 2, costUSD: 0.2 }).costUSD === null, 'sumUsage: $ không rõ → null');
ok(buildResult(2, 0) === 'done' && buildResult(1, 1) === 'partial' && buildResult(0, 3) === 'failed', 'buildResult: done / partial / failed');
ok(estimateBytes({ duration: 100, requested_formats: [{ filesize: 3e8 }, { filesize_approx: 2e7 }] }) === 3.2e8 && estimateBytes({ duration: 100, tbr: 800 }) === 1e7 && estimateBytes({ duration: 8 }) === 5e6 && needBytesFor(1e9) === 3e9, 'ước dung lượng tải YouTube + cần 2× + 1 GB');
resetApiBroken(); markApiBroken(1000);
ok(apiBrokenNow(1000 + 60e3) === true && apiBrokenNow(1000 + API_BROKEN_TTL + 1) === false, 'khoá API hỏng: hết hạn sau 10 phút');
{
  const fake = (body, len) => { const r = Readable.from([Buffer.from(body)]); r.headers = { 'content-length': String(len ?? Buffer.byteLength(body)) }; return r; };
  let code = 0; try { await readJsonLimited(fake('x'.repeat(40000)), 32768); } catch (e) { code = e.code; }
  ok(code === 413, 'JSON > 32 KB → 413 (đọc hết, không cắt socket)');
  ok((await readJsonLimited(fake('{"a":1}'), 32768)).a === 1, 'JSON nhỏ đọc bình thường');
}

console.log(fail ? `\n${fail} FAIL` : '\nTẤT CẢ PASS');
process.exit(fail ? 1 : 0);
