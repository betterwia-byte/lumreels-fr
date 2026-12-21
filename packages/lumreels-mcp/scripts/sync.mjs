// Đồng bộ gói lumreels-mcp với app ở gốc repo, chạy mỗi lần ra bản app mới (trước npm publish / mcp-publisher publish):
//   node packages/lumreels-mcp/scripts/sync.mjs
// 1. version = version của app (package.json gốc) → package.json gói, mcpb/manifest.json, server.json.
// 2. tools.json = ảnh chụp tools/list của mcp/server.mjs thật (qua client MCP SDK) → server dự phòng và manifest MCPB.
// 3. dist/lumreels-mcp-<v>.mcpb (zip tất định) + SHA-256 → server.json (gói mcpb trỏ GitHub Release v<v>).
// Cần node_modules của app (npm install ở gốc). Không đụng .env, không mạng.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const PKG = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ROOT = path.resolve(PKG, '..', '..');
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const writeJson = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n');

const NAME = 'io.github.lumtekvn/lumreels';
const REPO = 'https://github.com/lumtekvn/lumreels';
const DESCRIPTION = 'Turn text into vertical 9:16 MP4 reels: 160+ styles, voice, music, rendered on your own computer.';
const version = readJson(path.join(ROOT, 'package.json')).version;
const TOOLS_EN = {
  list_templates: 'List the vertical video styles (built-in and installed packs), filter by category, source or keyword.',
  get_template: 'Get the full guidance of one style plus the scene-authoring contract, so an agent can write the HTML scene.',
  create_video: 'Create a video job from a style and your text (one or many styles, now or scheduled).',
  rewrite_script: 'Rewrite raw text into a script that fits a style\'s content slots, character limits and duration.',
  submit_scene: 'Submit the HTML scene (and audio plan) an agent wrote for a job.',
  preview_job: 'Render a 16-frame contact sheet of a job so the agent can look at it and fix the scene.',
  render_job: 'Render the job to MP4 (1080x1920 by default) and copy it to your output folder.',
  set_audio: 'Change music, voice-over or sound effects of a rendered video without re-rendering the picture.',
  get_job: 'Status, errors, MP4/preview paths, API cost and recent log of one job.',
  list_jobs: 'List the most recent jobs.',
  list_voices: 'List voice-over voices you can use (preset voices and your own cloned voices).',
  list_packs: 'List installed .lumpack style packs and their items.',
  inspect_pack: 'Check a .lumpack file without installing it and report errors, warnings and items.',
  edit_video: 'Edit your own talking-head clip in a chosen style: cut pauses and retakes, captions, zooms, 9:16 reframe, music.',
  list_broll_library: 'List the clips in your own b-roll library.',
  add_broll: 'Add a clip to your b-roll library.',
  revise_edit: 'Revise a finished edit in plain words ("cut the first 3 seconds", "fewer zooms") without re-analysing.',
  get_edit: 'Status, current step, MP4 path, revisions and checks of one edit.',
  cut_long_video: 'Scan a long video (podcast, livestream, up to 4 hours) and pick the moments that work as standalone reels.',
  get_long: 'Progress of a long-video scan and its scored clip list.',
  build_reels: 'Build reels from the chosen clips of a long video.',
};

// 1. version
const pkgFile = path.join(PKG, 'package.json');
const pkg = readJson(pkgFile);
pkg.version = version;
writeJson(pkgFile, pkg);
console.log(`version ${version}`);

// 2. ảnh chụp tools/list
const transport = new StdioClientTransport({ command: process.execPath, args: [path.join(ROOT, 'mcp', 'server.mjs')], cwd: ROOT, env: { ...process.env }, stderr: 'ignore' });
const client = new Client({ name: 'lumreels-mcp-sync', version });
await client.connect(transport);
const { tools } = await client.listTools();
await client.close();
const keep = ['name', 'title', 'description', 'inputSchema', 'outputSchema', 'annotations'];
const snap = tools.map((t) => Object.fromEntries(keep.filter((k) => t[k] !== undefined).map((k) => [k, t[k]])));
writeJson(path.join(PKG, 'tools.json'), { appVersion: version, tools: snap });
console.log(`tools.json: ${snap.length} tools`);

// 3. MCPB
const manifestFile = path.join(PKG, 'mcpb', 'manifest.json');
const manifest = readJson(manifestFile);
manifest.version = version;
// MCPB: mô tả tool 1 dòng tiếng Anh (danh bạ quốc tế đọc). App thêm tool mới mà chưa có ở đây thì dừng, bắt bổ sung.
const missing = snap.map((t) => t.name).filter((n) => !TOOLS_EN[n]);
if (missing.length) { console.error(`Thiếu mô tả tiếng Anh cho tool: ${missing.join(', ')} → thêm vào TOOLS_EN trong sync.mjs`); process.exit(1); }
manifest.tools = snap.map((t) => ({ name: t.name, description: TOOLS_EN[t.name] }));
writeJson(manifestFile, manifest);

const files = [['manifest.json', fs.readFileSync(manifestFile)]];
const addDir = (dir, prefix) => {
  for (const name of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) addDir(p, `${prefix}${name}/`);
    else files.push([prefix + name, fs.readFileSync(p)]);
  }
};
addDir(path.join(PKG, 'bin'), 'server/bin/');
addDir(path.join(PKG, 'lib'), 'server/lib/');
for (const f of ['package.json', 'tools.json', 'README.md', 'LICENSE']) files.push([`server/${f}`, fs.readFileSync(path.join(PKG, f))]);

const dist = path.join(PKG, 'dist');
fs.mkdirSync(dist, { recursive: true });
const bundleName = `lumreels-mcp-${version}.mcpb`;
const bundle = zip(files);
fs.writeFileSync(path.join(dist, bundleName), bundle);
const sha = crypto.createHash('sha256').update(bundle).digest('hex');
console.log(`dist/${bundleName}: ${bundle.length} bytes, sha256 ${sha}`);

// server.json
writeJson(path.join(PKG, 'server.json'), {
  $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
  name: NAME,
  title: 'LumReels',
  description: DESCRIPTION,
  websiteUrl: 'https://reels.lumtek.net',
  repository: { url: REPO, source: 'github', subfolder: 'packages/lumreels-mcp' },
  icons: [{ src: 'https://reels.lumtek.net/favicon.svg', mimeType: 'image/svg+xml', sizes: ['any'] }],
  version,
  packages: [
    {
      registryType: 'npm',
      registryBaseUrl: 'https://registry.npmjs.org',
      identifier: pkg.name,
      version,
      runtimeHint: 'npx',
      transport: { type: 'stdio' },
      environmentVariables: [{
        name: 'LUMREELS_DIR',
        description: 'Folder of your LumReels install (contains mcp/server.mjs). Optional: auto-detected otherwise.',
        isRequired: false,
        format: 'filepath',
      }],
    },
    {
      registryType: 'mcpb',
      identifier: `${REPO}/releases/download/v${version}/${bundleName}`,
      version,
      fileSha256: sha,
      transport: { type: 'stdio' },
    },
  ],
});
console.log('server.json written');

/** Zip tất định (giờ cố định 1980-01-01, thứ tự cố định, deflate) → cùng nội dung ra cùng SHA-256. */
function zip(entries) {
  const locals = []; const centrals = []; let offset = 0;
  for (const [name, data] of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const crc = zlib.crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
    head.writeUInt16LE(0, 10); head.writeUInt16LE(0x21, 12); head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(comp.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(nameBuf.length, 26); head.writeUInt16LE(0, 28);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(0x031e, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(8, 10);
    cen.writeUInt16LE(0, 12); cen.writeUInt16LE(0x21, 14); cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt16LE(0, 30); cen.writeUInt16LE(0, 32); cen.writeUInt16LE(0, 34); cen.writeUInt16LE(0, 36);
    cen.writeUInt32LE((0o100644 << 16) >>> 0, 38); cen.writeUInt32LE(offset, 42);
    locals.push(head, nameBuf, comp); centrals.push(cen, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cdir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cdir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdir, end]);
}
