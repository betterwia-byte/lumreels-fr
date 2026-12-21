# Đoạn README đề xuất (chưa dán vào README.md / README.vi.md)

Dán SAU KHI `lumreels-mcp` đã lên npm và Registry (badge npm báo "not found" nếu dán sớm).
Nút Cursor / VS Code: bấm thử 1 lần sau khi dán, định dạng deeplink của hai bên có thể đổi.

## 1. Badge (thêm vào hàng badge đầu README, cạnh "MCP ready")

```html
<a href="https://www.npmjs.com/package/lumreels-mcp"><img alt="npm lumreels-mcp" src="https://img.shields.io/npm/v/lumreels-mcp?style=for-the-badge&label=npm%20lumreels-mcp&color=111"></a>
<a href="https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.lumtekvn/lumreels"><img alt="MCP Registry" src="https://img.shields.io/badge/MCP%20Registry-io.github.lumtekvn%2Flumreels-111?style=for-the-badge"></a>
```

## 2. Thay khối đầu của mục "Try it with your agent" (README.md, tiếng Anh)

````markdown
## Try it with your agent

Install LumReels first (see [Install](#install)), then add the MCP server. The `lumreels-mcp` package finds your install by itself
(`%LOCALAPPDATA%\LumReels\app`, `~/.lumreels/app`, or the folder in `LUMREELS_DIR`):

[![Install in Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](cursor://anysphere.cursor-deeplink/mcp/install?name=lumreels&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsImx1bXJlZWxzLW1jcCJdfQ==)
[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_LumReels_MCP-0098FF?style=flat-square&logo=visualstudiocode&logoColor=white)](https://insiders.vscode.dev/redirect/mcp/install?name=lumreels&config=%7B%22type%22%3A%22stdio%22%2C%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22lumreels-mcp%22%5D%7D)

**Claude Code**
```bash
claude mcp add --scope user lumreels -- npx -y lumreels-mcp
```

**Codex CLI**
```bash
codex mcp add lumreels -- npx -y lumreels-mcp
```

**Claude Desktop**: download `lumreels-mcp-<version>.mcpb` from the [latest release](https://github.com/lumtekvn/lumreels/releases/latest) and drag it into Settings → Extensions. Or add to any MCP client config:

```json
{
  "mcpServers": {
    "lumreels": { "command": "npx", "args": ["-y", "lumreels-mcp"] }
  }
}
```

Check which install it uses: `npx -y lumreels-mcp --where`. Not installed yet? The server still starts and every tool answers with install steps.

The old way still works: `node /path/to/lumreels/mcp/server.mjs`.
````

## 3. Bản tiếng Việt (README.vi.md, mục tương ứng)

````markdown
Cài LumReels trước (xem phần Cài đặt), rồi thêm MCP server. Gói `lumreels-mcp` tự tìm bản cài
(`%LOCALAPPDATA%\LumReels\app`, `~/.lumreels/app`, hoặc thư mục trong biến `LUMREELS_DIR`):

```bash
claude mcp add --scope user lumreels -- npx -y lumreels-mcp
codex mcp add lumreels -- npx -y lumreels-mcp
```

Claude Desktop: tải file `lumreels-mcp-<version>.mcpb` ở [bản phát hành mới nhất](https://github.com/lumtekvn/lumreels/releases/latest) rồi kéo vào Settings → Extensions.

Xem nó đang dùng bản cài nào: `npx -y lumreels-mcp --where`. Chưa cài LumReels thì server vẫn chạy, gọi tool nào cũng trả lời cách cài.
Cách cũ vẫn dùng được: `node <thư mục LumReels>/mcp/server.mjs`.
````
