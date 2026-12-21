// Đóng gói bộ cài Windows thành dist/LumReels-Setup.zip (LumReels-Setup.cmd + install.ps1 + README.txt)
// và in mã SHA-256 để dán vào ghi chú phát hành.
// Chạy: node install/windows/make-setup-zip.mjs
// Bộ cài không tự tải script nào: .cmd chỉ chạy install.ps1 nằm cùng thư mục sau khi giải nén.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const outDir = join(root, 'dist');
const stage = join(outDir, 'LumReels-Setup');
const zip = join(outDir, 'LumReels-Setup.zip');

rmSync(stage, { recursive: true, force: true });
rmSync(zip, { force: true });
mkdirSync(stage, { recursive: true });
for (const f of ['LumReels-Setup.cmd', 'install.ps1']) copyFileSync(join(here, f), join(stage, f));
writeFileSync(join(stage, 'README.txt'), [
  'LumReels for Windows 10/11',
  '',
  '1. Keep LumReels-Setup.cmd and install.ps1 in the same folder.',
  '2. Double-click LumReels-Setup.cmd.',
  '',
  'What it does: installs missing Node 22+, ffmpeg, Google Chrome and Git through winget,',
  'clones https://github.com/lumtekvn/lumreels into %LOCALAPPDATA%\\LumReels\\app, runs npm install,',
  'adds a LumReels shortcut and opens the app. Log: %LOCALAPPDATA%\\LumReels\\install.log',
  'Both files are plain text: open them in Notepad to read them before running.',
  '',
].join('\r\n'));

if (process.platform === 'win32') {
  execFileSync('powershell', ['-NoProfile', '-Command',
    `Compress-Archive -Path '${stage}\\*' -DestinationPath '${zip}' -Force`], { stdio: 'inherit' });
} else {
  execFileSync('zip', ['-j', '-q', zip, ...['LumReels-Setup.cmd', 'install.ps1', 'README.txt'].map(f => join(stage, f))], { stdio: 'inherit' });
}
rmSync(stage, { recursive: true, force: true });

const sha = createHash('sha256').update(readFileSync(zip)).digest('hex');
console.log(`${zip}\nSHA-256: ${sha}`);
