# lumreels-mcp

MCP server (stdio) for [LumReels](https://github.com/lumtekvn/lumreels): let Claude, Codex or any MCP client turn text into vertical 9:16 MP4 reels, with 160+ styles, voice-over, music and captions, rendered on your own computer.

<!-- mcp-name: io.github.lumtekvn/lumreels -->

This package is a small launcher. The videos are made by the LumReels app, which you install once:

- Windows: the one-click installer, see [Install](https://github.com/lumtekvn/lumreels#install).
- macOS / Linux: `git clone` + `npm install`, same page.

The launcher never downloads or installs anything by itself.

## Add it to your MCP client

```bash
claude mcp add --scope user lumreels -- npx -y lumreels-mcp
codex mcp add lumreels -- npx -y lumreels-mcp
```

Any other client (Claude Desktop, Cursor, `.mcp.json`):

```json
{
  "mcpServers": {
    "lumreels": { "command": "npx", "args": ["-y", "lumreels-mcp"] }
  }
}
```

## How it finds LumReels

In this order, first match wins:

1. `LUMREELS_DIR` environment variable: absolute path of the folder that contains `mcp/server.mjs` (`~/...` works)
2. `%LOCALAPPDATA%\LumReels\app` (Windows installer)
3. `~/.lumreels/app`

When found, it runs that install's `mcp/server.mjs` with the same Node, so the tools always match your app version. When not found, the server still starts and lists every tool, but each call answers with install steps.

Check what it sees:

```bash
npx -y lumreels-mcp --where
```

LumReels itself needs Node 22 or newer.

## Tools

`list_templates`, `get_template`, `create_video`, `rewrite_script`, `submit_scene`, `preview_job`, `render_job`, `set_audio`, `get_job`, `list_jobs`, `list_voices`, `list_packs`, `inspect_pack`, `edit_video`, `list_broll_library`, `add_broll`, `revise_edit`, `get_edit`, `cut_long_video`, `get_long`, `build_reels`. Full reference: [docs/CHI-TIET.md](https://github.com/lumtekvn/lumreels/blob/main/docs/CHI-TIET.md).

## License

MIT
