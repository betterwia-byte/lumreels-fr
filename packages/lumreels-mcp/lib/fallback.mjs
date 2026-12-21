// MCP server dự phòng (stdio, không phụ thuộc gói nào) khi máy chưa có bản cài LumReels dùng được.
// tools/list vẫn trả đủ tool (ảnh chụp tools.json) để client và danh bạ thấy LumReels làm được gì;
// mỗi tools/call trả lỗi rõ ràng kèm cách cài. Không tải, không cài gì về máy.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INSTALL_URL } from './locate.mjs';

const WINDOWS_ZIP = 'https://github.com/lumtekvn/lumreels/releases/latest/download/LumReels-Setup.zip';
const UNIX_INSTALL = 'https://raw.githubusercontent.com/lumtekvn/lumreels/main/install/unix/install.sh';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

function loadTools() {
  try { return JSON.parse(fs.readFileSync(path.join(HERE, '..', 'tools.json'), 'utf8')).tools || []; } catch { return []; }
}

/** Câu báo lỗi đầy đủ cho người dùng (tiếng Anh trước, tiếng Việt sau). */
export function setupMessage(problems = [], version = '') {
  const why = problems.length ? `\nWhat was found:\n${problems.map((p) => `- ${p}`).join('\n')}\n` : '';
  return [
    `LumReels was not found (or is not set up) on this computer, so this tool cannot run yet.${why}`,
    'This MCP package is only a launcher: videos are made by the LumReels app running locally.',
    'Install it with one command:',
    `  Windows: download ${WINDOWS_ZIP}, unzip, double-click LumReels-Setup.cmd`,
    `  macOS / Linux: curl -fsSL ${UNIX_INSTALL} | bash`,
    `Or install by hand (git clone + npm install), see ${INSTALL_URL}`,
    'Then restart your MCP client. If you installed it somewhere else, set LUMREELS_DIR to that folder',
    '(the one containing mcp/server.mjs) in this server\'s env config.',
    '',
    'Máy này chưa có LumReels (hoặc chưa cài xong) nên tool chưa chạy được. Cài bằng một lệnh như trên (Windows: bộ cài zip; macOS/Linux: lệnh curl),',
    'rồi khởi động lại client MCP. Cài ở thư mục khác thì đặt biến LUMREELS_DIR trỏ tới thư mục đó.',
    version ? `\n(lumreels-mcp ${version})` : '',
  ].join('\n');
}

export function runFallback({ version, problems = [], stdin = process.stdin, stdout = process.stdout }) {
  const tools = loadTools();
  const message = setupMessage(problems, version);
  const send = (msg) => stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
  const reply = (id, result) => send({ id, result });
  const error = (id, code, msg) => send({ id, error: { code, message: msg } });

  function handle(msg) {
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;
    const { id, method, params } = msg;
    const isRequest = id !== undefined && id !== null && typeof method === 'string';
    if (!isRequest) return; // notification hoặc response: bỏ qua
    switch (method) {
      case 'initialize': {
        const asked = params?.protocolVersion;
        reply(id, {
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'lumreels', title: 'LumReels (not installed)', version },
          instructions: message,
        });
        return;
      }
      case 'ping': reply(id, {}); return;
      case 'tools/list': reply(id, { tools }); return;
      case 'tools/call': {
        const name = params?.name;
        if (!tools.some((t) => t.name === name)) { error(id, -32602, `Unknown tool: ${name}`); return; }
        reply(id, { isError: true, content: [{ type: 'text', text: message }] });
        return;
      }
      default: error(id, -32601, `Method not found: ${method}`);
    }
  }

  let buf = '';
  stdin.setEncoding('utf8');
  stdin.on('data', (chunk) => {
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).replace(/\r$/, '');
      buf = buf.slice(nl + 1);
      if (!line.trim()) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { send({ id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
      if (Array.isArray(msg)) msg.forEach(handle); else handle(msg);
    }
  });
  stdin.on('end', () => process.exit(0));
  process.stderr.write(`[lumreels-mcp] LumReels app not found, serving setup instructions only. ${INSTALL_URL}\n`);
}
