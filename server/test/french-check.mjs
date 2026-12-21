#!/usr/bin/env node
// Check French support (voice-over, language detection, prompts). No network, no AI call.
//   node server/test/french-check.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { detectLang, voiceLang, toSpeech, isSayVoice, isKokoroFrVoice, edgeVoiceFor, synthVoice, DEFAULT_VOICE_FR } from '../../engine/audio/voice.mjs';
import { defaultVoiceFor, voiceEngine, normalizeAudioPrefs, audioOptions, sampleTextFor, KOKORO_FR_VOICES } from '../../engine/audio/prefs.mjs';
import { screenLangRule, screenTextCheck } from '../../generator/prompt.mjs';

let fail = 0; let pass = 0;
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, String(extra).slice(0, 300)); } };
const eq = (got, want, name) => ok(got === want, name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// ---------- A. detectLang: French is recognised, vi/en behaviour unchanged ----------
eq(detectLang("Économisez 12 % chaque mois : l'été arrive, préparez-vous à être prêts !"), 'fr', 'fr: sentence with é/ê/à');
eq(detectLang('Découvrez notre nouvelle offre pour les créatrices'), 'fr', 'fr: function words');
eq(detectLang("C'est la fête de la musique"), 'fr', "fr: c'est + la fête");
eq(detectLang('Maçon œuvre'), 'fr', 'fr: ç / œ alone');
eq(detectLang('Save twelve percent more every month.'), 'en', 'en: unchanged');
eq(detectLang('The plus side of it is the price on Monday'), 'en', 'en: "plus"/"on" are not French signals');
eq(detectLang("I'd say it's the best offer, don't miss it"), 'en', 'en: contractions are not French elisions');
eq(detectLang('Tiết kiệm 12% mỗi tháng, đặt hàng ngay'), 'vi', 'vi: unchanged');
eq(detectLang('Xin chào các bạn, mời ông vào'), 'vi', 'vi: ô/ê without other marks still vi');
eq(detectLang('Ông'), 'vi', 'vi: lone ô stays vi (legacy rule)');
eq(detectLang(''), 'vi', 'empty stays vi');
eq(detectLang('1234'), 'vi', 'digits only stays vi');

// ---------- B. voices ----------
eq(voiceLang('ff_siwis'), 'fr', 'voiceLang ff_siwis');
eq(voiceLang('edge:fr-FR-DeniseNeural'), 'fr', 'voiceLang edge fr');
eq(voiceLang('fr-CA-SylvieNeural'), 'fr', 'voiceLang edge fr-CA (bare)');
eq(voiceLang('say:Thomas'), 'fr', 'voiceLang say:Thomas');
eq(voiceLang('say:Amélie'), 'fr', 'voiceLang say:Amélie');
eq(voiceLang('af_heart'), 'en', 'voiceLang af_heart unchanged');
eq(voiceLang('Hải Đăng'), 'vi', 'voiceLang Hải Đăng unchanged');
ok(isKokoroFrVoice('ff_siwis') && !isKokoroFrVoice('af_heart'), 'isKokoroFrVoice');
ok(isSayVoice('say:Thomas') && !isSayVoice('say:;rm -rf') && !isSayVoice('Thomas'), 'isSayVoice rejects shell-ish names');
eq(defaultVoiceFor('fr'), DEFAULT_VOICE_FR, 'defaultVoiceFor fr');
eq(defaultVoiceFor('en'), 'af_heart', 'defaultVoiceFor en unchanged');
eq(defaultVoiceFor('vi'), 'Hải Đăng', 'defaultVoiceFor vi unchanged');
eq(edgeVoiceFor('ff_siwis'), 'fr-FR-DeniseNeural', 'edge fallback for ff_siwis');
eq(edgeVoiceFor('say:Thomas'), 'fr-FR-HenriNeural', 'edge fallback for say:Thomas');
eq(edgeVoiceFor('af_heart'), 'en-US-AvaMultilingualNeural', 'edge fallback for af_heart unchanged');
ok(voiceEngine('say:Thomas').engine === 'say', 'voiceEngine say:Thomas -> say');
ok(['kokoro', 'edge', 'say'].includes(voiceEngine('ff_siwis').engine) && voiceEngine('ff_siwis').lang === 'fr', 'voiceEngine ff_siwis resolves to a French engine', JSON.stringify(voiceEngine('ff_siwis')));
ok(normalizeAudioPrefs({ voice: 'ff_siwis' }).voice === 'ff_siwis', 'normalizeAudioPrefs accepts ff_siwis');
ok(normalizeAudioPrefs({ voice: 'say:Thomas' }).voice === 'say:Thomas', 'normalizeAudioPrefs accepts say:Thomas');
ok(normalizeAudioPrefs({ voice: 'edge:fr-FR-HenriNeural' }).voice === 'edge:fr-FR-HenriNeural', 'normalizeAudioPrefs accepts edge fr');
let threw = false; try { normalizeAudioPrefs({ voice: 'say:x;y' }); } catch { threw = true; }
ok(threw, 'normalizeAudioPrefs rejects odd say: name');
ok(/pour cent/.test(sampleTextFor('ff_siwis')) && /Bonjour/.test(sampleTextFor('say:Thomas')), 'French sample text');
const opts = audioOptions();
ok(opts.langs.some((l) => l.id === 'fr'), 'audioOptions lists Français');
ok(KOKORO_FR_VOICES.every((v) => v.lang === 'fr'), 'KOKORO_FR_VOICES are fr');

// ---------- C. text → speech ----------
eq(toSpeech('Économisez 12 % & plus', 'fr'), 'Économisez 12 pour cent et plus', 'toSpeech fr: % and &');
eq(toSpeech('Dès 59 € seulement', 'fr'), 'Dès 59 euros seulement', 'toSpeech fr: €');
eq(toSpeech('Dès 59€', 'fr'), 'Dès 59 euros', 'toSpeech fr: 59€');
eq(toSpeech('12,5 %', 'fr'), '12,5 pour cent', 'toSpeech fr: decimal comma');
eq(toSpeech('12 %', 'vi'), '12 phần trăm', 'toSpeech vi unchanged');
eq(toSpeech('12%', 'en'), 'twelve percent', 'toSpeech en unchanged');
eq(toSpeech('contact@lumreels.fr', 'fr'), 'contact arobase lumreels point fr', 'toSpeech fr: @ and .fr');

// ---------- D. prompts ----------
const rule = screenLangRule('fr', 'vi');
ok(/TIẾNG PHÁP/.test(rule) && /é è ê à/.test(rule) && /12 %/.test(rule), 'screenLangRule fr demands French with accents');
ok(!/KHÔNG dịch sang tiếng Việt, không để sót/.test(rule), 'screenLangRule fr is not the English rule');
ok(/TIẾNG ANH/.test(screenLangRule('en', 'vi')), 'screenLangRule en unchanged');
ok(/TIẾNG PHÁP/.test(screenTextCheck('fr')) && /TIẾNG ANH/.test(screenTextCheck('en')), 'screenTextCheck fr/en');

// ---------- E. real synthesis with the macOS voice (skipped if not a Mac or no ffmpeg) ----------
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
if (process.platform === 'darwin' && hasFfmpeg) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fr-check-'));
  const out = await synthVoice([{ t: 0.2, text: 'Économisez 12 % chaque mois.' }], dir, { engine: 'say', voice: 'say:Thomas', log: () => {} });
  ok(out.length === 1 && out[0].dur > 1 && fs.existsSync(out[0].file), 'say:Thomas synthesises a French line', JSON.stringify(out));
  fs.rmSync(dir, { recursive: true, force: true });
} else console.log('SKIP say:Thomas synthesis (needs macOS + ffmpeg)');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
