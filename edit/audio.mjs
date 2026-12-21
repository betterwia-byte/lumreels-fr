// Tiếng của bản dựng: GIỌNG GỐC (đã cắt + nối crossfade 20 ms trong bản nền) + nhạc người dùng (tự hạ khi nói,
// khoá theo giọng) + tiếng động LumReels (engine/audio/sfx.mjs) → chỉnh về −14 LUFS, đỉnh ≤ −1,5 dBTP.
// Giọng không bị nén hay đổi; chỉ cả bản trộn được nâng/hạ một mức chung và chặn đỉnh.
import fs from 'node:fs';
import path from 'node:path';
import { run } from '../engine/lib.mjs';
import { writeSfx } from '../engine/audio/sfx.mjs';
import { measureLoudness } from '../engine/audio/mix.mjs';

const ff = async (args, what, timeoutMs = 20 * 60e3) => {
  const r = await run('ffmpeg', ['-hide_banner', '-y', ...args], { timeoutMs });
  if (r.code !== 0) throw new Error(`${what} lỗi: ${r.out.trim().split(/\r?\n/).slice(-3).join(' | ')}`);
  return r;
};

/**
 * base: video nền có tiếng gốc đã cắt. sfx: [{t (giây bản ra), name, gainDb}].
 * music: {file, gainDb, duckDb (0 = không hạ khi nói), fadeOut, start? (giây của bài nhạc ở đầu bản ra)}|null.
 * voiceGainDb: nâng/hạ giọng so với nhạc + sfx trước khi chuẩn độ lớn. Trả {wav, lufs, truePeak, gainDb}.
 */
export async function buildEditMix({ base, duration, sfx = [], music = null, voiceGainDb = 0, workDir, lufs = -14, log = console.log }) {
  fs.mkdirSync(workDir, { recursive: true });
  const dlg = path.join(workDir, 'dialogue.wav');
  await ff(['-i', base, '-vn', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', dlg], 'tách giọng gốc');
  const inputs = ['-i', dlg]; const chains = []; const mixIn = ['[dlg]'];
  const vg = voiceGainDb ? `,volume=${voiceGainDb}dB` : '';
  chains.push(`[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo${vg},asplit=2[dlg][key]`);
  let k = 1;
  if (music) {
    inputs.push('-stream_loop', '-1', '-i', music.file);
    const fadeAt = Math.max(0, duration - music.fadeOut);
    // hạ nhạc khi có giọng: sidechain theo giọng gốc; ratio quy đổi gần đúng từ duckDb
    const ratio = Math.min(20, Math.max(1.5, 1 + music.duckDb / 3));
    const st = Math.max(0, Number(music.start) || 0);
    chains.push(`[${k}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,atrim=${st.toFixed(3)}:${(st + duration).toFixed(3)},asetpts=PTS-STARTPTS,volume=${music.gainDb}dB[mraw]`);
    if (music.duckDb > 0) chains.push(`[mraw][key]sidechaincompress=threshold=0.015:ratio=${ratio.toFixed(1)}:attack=15:release=350:makeup=1[mduck]`);
    else chains.push('[mraw]anull[mduck]', '[key]anullsink');
    chains.push(`[mduck]afade=t=out:st=${fadeAt.toFixed(3)}:d=${music.fadeOut}[mus]`);
    mixIn.push('[mus]'); k++;
  } else {
    chains.push('[key]anullsink');
  }
  const sfxDir = path.join(workDir, 'sfx');
  fs.mkdirSync(sfxDir, { recursive: true });
  sfx.forEach((s, n) => {
    const file = path.join(sfxDir, `${s.name}.wav`);
    if (!fs.existsSync(file)) writeSfx(s.name, file, 7);
    inputs.push('-i', file);
    chains.push(`[${k}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,adelay=${Math.round(s.t * 1000)}:all=1,volume=${s.gainDb}dB[s${n}]`);
    mixIn.push(`[s${n}]`); k++;
  });
  chains.push(`${mixIn.join('')}amix=inputs=${mixIn.length}:normalize=0:duration=first,atrim=0:${duration.toFixed(3)}[pre]`);
  const pre = path.join(workDir, 'premix.wav');
  await ff([...inputs, '-filter_complex', chains.join(';'), '-map', '[pre]', '-c:a', 'pcm_f32le', '-ar', '48000', pre], 'trộn tiếng');
  const m = await measureLoudness(pre);
  const gainDb = +(lufs - m.lufs).toFixed(2);
  const wav = path.join(workDir, 'mix.wav');
  // một mức nâng/hạ chung rồi chặn đỉnh −1,5 dBTP (alimiter đo đỉnh mẫu, để thêm 1 dB đệm vì AAC làm đỉnh nhích lên)
  await ff(['-i', pre, '-af', `volume=${gainDb}dB,alimiter=limit=${Math.pow(10, -2.5 / 20).toFixed(4)}:attack=5:release=50:level=disabled`,
    '-c:a', 'pcm_s16le', '-ar', '48000', wav], 'chỉnh độ lớn');
  const after = await measureLoudness(wav);
  log(`tiếng: trước ${m.lufs.toFixed(1)} LUFS → sau ${after.lufs.toFixed(1)} LUFS, đỉnh ${after.truePeak.toFixed(1)} dBTP${music ? `, nhạc ${music.gainDb} dB${music.duckDb > 0 ? ' tự hạ khi nói' : ' không ducking'}${music.start ? ` từ giây ${music.start}` : ''}` : ''}${voiceGainDb ? `, giọng ${voiceGainDb > 0 ? '+' : ''}${voiceGainDb} dB` : ''}, ${sfx.length} tiếng động`);
  return { wav, lufs: after.lufs, truePeak: after.truePeak, gainDb };
}
