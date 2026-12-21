<p align="center">
  <a href="https://reels.lumtek.net"><img src="docs/img/readme/banner-en.jpg" alt="LumReels: type your content, pick a style, AI codes the scene and renders a 9:16 video" width="100%"></a>
</p>

<p align="center"><b>English</b> · <a href="README.vi.md">Tiếng Việt</a></p>

<p align="center">
  <a href="https://reels.lumtek.net"><img alt="Browse the styles" src="https://img.shields.io/badge/browse_styles-reels.lumtek.net-ff4f6d?style=for-the-badge"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-a46bff?style=for-the-badge"></a>
  <img alt="Node 22+" src="https://img.shields.io/badge/node-22%2B-3c873a?style=for-the-badge&logo=node.js&logoColor=white">
  <img alt="MCP ready" src="https://img.shields.io/badge/MCP-ready-111?style=for-the-badge">
  <a href="https://pahadiji.github.io/star-catcher/r/lumtekvn/lumreels/"><img alt="Star Catcher" src="https://pahadiji.github.io/star-catcher/badge/lumtekvn/lumreels/trending.svg"></a>
</p>

<p align="center">
  <b>LumReels turns a piece of text into a vertical video in one of 160+ styles: the AI codes a brand-new animated scene for your words and renders it to MP4 with music and voice-over.</b>
</p>

<p align="center">
  <img src="docs/img/readme/demo.webp" alt="Six videos made with LumReels: black hole, ten materials, risograph poster, nacre desert, PS1 low-poly game, long-exposure light trails" width="100%">
  <br><sub>Black hole · Ten materials · Risograph poster · Nacre desert · PS1 low-poly game · Long-exposure light trails</sub>
</p>

**Install**

- **macOS / Linux:** `curl -fsSL https://raw.githubusercontent.com/lumtekvn/lumreels/main/install/unix/install.sh | bash` then run `lumreels`
- **Windows:** download [`LumReels-Setup.zip`](https://github.com/lumtekvn/lumreels/releases/latest/download/LumReels-Setup.zip), extract it, double-click `LumReels-Setup.cmd`

Then paste an Anthropic key, or use Claude Code or a local model, and make your first video. Watch every style with sound on **[reels.lumtek.net](https://reels.lumtek.net)** · [Install details](#install)

---

## What it does

No stock footage and no drag-and-drop templates. The AI reads a written description of the style and **codes a brand-new HTML/SVG/WebGL scene** for your content, checks its own preview frames, then renders a 1080×1920 MP4 with music, sound effects and an English or Vietnamese voice-over.

|  |  |
|---|---|
| 🎬 **160+ styles** | Faceless explainers, ads, mixed-media and Vietnamese culture: cosmic shaders, low-poly 3D, paper cut-outs, 8-bit pixel art, risograph, terminal UIs… Each style is a text file (palette, fonts, layout, beat-by-beat timing), not a video. |
| ✍️ **AI writes the scene** | Claude writes a fresh scene for every piece of content, then checks its own preview frames and fixes what it sees. A **Rewrite script** button fits your text into the style's slots. |
| 🔊 **Sound included** | 6 music styles and ~30 sound effects, all synthesized and synced to the motion. English voices come from Kokoro and Vietnamese voices from VieNeu, both running locally with edge-tts as fallback. Mixed to −14 LUFS. Swap music or voice without re-rendering the picture. |
| 🧩 **Many styles at once** | Turn on **Pick multiple**, choose up to 12 styles, type your content once: one video per style (also `POST /api/jobs/batch`, `--template 009,045`, MCP `templateIds`). |
| 🤖 **Built for AI agents** | MCP server, CLI and REST. Claude, Codex or any agent can create a video, submit a scene, preview, render, schedule, and drop the MP4 into a Google Drive folder. |
| ⏱️ **3 seconds to 10 minutes** | Type `90` or `1:30`. Long videos are split into scenes, and every frame is a pure function of time, so renders are deterministic. |
| 🔤 **Typography that holds up** | 25 font families with full Vietnamese diacritics. Missing glyphs, overflowing text and tiny type are flagged before rendering. |
| ✂️ **Edit your own footage** (beta) | Drop in a talking-head clip you filmed and pick an edit style: LumReels transcribes it (Whisper large-v3, Vietnamese), lets Claude cut the pauses, false starts and retakes, then adds word-timed captions, punch-in zooms, a 9:16 reframe that follows your face, your music ducked under your voice and sound effects, mixed to −14 LUFS. Revise in plain words ("cut the first 3 seconds", "fewer zooms") without re-analysing. One-time setup: `node edit/setup.mjs` (Python 3.10–3.12, ~6 GB with the speech model). UI tab, `node cli.mjs edit`, REST `/api/edits`, MCP `edit_video`. |
| 🎞️ **Long video to reels** (beta) | Paste a file path or a YouTube link (yt-dlp, only videos you have the rights to) of a podcast or livestream up to 4 hours: LumReels transcribes it in resumable 5-minute blocks, Claude picks moments that stand on their own, scores them 0–100 and says why. Review, nudge the edges, pick a style per clip, then build each one into a 9:16 reel you can keep editing in Studio, or let it auto-build the top N. UI tab, `node cli.mjs long`, REST `/api/longs`, MCP `cut_long_video`. |
| 🎥 **B-roll** (beta) | In Edit, LumReels reads what you say and suggests matching cutaways: free stock from Pexels and Pixabay (your own free key), your own clips from **My footage** (tag them, say the tag, it cuts in), or a segment you pick from YouTube right inside the app (search by keyword, Creative Commons by default, set in/out while watching, up to 60 s). Or tick up to 5 clips with **Let AI look** and press **AI pick segments**: the AI watches them and proposes which 2–6 s parts fit which moment of your talk, with a reason for each; accept one or all. B-roll gets its own row on the Studio timeline. CLI `broll-lib`, MCP `add_broll`. |

## Style library

<p align="center">
  <a href="https://reels.lumtek.net"><img src="docs/img/readme/mau.jpg" alt="Grid of LumReels styles" width="100%"></a>
  <br><sub>Every style has been test-rendered with LumReels itself. Click to watch them with sound on <a href="https://reels.lumtek.net">reels.lumtek.net</a>.</sub>
</p>

## Install

### macOS / Linux: one command

```bash
curl -fsSL https://raw.githubusercontent.com/lumtekvn/lumreels/main/install/unix/install.sh | bash
lumreels        # starts the app and opens http://127.0.0.1:4400
```

1. The installer checks for **Node 22+**, **ffmpeg**, **Chrome or Chromium** and **git**. On macOS it installs what is missing with Homebrew if you have it (it never installs Homebrew itself; without it you get the command for each tool). On Linux it uses `apt`, `dnf` or `pacman`: it shows the exact `sudo` command and runs it only after you answer `y`.
2. It clones LumReels into `~/.lumreels/app` at the **latest release tag** (`v*`), runs `npm install`, and writes a small `lumreels` command into `~/.local/bin`. It does not edit your shell profile: if `~/.local/bin` is not on your `PATH`, it prints the line to add.
3. On first launch the **System check** screen opens: paste an Anthropic key or sign in to Claude Code, then click **Make your first video**.

- Check only, change nothing: `curl -fsSL …/install.sh | bash -s -- --dry-run`. Prefer to read it first: `curl -fsSLO https://raw.githubusercontent.com/lumtekvn/lumreels/main/install/unix/install.sh`, read `install.sh`, then `bash install.sh`.
- Options: `--ref v0.6.0` (tag, commit or branch), `--dir <path>` (or `LUMREELS_INSTALL_DIR`), `--bin <path>`, `--yes` (no questions before `sudo`), `--no-deps` (only report missing tools).
- Safe to re-run, and that is how you update. `lumreels update` does the same from the installed copy, once that copy includes `install/unix/install.sh` (releases after v0.6.0; on v0.6.0 run the one-line command again). A clone you switched to your own branch stays on that branch. Log: `~/.lumreels/install.log`.
- Linux: many distros ship a Node older than 22. The installer only takes the distro's `nodejs` package when it is 22 or newer; otherwise it points you to [nodejs.org](https://nodejs.org/en/download) or `nvm install 22`. Chrome installed somewhere unusual: `export CHROME_PATH=/path/to/chrome`.
- `lumreels <command>` runs the CLI, for example `lumreels templates` or `lumreels make --template 009 --content "…"`.
- Uninstall: move any videos you want to keep out of `~/.lumreels/app/jobs`, then `rm -rf ~/.lumreels/app ~/.local/bin/lumreels`. Keys and voices stay in `~/.lumreels` until you delete it.

### Windows: one file, double-click

1. Download [`LumReels-Setup.zip`](https://github.com/lumtekvn/lumreels/releases/latest/download/LumReels-Setup.zip) from the [latest release](https://github.com/lumtekvn/lumreels/releases/latest), extract it, and double-click `LumReels-Setup.cmd` inside.
2. The installer checks for and installs what is missing through `winget`: **Node 22+**, **ffmpeg**, **Google Chrome**, **Git** (anything already there is skipped). It then fetches LumReels into `%LOCALAPPDATA%\LumReels\app`, runs `npm install`, adds a **LumReels** shortcut to the Desktop and Start Menu, and opens the app.
3. On first launch the **System check** screen opens: paste an Anthropic key or sign in to Claude Code, then click **Make your first video**.

Or paste one command into PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -c "irm https://raw.githubusercontent.com/lumtekvn/lumreels/main/install/windows/install.ps1 | iex"
```

- No admin rights needed when a package has a per-user build (`winget --scope user`); Node and Chrome may ask for admin once.
- The installer takes the **latest release tag** (`v*`); with no tag yet it uses `main` and prints a warning. Pin another version with `-Ref v0.2.0` (tag, commit or branch).
- Safe to re-run: an existing install only moves to that `-Ref` and runs `npm install`. Check only, install nothing: `LumReels-Setup.cmd -DryRun`.
- Log: `%LOCALAPPDATA%\LumReels\install.log`. No `winget` on the machine: install **App Installer** from the Microsoft Store and run it again.
- Uninstall: `powershell -ExecutionPolicy Bypass -File "%LOCALAPPDATA%\LumReels\app\install\windows\uninstall.ps1"`. Rendered videos move to `~/.lumreels/backup-…`; keys and voices in `~/.lumreels` stay unless you add `-Purge`.

**Antivirus warnings.** Some antivirus tools (Kaspersky reported `HEUR:Trojan.BAT.Alien.gen`) flag installer scripts by pattern, not by what they do. What the files do: `LumReels-Setup.cmd` only runs `install.ps1` from the same folder (no download); `install.ps1` installs Node, ffmpeg, Chrome and Git through `winget`, clones this repo and runs `npm install`; `start.cmd` opens a minimized PowerShell window that starts the local server on port 4400 and opens your browser. `-ExecutionPolicy Bypass` applies to that one process only and changes no machine setting. Every script is plain text: read it before running, and check the zip against the SHA-256 in the release notes.

**For maintainers:** the installer only sees a new version once a `v*` tag exists on GitHub. To release: bump `version` in `package.json`, commit to `main`, then
`git tag -a v0.2.0 -m "LumReels 0.2.0" && git push origin v0.2.0`. Then attach `LumReels-Setup.zip` (built by `node install/windows/make-setup-zip.mjs`) to the release and paste its SHA-256 into the notes. Use `vX.Y.Z` (the installer sorts by version, so `v0.10.0` beats `v0.9.0`).

### Manual install (any OS)

You need **Node 22+**, **ffmpeg** and **Google Chrome**.

```bash
git clone https://github.com/lumtekvn/lumreels.git
cd lumreels
npm install      # copies three/gsap and 25 font families
npm start        # opens http://127.0.0.1:4400
```

`npm start` checks GitHub for a newer version first and offers to update (`git pull` + `npm install` when dependencies changed). The UI also shows a banner when an update is available. Skip with `LUMREELS_SKIP_UPDATE=1`, auto-accept with `LUMREELS_AUTO_UPDATE=1`.

Pick a style, type your content, choose length, music and voice, then hit **Build video**. The web UI is in English and Vietnamese: it follows your browser language, and the **EN / VI** switch in the top-right corner changes it. The API, CLI and MCP tools work with content in any language.

<p align="center"><img src="docs/img/ui-luoi-mau.png" alt="LumReels UI: style grid on the left; content, length and audio on the right" width="88%"></p>

**Which AI writes the scenes?** LumReels picks the first one available:

1. `api`: an Anthropic key (see below).
2. `claude`: [Claude Code](https://claude.com/claude-code) installed and signed in (`claude auth login`).
3. `agent`: neither, so the job waits for an outside agent to submit the scene over MCP/REST, then renders it.

If the Anthropic key is wrong or revoked (401/403) and Claude Code is available, an *Auto* job switches to Claude Code; otherwise the job fails with a plain message on how to fix it.

**Anthropic key.** Paste it in the app: **System check** → *Paste your Anthropic key* → **Save and check** (the app calls `GET /v1/models`, which costs no tokens, and tells you whether the key works). The key is stored in `~/.lumreels/credentials.json` (move it with `LUMREELS_HOME`), readable only by your account (Windows `icacls`, macOS/Linux `chmod 600`), never written to the repo's `.env`, and never shown in logs or the UI beyond its last 4 characters. When several sources exist, LumReels uses:

1. the key set in the app (`~/.lumreels/credentials.json`);
2. the process environment variable `ANTHROPIC_API_KEY`;
3. `ANTHROPIC_API_KEY` in the `.env` file in the LumReels folder.

**Remove key from app** falls back to 2 or 3 if present. Changing the key in the app takes effect immediately, no restart.

**Other AI providers (optional).** The `api` engine can also go through a third-party provider: **System check** → *AI provider (API)* → pick **OpenRouter**, **DeepSeek**, **Gemini**, **Ollama** or **LM Studio** (both run on this computer), or **Custom** (any OpenAI-compatible `/chat/completions` or Anthropic-compatible `/v1/messages` endpoint). Fill in the Base URL (pre-filled from each provider's docs), the API key, and the model names for scenes / review / script rewrite (free text; review and rewrite default to the scene model), then **Test connection** (one tiny request; it tells you plainly about 401, a wrong path (404), a wrong model name or a timeout) and **Save and use**.

- Each provider has its own key, stored in the same `~/.lumreels/credentials.json` with the same locked-down permissions, shown only by its last 4 characters. A key is tied to the host it was saved for: point the Base URL at a different host and the old key is dropped instead of being sent there.
- Base URLs must be `https://`; plain `http://` is only allowed for `localhost` / `127.0.0.1`.
- Cost: enter $ per 1M input/output tokens if you want it tracked; otherwise the cost shows as "unknown" (no guessing with Anthropic prices). The Opus/Sonnet/Haiku model picker only applies to Anthropic.
- Untick *Model accepts images* for text-only models (DeepSeek, most local models): the template frames are then left out.
- Settings in the app win over `.env`: `LLM_PROVIDER`, `LLM_KIND`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_GEN_MODEL`, `LLM_REVIEW_MODEL`, `LLM_REWRITE_MODEL`, `LLM_PRICE_IN`, `LLM_PRICE_OUT`, `LLM_VISION`, `LLM_MAX_TOKENS` (see `.env.example`).
- The **Claude Code** engine is unchanged and always uses your own Claude sign-in. LumReels deliberately does not pass a third-party `ANTHROPIC_BASE_URL` to it, because that would send your Claude login token to that provider.

**System check** (`GET /api/doctor`) lists Node, ffmpeg, Chrome, free disk space, an AI scene writer (required) and the API key, Claude Code, voices, Git, Ollama (optional), each with a fix. It opens by itself on first launch when something required is missing; once everything required is there and you have no videos yet, a **Make your first video** card appears (template 009, vertical 9:16, 10 seconds, sample text included) that builds with one click.

**Voice-over** is optional. Music and sound effects need nothing extra.

```bash
pip install kokoro soundfile   # English voices, runs locally
pip install vieneu             # Vietnamese voices, runs locally
pip install edge-tts           # online fallback for both
```

## Try it with your agent

LumReels ships an MCP server (stdio) at `mcp/server.mjs`. With the macOS/Linux installer it lives in `~/.lumreels/app/mcp/server.mjs`, with the Windows installer in `%LOCALAPPDATA%\LumReels\app\mcp\server.mjs`; with a manual install, use the folder you cloned.

**Claude Code**

```bash
claude mcp add --scope user lumreels -- node /path/to/lumreels/mcp/server.mjs
claude mcp list    # lumreels should show as Connected
```

**Codex CLI**

```bash
codex mcp add lumreels -- node /path/to/lumreels/mcp/server.mjs
```

or add it to `~/.codex/config.toml` yourself:

```toml
[mcp_servers.lumreels]
command = "node"
args = ["/path/to/lumreels/mcp/server.mjs"]
startup_timeout_sec = 30
tool_timeout_sec = 180
```

**Claude Desktop or any other MCP client**

```jsonc
// claude_desktop_config.json, .mcp.json, or any MCP client config
{
  "mcpServers": {
    "lumreels": { "command": "node", "args": ["/path/to/lumreels/mcp/server.mjs"] }
  }
}
```

Tools include `list_templates`, `rewrite_script`, `create_video`, `submit_scene`, `preview_job`, `render_job` and `set_audio`. Try asking your agent: *"Every morning at 7, take the latest news, make a 30-second video in style 009 and put it in my Drive."*

```bash
node cli.mjs make --template 009 --content script.txt --duration 30 --at 2026-12-01T07:00
node cli.mjs make --template 009 --content script.txt --ratio 16:9   # 9:16 (default) · 16:9 · 4:3 · 3:4
```

## French (voice-over and on-screen text)

French content now works end to end, next to Vietnamese and English:

- **Language detection**: text with French words or letters (`é è ç œ…`, `le/les/des/pour/dans…`) is detected as `fr`. It used to fall back to English (or to Vietnamese when it contained `ê`), so the AI wrote the on-screen text in the wrong language and the voice-over was read by an English or Vietnamese voice.
- **On-screen text**: the build and rewrite prompts ask for natural French with all accents (`é è ê à ç œ`, kept in capitals), French typography (`12 %`, `59 €`) and French replacements for the example labels of the style guidance.
- **Voices**: `ff_siwis` (Kokoro-82M French voice, local, needs `pip install kokoro soundfile` plus `espeak-ng`), `edge:fr-FR-DeniseNeural` / `edge:fr-FR-HenriNeural` (needs network), and `say:Thomas` / `say:Amélie`, the French voices built into macOS (local, nothing to install). With `voice: "auto"` and French content the default is `ff_siwis`; if neither Kokoro nor edge-tts is installed on a Mac, the macOS voice is used.
- **Speech normalisation**: `12 %` is read "12 pour cent", `59 €` "59 euros", `&` "et".

```bash
node cli.mjs make --voice say:Thomas ...   # French voice-over with the macOS voice
```

Check: `node server/test/french-check.mjs`

## How it works

```
content + style ──► PROMPT (style guidance + scene-authoring rules)
                     │
                     ▼
          AI writes scene/index.html ──► 16-frame preview + font check ──► AI fixes
                     │
                     ▼
   HyperFrames (headless Chrome) renders 1080×1920 @ 30fps ──► mix music · SFX · voice ──► out.mp4
```

Each scene is an HTML page that declares `VideoScene.define({ duration, render(t) })`. Every frame is a pure function of `t`, so DOM, SVG, Canvas, WebGL shaders and Three.js all render frame-exact.

## Docs

The detailed docs are in Vietnamese for now. Machine translation handles them well, and the code and CLI flags are self-explanatory.

| | |
|---|---|
| [docs/CHI-TIET.md](docs/CHI-TIET.md) | `.env` options, job lifecycle, full CLI/REST/MCP reference, folder layout, audio, **adding a new style** |
| [docs/HUONG-DAN-KET-NOI-AGENT.md](docs/HUONG-DAN-KET-NOI-AGENT.md) | Connecting Claude, ChatGPT/Codex, scheduling, Google Drive export (with screenshots) |
| [engine/AUTHORING.md](engine/AUTHORING.md) | Scene-authoring rules for the AI (or for you) |
| [templates/GUIDANCE-SPEC.md](templates/GUIDANCE-SPEC.md) | The 12-section format for describing a style |

## License

[MIT](LICENSE). Rendering by [HyperFrames](https://www.npmjs.com/package/hyperframes) (Apache-2.0); fonts under OFL; English TTS by [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0). The repo ships no reference videos. Each style is only a written description, and all on-screen text comes from your content. Third-party licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<p align="center"><sub>Made by Lumtek · Vietnam</sub></p>
