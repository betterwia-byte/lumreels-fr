// Chọn bộ mã hoá H.264 cho phần Edit: có NVENC (card NVIDIA, ffmpeg có h264_nvenc) thì dùng GPU, không thì libx264.
// LUMREELS_ENCODER=cpu|gpu|auto (mặc định auto). gpu mà máy không chạy được NVENC → vẫn quay về libx264 (có ghi lý do).
// Thử thật 1 lần mỗi tiến trình (mã hoá 8 khung 1080×1920), vì ffmpeg có h264_nvenc chưa chắc driver/card chạy được.
// Chất lượng: x264 CRF q ↔ NVENC VBR cq (q + 5), preset p6 (proxy p4), AQ không gian + thời gian, 3 B-frame làm tham chiếu.
// Đo trên bản ra 32 s 1080×1920 (so với bản lossless): x264 CRF 18 medium VMAF 90,48 / 18,0 MB / 6,3 s;
// NVENC cq 19 90,74 / 42,8 MB (gấp 2,4 lần cỡ) · cq 21 90,62 / 33,2 MB · cq 23 (p6) 90,51 / 26,2 MB / 5,4 s · cq 25 90,17 / 21,3 MB
// → cq = CRF + 5: cùng VMAF với x264 CRF 18, file to hơn ~45%. Lợi chính của NVENC là để CPU cho việc khác (vẽ khung, Chrome).
import { run } from '../engine/lib.mjs';

let probed = null; // Promise<{gpu: boolean, why: string}>

export const encoderMode = () => {
  const m = String(process.env.LUMREELS_ENCODER || 'auto').trim().toLowerCase();
  return ['cpu', 'gpu', 'auto'].includes(m) ? m : 'auto';
};

/** NVENC chạy được không (thử mã hoá thật). Kết quả giữ trong tiến trình. */
export function probeNvenc() {
  if (!probed) {
    probed = (async () => {
      const r = await run('ffmpeg', ['-hide_banner', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:r=30', '-frames:v', '8',
        ...videoArgs('gpu', { quality: 18 }), '-pix_fmt', 'yuv420p', '-f', 'null', '-'], { timeoutMs: 30e3 });
      if (r.code === 0) return { gpu: true, why: 'h264_nvenc chạy được' };
      return { gpu: false, why: 'NVENC không chạy: ' + (r.out.trim().split(/\r?\n/).pop() || `mã ${r.code}`) };
    })();
  }
  return probed;
}

/** Bộ mã hoá nên dùng: {kind: 'gpu'|'cpu', why}. */
export async function pickEncoder() {
  const mode = encoderMode();
  if (mode === 'cpu') return { kind: 'cpu', why: 'LUMREELS_ENCODER=cpu' };
  const p = await probeNvenc();
  if (p.gpu) return { kind: 'gpu', why: mode === 'gpu' ? 'LUMREELS_ENCODER=gpu' : p.why };
  return { kind: 'cpu', why: p.why + (mode === 'gpu' ? ' (đã đặt gpu, quay về libx264)' : '') };
}

/**
 * Tham số ffmpeg mã hoá hình (không gồm -pix_fmt). quality: CRF kiểu x264 (16 proxy, 18 bản ra).
 * speed: 'fast' (proxy, ghép) | 'medium' (bản ra). gop: số khung giữa 2 khung khoá (tuỳ chọn).
 */
export function videoArgs(kind, { quality = 18, speed = 'medium', gop = null } = {}) {
  const g = gop ? ['-g', String(gop)] : [];
  if (kind === 'gpu') {
    return ['-c:v', 'h264_nvenc', '-preset', speed === 'fast' ? 'p4' : 'p6', '-tune', 'hq', '-rc', 'vbr', '-cq', String(quality + 5), '-b:v', '0',
      '-spatial-aq', '1', '-temporal-aq', '1', '-bf', '3', '-b_ref_mode', 'middle', '-rc-lookahead', '20', '-profile:v', 'high', ...g, ...(gop ? ['-forced-idr', '1'] : [])];
  }
  const x = ['-c:v', 'libx264', '-preset', speed === 'fast' ? 'veryfast' : 'medium', '-crf', String(quality), ...g];
  return gop ? [...x, '-keyint_min', String(gop), '-sc_threshold', '0'] : x;
}

/**
 * Chạy fn(kind) với bộ mã hoá đã chọn; GPU lỗi → chạy lại bằng libx264 (log lý do). Trả {result, kind}.
 */
export async function withEncoder(fn, { log = () => {}, what = 'mã hoá' } = {}) {
  const enc = await pickEncoder();
  if (enc.kind === 'gpu') {
    try { return { result: await fn('gpu'), kind: 'gpu' }; } catch (e) {
      log(`  ${what}: NVENC lỗi (${String(e.message).slice(0, 200)}), làm lại bằng libx264`);
    }
  }
  return { result: await fn('cpu'), kind: 'cpu' };
}
