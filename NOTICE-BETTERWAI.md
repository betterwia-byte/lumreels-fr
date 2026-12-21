# BetterwAI modifications

Based on `lumtekvn/lumreels` @ `90605cf` (MIT, see `LICENSE`, authors unchanged).
Modified by BetterwAI on 2026-12-21: **French support**.

Changed files
- `engine/audio/voice.mjs`: French language detection (`detectLang` returns `fr`; `â ê ô` no longer count as Vietnamese on their own), French voices (`ff_siwis`, `fr-*` edge voices, macOS `say:` voices), French speech normalisation (`%`, `€`, `&`…), macOS `say` synthesis engine and fallback.
- `engine/audio/prefs.mjs`: French voice lists, default French voice, `say:` voices accepted, French sample text, `fr` in the language list.
- `engine/audio/tts_kokoro.py`: Kokoro French pipeline (`lang_code="f"`) for `ff_*` voices.
- `generator/prompt.mjs`, `generator/rewrite.mjs`, `generator/audio-job.mjs`: French on-screen text rules, French script rewrite, French narration prompt.
- `packs/registry.mjs`: French content uses the English guidance when a template has one.
- `server/public/app.js`, `server/public/i18n.js`: French content detection in the UI and language name.
- `server/test/french-check.mjs`: new test file (47 checks).
- `README.md`: section "French (voice-over and on-screen text)".

Third-party notes
- Kokoro-82M is Apache-2.0; its French voice `ff_siwis` comes from the SIWIS dataset (CC BY 4.0, attribution required). It is not bundled: it is downloaded by `pip install kokoro` on first use.
- macOS voices are part of the operating system and are not redistributed.
