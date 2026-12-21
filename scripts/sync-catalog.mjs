#!/usr/bin/env node
// Đồng bộ templates/catalog.json từ frontmatter của templates/guidance/*.md.
//   node scripts/sync-catalog.mjs
// name = title trong frontmatter; category/genre/technique/difficulty/narration lấy từ frontmatter;
// blurb (1 câu mô tả cái nhìn thấy) giữ từ catalog cũ — mẫu mới thì để trống, tự viết tay sau.
// Bản Anh cho giao diện EN: name_en/genre_en = title/genre của templates/guidance-en/<id>.md (chưa dịch guidance
// thì giữ name_en/genre_en đã viết tay trong catalog cũ); blurb_en giữ từ catalog cũ như blurb.
import fs from 'node:fs';
import path from 'node:path';
import { GUIDANCE_DIR, GUIDANCE_EN_DIR, TEMPLATES_DIR } from '../packs/registry.mjs';

// Chỉ mẫu gốc (id 3 chữ số, trong repo). Mẫu trong gói (~/.lumreels/packs) không vào catalog.json:
// packs/registry.mjs listTemplates() tự gộp gốc + gói.
const G = GUIDANCE_DIR;
const OUT = path.join(TEMPLATES_DIR, 'catalog.json');

export function frontmatter(md) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const o = {};
  if (m) for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w+):\s*(.*?)\s*(#.*)?$/);
    if (kv) o[kv[1]] = /^".*"$/.test(kv[2]) ? kv[2].slice(1, -1) : kv[2];
  }
  return o;
}
const list = (v) => String(v || '').replace(/^\[|\]$/g, '').split(',').map((s) => s.trim()).filter(Boolean);

const old = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : [];
const prev = Object.fromEntries(old.map((t) => [t.id, t]));
const items = fs.readdirSync(G).filter((f) => /^\d{3}\.md$/.test(f)).sort().map((f) => {
  const fm = frontmatter(fs.readFileSync(path.join(G, f), 'utf8'));
  const id = f.slice(0, 3);
  const enFile = path.join(GUIDANCE_EN_DIR, f);
  const en = fs.existsSync(enFile) ? frontmatter(fs.readFileSync(enFile, 'utf8')) : {};
  const p = prev[id] || {};
  return {
    id, name: fm.title || `Mẫu ${id}`, blurb: p.blurb || '',
    category: fm.category || 'faceless', genre: fm.genre || '',
    technique: list(fm.technique), difficulty: Number(fm.difficulty) || null, narration: fm.narration === 'true',
    name_en: en.title || p.name_en || '', blurb_en: p.blurb_en || '', genre_en: en.genre || p.genre_en || '',
  };
});
fs.writeFileSync(OUT, JSON.stringify(items, null, 1) + '\n');
console.log(`catalog.json: ${items.length} mẫu`);
const noEn = items.filter((t) => !t.name_en || (t.blurb && !t.blurb_en)).map((t) => t.id);
if (noEn.length) console.log(`thiếu tên/mô tả tiếng Anh (UI EN hiện tiếng Việt): ${noEn.join(', ')} → viết name_en/blurb_en trong catalog.json`);
// Mẫu chưa có ảnh đại diện trong repo (templates/thumbs/<id>.webp) → lưới UI chỉ hiện poster SVG trên máy vừa clone.
const noThumb = items.filter((t) => !fs.existsSync(path.join(TEMPLATES_DIR, 'thumbs', `${t.id}.webp`))).map((t) => t.id);
if (noThumb.length) console.log(`chưa có ảnh đại diện: ${noThumb.join(', ')} → dựng thử 1 job rồi: node scripts/make-thumbs.mjs <id> <jobId>`);
