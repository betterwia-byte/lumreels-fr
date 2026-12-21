# Đưa LumReels lên MCP Registry (và các danh bạ)

Gói phát hành: **`lumreels-mcp`** trên npm (thư mục `packages/lumreels-mcp/`), tên trên Registry **`io.github.lumtekvn/lumreels`**.
Gói chỉ là launcher: tìm bản cài LumReels trên máy rồi chạy `mcp/server.mjs` của bản đó; không có bản cài thì vẫn liệt kê đủ tool, gọi tool nào cũng trả lời cách cài. Gói không tải hay cài code nào về máy người dùng.

```
packages/lumreels-mcp/
  package.json        tên lumreels-mcp, bin lumreels-mcp, mcpName io.github.lumtekvn/lumreels, không có dependency
  bin/lumreels-mcp.mjs   vào: --where / --version / --help, còn lại chạy MCP stdio
  lib/locate.mjs      tìm bản cài: LUMREELS_DIR → %LOCALAPPDATA%\LumReels\app → ~/.lumreels/app
  lib/fallback.mjs    server dự phòng (JSON-RPC stdio tự viết, 0 phụ thuộc)
  tools.json          ảnh chụp tools/list của app (sinh tự động)
  server.json         khai báo cho MCP Registry (sinh tự động, KHÔNG vào gói npm)
  mcpb/manifest.json  manifest MCPB 0.3 (bản cài 1 file cho Claude Desktop)
  scripts/sync.mjs    đồng bộ version + tools.json + build dist/*.mcpb + ghi server.json
  scripts/check.mjs   kiểm đầu-cuối (schema, npm pack, cài tarball, client MCP SDK, mcpb)
  dist/               (gitignore) lumreels-mcp-<version>.mcpb
```

Version gói = version app (`package.json` gốc). `sync.mjs` chép sang mọi chỗ.

## Mỗi lần ra bản app mới (vd 0.6.0)

Chạy ở gốc repo, sau khi đã `npm install` và đã nâng version app:

```powershell
node packages/lumreels-mcp/scripts/sync.mjs
node packages/lumreels-mcp/scripts/check.mjs     # phải kết thúc "TẤT CẢ PASS"
git add packages/lumreels-mcp ; git commit -m "chore(mcp): lumreels-mcp 0.6.0"
```

`check.mjs` tải schema từ `static.modelcontextprotocol.io` (cần mạng). Không có mạng: tải file schema trước rồi đặt `SERVER_SCHEMA_FILE=<đường dẫn>`.

Lời báo cài trong chế độ dự phòng dẫn tới bộ cài một lệnh macOS/Linux (`main/install/unix/install.sh`, thuộc nhánh growth-funnel) và `releases/latest/download/LumReels-Setup.zip`. Chỉ đăng npm sau khi nhánh đó đã merge và đã tag bản có bộ cài unix, nếu không link curl sẽ 404.

Thứ tự bắt buộc: **npm trước, Registry sau** (Registry đọc `mcpName` trong gói npm đã đăng để xác minh chủ sở hữu).

### 1. Đăng gói npm (founder tự làm)

```powershell
npm view lumreels-mcp            # lần đầu phải ra 404 (tên còn trống; ngày 16/12/2026 đã kiểm là còn trống)
npm login                        # đăng nhập tài khoản npm của Lumtek, nhập OTP nếu có 2FA
cd packages/lumreels-mcp
npm publish --access public
npm view lumreels-mcp version    # phải ra 0.6.0
```

Thử nhanh trên máy: `npx -y lumreels-mcp --where`.

### 2. Đưa file .mcpb lên GitHub Release (founder tự làm)

`server.json` có 2 gói: npm và MCPB. Gói MCPB trỏ tới
`https://github.com/lumtekvn/lumreels/releases/download/v0.6.0/lumreels-mcp-0.6.0.mcpb` kèm `fileSha256`. Registry không tự kiểm hash nhưng client kiểm trước khi cài, nên phải đưa lên **đúng file vừa sinh ở bước sync** (sync lại là phải upload lại):

```powershell
gh release upload v0.6.0 packages/lumreels-mcp/dist/lumreels-mcp-0.6.0.mcpb --clobber
```

Không muốn phát hành MCPB: xoá khối `"registryType": "mcpb"` trong `packages/lumreels-mcp/server.json` trước bước 3 (chạy `check.mjs` sẽ báo FAIL dòng mcpb, bỏ qua được).

File `.mcpb` còn dùng được ngay: kéo thả vào Claude Desktop (Settings → Extensions) để cài.

### 3. Đăng lên MCP Registry chính thức (founder tự làm)

Cài `mcp-publisher` (Windows PowerShell, theo quickstart chính thức):

```powershell
$arch = if ([System.Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture -eq "Arm64") { "arm64" } else { "amd64" }
Invoke-WebRequest -Uri "https://github.com/modelcontextprotocol/registry/releases/latest/download/mcp-publisher_windows_$arch.tar.gz" -OutFile "mcp-publisher.tar.gz"
tar xf mcp-publisher.tar.gz mcp-publisher.exe ; rm mcp-publisher.tar.gz
# chép mcp-publisher.exe vào một thư mục trong PATH
```

(macOS: `brew install mcp-publisher`.)

Đăng nhập và đăng:

```powershell
mcp-publisher login github       # in mã thiết bị → mở https://github.com/login/device, nhập mã, duyệt
cd packages/lumreels-mcp
mcp-publisher publish            # đọc server.json trong thư mục này
```

Đăng nhập bằng tài khoản GitHub **lumtekvn** (hoặc tài khoản là thành viên tổ chức lumtekvn): tên `io.github.lumtekvn/...` chỉ người có quyền trên namespace đó mới đăng được. Lỗi "You do not have permission to publish this server" là sai tài khoản; "Invalid or expired Registry JWT token" thì chạy lại `mcp-publisher login github`.

Kiểm:

```powershell
curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.lumtekvn/lumreels"
```

Mỗi version chỉ đăng được 1 lần (cả npm lẫn Registry). Sửa launcher mà app chưa lên version: đợi bản app sau, hoặc đặt tay version gói kiểu `0.6.1` cho cả `package.json` gói và `server.json` (khi đó `check.mjs` báo lệch version, chấp nhận được).

### 4. Smithery

Từ 31/10/2026 Smithery (đã về Arcade) **tắt CLI, SDK, API, tài khoản và proxy**; chỉ còn danh bạ công khai, do Arcade chọn lọc ("curated set of verified servers"). Trang thông báo không nói cách tự đăng server mới, và các trang tài liệu cũ (`smithery.ai/docs/...`, gồm `smithery mcp publish ./server.mcpb`) đã 404. Nên bỏ qua bước này; muốn có mặt ở đó thì gửi thư theo địa chỉ trên trang https://smithery.ai/future kèm link Registry + npm.

### 5. Các danh bạ khác

- **PulseMCP**: Sub-Registry API của họ nói lấy thẳng `server.json` đã đăng trên Registry chính thức, nên đăng bước 3 là đủ.
- **Glama**: repo đã có `glama.json` ở gốc; Glama đọc từ GitHub.
- **GitHub MCP Registry** (github.com/mcp): bài giới thiệu của GitHub nói server đăng lên registry cộng đồng mã nguồn mở sẽ tự hiện ở đó; tao chưa xác minh được cơ chế lấy dữ liệu cụ thể.

## Nguồn (đọc ngày 16/12/2026)

- Registry quickstart: https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/quickstart.mdx
- Loại gói (npm `mcpName`, MCPB phải trên GitHub/GitLab Release, URL chứa "mcp", bắt buộc `fileSha256`): https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/package-types.mdx
- Schema server.json: https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json
- MCPB manifest 0.3: https://github.com/modelcontextprotocol/mcpb/blob/main/MANIFEST.md và https://github.com/modelcontextprotocol/mcpb/tree/main/schemas
- Smithery thay đổi: https://smithery.ai/future
- PulseMCP Sub-Registry API: https://pulsemcp.com/api/docs/v0.1
- GitHub MCP Registry: https://github.blog/ai-and-ml/meet-the-github-mcp-registry-the-fastest-way-to-discover-mcp-servers
