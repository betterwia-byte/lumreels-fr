// Kiểm gói lumreels-mcp đầu-cuối (chạy sau sync.mjs):  node packages/lumreels-mcp/scripts/check.mjs [--offline]
// 1. server.json hợp lệ theo schema chính thức của MCP Registry (tải từ $schema; --offline thì dùng bản tải sẵn
//    qua biến SERVER_SCHEMA_FILE) + luật riêng: mô tả ≤100, mcpName khớp, version đồng bộ, SHA-256 của .mcpb khớp.
// 2. tools.json khớp tools/list của mcp/server.mjs thật.
// 3. npm pack → cài tarball vào thư mục tạm → chạy bin qua client MCP SDK:
//    a) LUMREELS_DIR = repo này → tools/list đủ tool của app, gọi list_templates chạy thật;
//    b) không có bản cài (LUMREELS_DIR sai, LOCALAPPDATA/HOME trỏ thư mục rỗng) → tools/list vẫn đủ, tool báo lỗi kèm link cài.
// 4. Giải nén .mcpb → chạy server/bin như Claude Desktop (LUMREELS_DIR còn là chỗ giữ chưa thay) → không có bản cài vẫn lỗi đẹp.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const PKG = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ROOT = path.resolve(PKG, '..', '..');
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
let failed = 0;
const check = (ok, label, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

const appVersion = readJson(path.join(ROOT, 'package.json')).version;
const pkg = readJson(path.join(PKG, 'package.json'));
const server = readJson(path.join(PKG, 'server.json'));
const manifest = readJson(path.join(PKG, 'mcpb', 'manifest.json'));
const snap = readJson(path.join(PKG, 'tools.json'));

// 1. server.json
let schema;
if (process.env.SERVER_SCHEMA_FILE) schema = readJson(process.env.SERVER_SCHEMA_FILE);
else schema = await (await fetch(server.$schema)).json();
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
const valid = ajv.validate(schema, server);
check(valid, `server.json hợp lệ theo ${server.$schema}`, valid ? '' : ajv.errorsText());
check(server.description.length <= 100, `description ≤100 ký tự (${server.description.length})`);
check(pkg.mcpName === server.name, `package.json mcpName = server.json name (${server.name})`);
check(fs.readFileSync(path.join(PKG, 'README.md'), 'utf8').includes(`mcp-name: ${server.name}`), 'README gói có dòng mcp-name');
const versions = [pkg.version, server.version, manifest.version, snap.appVersion, ...server.packages.map((p) => p.version)];
check(versions.every((v) => v === appVersion), `version đồng bộ với app ${appVersion}`, versions.join(','));
const npmPkg = server.packages.find((p) => p.registryType === 'npm');
check(npmPkg?.identifier === pkg.name, `server.json npm identifier = ${pkg.name}`);
const mcpbPkg = server.packages.find((p) => p.registryType === 'mcpb');
const bundleFile = path.join(PKG, 'dist', `lumreels-mcp-${appVersion}.mcpb`);
const bundle = fs.existsSync(bundleFile) ? fs.readFileSync(bundleFile) : null;
check(!!bundle && crypto.createHash('sha256').update(bundle).digest('hex') === mcpbPkg?.fileSha256, 'fileSha256 khớp dist/.mcpb');
check(/mcp/.test(mcpbPkg?.identifier || '') && mcpbPkg.identifier.startsWith('https://github.com/'), 'identifier mcpb là GitHub Release và chứa "mcp"');

// 2. tools.json khớp app
const T = (env) => new StdioClientTransport({ ...env, stderr: 'pipe' });
async function connect(command, args, env, cwd) {
  const transport = T({ command, args, env, cwd });
  let err = '';
  transport.stderr?.on('data', (d) => { err += d; });
  const client = new Client({ name: 'lumreels-mcp-check', version: '1.0.0' });
  await client.connect(transport);
  return { client, stderr: () => err };
}
const live = await connect(process.execPath, [path.join(ROOT, 'mcp', 'server.mjs')], { ...process.env }, ROOT);
const liveTools = (await live.client.listTools()).tools.map((t) => t.name);
check(live.client.getServerVersion()?.version === appVersion, `mcp/server.mjs báo serverInfo.version = ${appVersion}`, live.client.getServerVersion()?.version);
await live.client.close();
check([server.description, manifest.description].every((d) => d.includes('160+')), 'mô tả ghi "160+ styles"');
check(manifest.tools.every((t) => t.description && !/[à-ỹđĐ]/i.test(t.description)), 'mô tả tool trong manifest MCPB là tiếng Anh');
{
  const { candidates, locate } = await import('../lib/locate.mjs');
  const tilde = candidates({ LUMREELS_DIR: '~/lumreels' })[0];
  check(tilde.dir === path.join(os.homedir(), 'lumreels'), 'LUMREELS_DIR "~/lumreels" mở ~ ra thư mục nhà', tilde.dir);
  const rel = locate({ LUMREELS_DIR: 'app', LOCALAPPDATA: '' });
  check(!rel.ok && /absolute path/.test(rel.problems?.[0] || ''), 'LUMREELS_DIR tương đối bị từ chối, báo rõ', rel.problems?.[0]);
}
const snapNames = snap.tools.map((t) => t.name);
check(JSON.stringify(liveTools) === JSON.stringify(snapNames), `tools.json khớp app (${snapNames.length} tool)`);

// 3. npm pack + cài tarball
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lumreels-mcp-check-'));
const packOut = execSync(`npm pack --json --pack-destination "${tmp}"`, { cwd: PKG, encoding: 'utf8' });
const packed = JSON.parse(packOut)[0];
const packedFiles = packed.files.map((f) => f.path).sort();
console.log(`      tarball ${packed.filename}: ${packed.files.length} file, ${packed.size} B (${packedFiles.join(', ')})`);
check(!packedFiles.some((f) => /\.env|server\.json|dist\/|scripts\//.test(f)), 'tarball chỉ có file cần (không .env/scripts/dist)');
const inst = path.join(tmp, 'install');
fs.mkdirSync(inst);
fs.writeFileSync(path.join(inst, 'package.json'), '{"name":"t","private":true}');
execSync(`npm install --no-audit --no-fund --ignore-scripts "${path.join(tmp, packed.filename)}"`, { cwd: inst, stdio: 'ignore' });
const bin = path.join(inst, 'node_modules', 'lumreels-mcp', 'bin', 'lumreels-mcp.mjs');
check(fs.existsSync(bin) && fs.existsSync(path.join(inst, 'node_modules', '.bin', process.platform === 'win32' ? 'lumreels-mcp.cmd' : 'lumreels-mcp')), 'cài tarball ra bin lumreels-mcp');
const empty = path.join(tmp, 'empty-home');
fs.mkdirSync(empty);
const noInstallEnv = { ...process.env, LUMREELS_DIR: path.join(tmp, 'khong-co'), LOCALAPPDATA: empty, USERPROFILE: empty, HOME: empty };

// 3a. có bản cài
{
  const { client } = await connect(process.execPath, [bin], { ...process.env, LUMREELS_DIR: ROOT }, inst);
  const names = (await client.listTools()).tools.map((t) => t.name);
  check(JSON.stringify(names) === JSON.stringify(liveTools), `có bản cài: tools/list đủ ${names.length} tool qua launcher`);
  const r = await client.callTool({ name: 'list_templates', arguments: { query: 'tài chính' } });
  const n = r.isError ? -1 : JSON.parse(r.content[0].text).count;
  check(!r.isError && n > 0, `có bản cài: list_templates chạy thật (${n} mẫu)`);
  await client.close();
}
// 3b. không có bản cài
async function expectFallback(label, command, args, env, cwd) {
  const { client, stderr } = await connect(command, args, env, cwd);
  const info = client.getServerVersion();
  const names = (await client.listTools()).tools.map((t) => t.name);
  check(JSON.stringify(names) === JSON.stringify(snapNames), `${label}: tools/list vẫn đủ ${names.length} tool`, `server ${info?.name} ${info?.version}`);
  const r = await client.callTool({ name: 'create_video', arguments: { templateId: '009', content: 'x' } });
  const msg = r.content?.[0]?.text || '';
  check(r.isError === true && msg.includes('https://github.com/lumtekvn/lumreels#install') && msg.includes('LUMREELS_DIR') && msg.includes('install/unix/install.sh | bash') && msg.includes('LumReels-Setup.zip'), `${label}: tool trả isError kèm bộ cài một lệnh + link cài + LUMREELS_DIR`);
  let unknownErr = false;
  try { await client.callTool({ name: 'khong_co', arguments: {} }); } catch { unknownErr = true; }
  check(unknownErr, `${label}: tool lạ trả lỗi JSON-RPC`);
  await client.ping();
  await client.close();
  return { msg, stderr: stderr() };
}
const fb = await expectFallback('không có bản cài', process.execPath, [bin], noInstallEnv, inst);
console.log('      --- lời báo cho người dùng ---\n' + fb.msg.split('\n').map((l) => '      ' + l).join('\n'));
const where = (() => { try { return execSync(`"${process.execPath}" "${bin}" --where`, { env: noInstallEnv, encoding: 'utf8' }); } catch (e) { return e.stdout; } })();
check(where.includes('No usable LumReels install'), '--where báo không có bản cài');

// 4. MCPB
const mcpbDir = path.join(tmp, 'mcpb');
unzip(bundle, mcpbDir);
const mm = readJson(path.join(mcpbDir, 'manifest.json'));
check(fs.existsSync(path.join(mcpbDir, mm.server.entry_point)) && mm.tools.length === snapNames.length, `mcpb: manifest ${mm.manifest_version}, entry_point có, ${mm.tools.length} tool`);
const mcpbBin = mm.server.mcp_config.args[0].replace('${__dirname}', mcpbDir);
await expectFallback('mcpb, LUMREELS_DIR để trống', process.execPath, [mcpbBin], { ...noInstallEnv, LUMREELS_DIR: '${user_config.lumreels_dir}' }, mcpbDir);
{
  const { client } = await connect(process.execPath, [mcpbBin], { ...process.env, LUMREELS_DIR: ROOT }, mcpbDir);
  const names = (await client.listTools()).tools.map((t) => t.name);
  check(names.length === liveTools.length, `mcpb, có bản cài: ${names.length} tool`);
  await client.close();
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `\n${failed} FAIL` : '\nTẤT CẢ PASS');
process.exit(failed ? 1 : 0);

function unzip(buf, dest) {
  let eocd = buf.length - 22;
  while (buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  let p = buf.readUInt32LE(eocd + 16);
  const count = buf.readUInt16LE(eocd + 10);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10); const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28); const elen = buf.readUInt16LE(p + 30); const clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42); const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    const lnlen = buf.readUInt16LE(off + 26); const lelen = buf.readUInt16LE(off + 28);
    const data = buf.subarray(off + 30 + lnlen + lelen, off + 30 + lnlen + lelen + csize);
    const out = path.join(dest, name);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, method === 8 ? zlib.inflateRawSync(data) : data);
    p += 46 + nlen + elen + clen;
  }
}
