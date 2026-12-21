#!/usr/bin/env node
// lumreels-mcp: launcher MCP (stdio) cho LumReels.
// Có bản cài LumReels trên máy → chạy mcp/server.mjs của bản đó (cùng Node, stdio nối thẳng).
// Không có → server dự phòng: tools/list vẫn đủ, mỗi tool báo cách cài. Không tải/cài code nào về máy.
// stdout là kênh giao thức MCP: mọi chữ cho người đọc ra stderr.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { locate, candidates, nodeTooOld, MIN_NODE_MAJOR, INSTALL_URL } from '../lib/locate.mjs';
import { runFallback } from '../lib/fallback.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VERSION = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'package.json'), 'utf8')).version;
const arg = process.argv[2];

if (arg === '--version' || arg === '-v') {
  process.stdout.write(VERSION + '\n');
  process.exit(0);
}
if (arg === '--help' || arg === '-h') {
  process.stdout.write(`lumreels-mcp ${VERSION}: MCP (stdio) launcher for the LumReels app.

Usage in an MCP client:  npx -y lumreels-mcp
  --where     show which LumReels install would be used
  --version   print version

Looks for the app in: LUMREELS_DIR, %LOCALAPPDATA%\\LumReels\\app, ~/.lumreels/app.
Install LumReels: ${INSTALL_URL}
`);
  process.exit(0);
}

const found = locate();
const problems = found.ok ? [] : [...(found.problems || [])];
if (found.ok && nodeTooOld()) problems.push(`LumReels needs Node ${MIN_NODE_MAJOR}+, this MCP client started Node ${process.versions.node}`);

if (arg === '--where') {
  for (const c of candidates()) process.stdout.write(`  ${c.from.padEnd(18)} ${c.dir}\n`);
  process.stdout.write(found.ok && !problems.length
    ? `\nUsing LumReels ${found.version} at ${found.dir} (${found.from})\n`
    : `\nNo usable LumReels install.${problems.length ? '\n' + problems.map((p) => '- ' + p).join('\n') : ''}\nInstall: ${INSTALL_URL}\n`);
  process.exit(found.ok && !problems.length ? 0 : 1);
}

if (!found.ok || problems.length) {
  runFallback({ version: VERSION, problems });
} else {
  if (found.version !== VERSION) {
    process.stderr.write(`[lumreels-mcp] launcher ${VERSION}, app ${found.version} at ${found.dir}: tools come from the app\n`);
  }
  const child = spawn(process.execPath, [found.server], { cwd: found.dir, stdio: 'inherit', env: process.env, windowsHide: true });
  const forward = (sig) => { try { child.kill(sig); } catch { /* đã thoát */ } };
  process.on('SIGINT', () => forward('SIGINT'));
  process.on('SIGTERM', () => forward('SIGTERM'));
  child.on('error', (e) => { process.stderr.write(`[lumreels-mcp] cannot start ${found.server}: ${e.message}\n`); process.exit(1); });
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}
