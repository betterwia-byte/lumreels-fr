#!/usr/bin/env node
// Cắt clip demo ngắn (5 s, 360×640, không tiếng) cho thư viện kiểu edit, từ các bản ĐÃ DỰNG trong edits/.
// Không dựng lại gì (không tốn lượt AI): chỉ ffmpeg cắt out.mp4 có sẵn → edit-styles/demos/<id>.mp4.
// Nguồn đã soát tay: clip "VGA ngáo giá" (video LEO PC của founder) và clip tổng hợp Lumfin (edits/_synth), không có thông tin riêng.
// Kiểu chưa có trong bảng dưới thì giữ ảnh tĩnh. Thêm kiểu: dựng 1 bản demo, xem lại khung hình, ghi vào SOURCES rồi chạy lại.
//   node scripts/make-edit-style-demos.mjs [--force]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDITS = path.join(ROOT, 'edits');
const OUT = path.join(ROOT, 'edit-styles', 'demos');
const DUR = 5;

// id kiểu → [thư mục bản dựng trong edits/, giây bắt đầu] — chọn đoạn thấy rõ nét của kiểu (thẻ đồ hoạ, phụ đề, zoom)
const SOURCES = {
  'sach-gon': ['261201132830-e0d2', 0.5],
  'phu-de-nay-mau': ['261128165424-f12c', 0.5],
  'thong-tin-do-hoa': ['261129134216-976b', 2.5],
  'podcast-trich-doan': ['261129143957-ffe2', 1],
  'ke-chuyen': ['261129144940-d2e5', 3],
  'top-danh-sach': ['261129150007-65b7', 2.5],
  'review-san-pham': ['261129153457-b868', 17.5],
  'quan-diem-gat': ['261129141020-52c1', 0],
  'meo-15s': ['261129142229-5cf1', 0],
  'cau-noi-hay': ['261129141020-d8a7', 0.5],
};

const force = process.argv.includes('--force');
fs.mkdirSync(OUT, { recursive: true });
let made = 0; const skipped = [];
for (const [id, [dir, ss]] of Object.entries(SOURCES)) {
  const src = path.join(EDITS, dir, 'out.mp4');
  const dst = path.join(OUT, `${id}.mp4`);
  if (!fs.existsSync(src)) { skipped.push(`${id} (thiếu ${path.relative(ROOT, src)})`); continue; }
  if (fs.existsSync(dst) && !force) { console.log(`= ${id} (đã có, --force để làm lại)`); continue; }
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(ss), '-i', src, '-t', String(DUR), '-an',
    '-vf', 'scale=360:640:force_original_aspect_ratio=increase,crop=360:640,fps=30,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '30', '-profile:v', 'main', '-movflags', '+faststart', dst], { stdio: 'inherit' });
  if (r.status !== 0) { skipped.push(`${id} (ffmpeg lỗi)`); continue; }
  made++;
  console.log(`+ ${id} ← ${dir} @${ss}s (${Math.round(fs.statSync(dst).size / 1024)} KB)`);
}
const styles = fs.readdirSync(path.join(ROOT, 'edit-styles')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3));
const none = styles.filter((id) => !fs.existsSync(path.join(OUT, `${id}.mp4`)));
console.log(`\nXong: ${made} clip mới.${skipped.length ? ` Bỏ qua: ${skipped.join(', ')}.` : ''}`);
if (none.length) console.log(`Chưa có demo (giữ ảnh tĩnh): ${none.join(', ')}`);
