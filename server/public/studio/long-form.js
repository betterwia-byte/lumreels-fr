// Kiểm form "Cắt clip dài" (thuần, không DOM): long.js dùng để báo lỗi ngay dưới ô; edit/test/long-check.mjs test trực tiếp.
export const YT_RE = /^https?:\/\/(?:(?:www\.|m\.|music\.)?youtube\.com|youtu\.be)\//i;

/** "12:30", "1:02:03", "75.5" → giây; sai → NaN. */
export function parseT(s) {
  const m = /^\s*(?:(\d+):)?(\d{1,3}):(\d{1,2}(?:\.\d+)?)\s*$/.exec(s) || /^\s*(\d+(?:\.\d+)?)\s*$/.exec(s);
  if (!m) return NaN;
  if (m.length === 2) return Number(m[1]);
  return (Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + Number(m[3]);
}

/**
 * Lỗi đầu tiên của form nhập: {field, key} (field = 'path'|'url'|'file'|'min'|'max'|'count', key = khoá chuỗi i18n) hoặc null.
 * Nguồn trước, rồi độ dài, rồi số reel — đúng thứ tự ô trên trang để focus nhảy tới ô trên cùng còn sai.
 */
export function checkLongForm({ src, path = '', url = '', file = null, min, max, count }) {
  if (src === 'path' && !String(path).trim()) return { field: 'path', key: 'lg.needPath' };
  if (src === 'url') {
    const u = String(url).trim();
    if (!u) return { field: 'url', key: 'lg.needUrl' };
    if (!YT_RE.test(u)) return { field: 'url', key: 'lg.badUrl' };
  }
  if (src === 'upload' && !file) return { field: 'file', key: 'lg.needFile' };
  const a = Number(min); const b = Number(max);
  if (!Number.isFinite(a) || a < 10 || a > 120) return { field: 'min', key: 'lg.badMin' };
  if (!Number.isFinite(b) || b < 15 || b > 180) return { field: 'max', key: 'lg.badMax' };
  if (!(Math.round(b) > Math.round(a))) return { field: 'max', key: 'lg.badLen' };
  const n = Number(count);
  if (!Number.isInteger(n) || n < 1 || n > 40) return { field: 'count', key: 'lg.badCount' };
  return null;
}

/** Ô thêm đoạn tay: {field:'from'|'to', key} hoặc null. */
export function checkAddRange(from, to) {
  const a = parseT(from); const b = parseT(to);
  if (!Number.isFinite(a)) return { field: 'from', key: 'lg.badTime' };
  if (!Number.isFinite(b)) return { field: 'to', key: 'lg.badTime' };
  if (b <= a) return { field: 'to', key: 'lg.badOrder' };
  return null;
}

/** Lỗi máy chủ khi tạo hồ sơ thuộc ô nào (để đặt dưới ô đó). */
export function serverErrField(msg, src) {
  const m = String(msg || '');
  if (/minSec/.test(m)) return 'min';
  if (/maxSec/.test(m)) return 'max';
  if (/\bcount\b/.test(m)) return 'count';
  return src === 'upload' ? 'file' : src;
}
