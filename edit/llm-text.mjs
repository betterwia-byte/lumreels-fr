// Gọi LLM lấy chữ cho phần Edit không cần tool: API (nhà cung cấp đang chọn trong "Kiểm tra máy") khi đã cấu hình,
// không thì Claude Code CLI (callClaude, như các bước cắt/đồ hoạ). Luật chọn như generator/rewrite.mjs resolveRewriteEngine.
//   LONG_LLM=auto|api|cli (mặc định auto) · LONG_MODEL=<id model> (mặc định: Anthropic → Sonnet như Edit; nhà khác → model "gen")
// Trả {text, usage:{inputTokens, outputTokens}, costUSD|null, engine, model}.
import { createHash } from 'node:crypto';
import { llmReady, createLLM, textOf, providerConfig } from '../generator/llm.mjs';
import { findClaude } from '../generator/claude.mjs';
import { MODEL_IDS } from '../generator/config.mjs';
import { callClaude, callClaudeContent } from './planner.mjs';

export function textEngine(want = process.env.LONG_LLM || 'auto') {
  if (want === 'api') return llmReady() ? 'api' : null;
  if (want === 'cli') return findClaude() ? 'cli' : null;
  if (llmReady()) return 'api';
  if (findClaude()) return 'cli';
  return null;
}

const authErr = (e) => e?.status === 401 || e?.status === 403 || /40[13]|authentication_error|invalid x-api-key|permission_error/i.test(String(e?.message || ''));
// khoá API hỏng (401/403) → tạm dùng Claude CLI, khỏi gọi lại khoá hỏng. Hết hạn sau 10 phút hoặc khi người dùng
// lưu/đổi khoá, nhà cung cấp, base URL (dấu vân tay cấu hình đổi). Chỉ giữ băm, không giữ khoá.
export const API_BROKEN_TTL = 10 * 60 * 1000;
let apiBroken = null; // { at, fp }
const cfgPrint = () => { try { const c = providerConfig(); return createHash('sha256').update(`${c.id}|${c.baseURL}|${c.key}`).digest('hex').slice(0, 16); } catch { return ''; } };
/** Khoá API đang bị coi là hỏng (còn hạn, cùng cấu hình)? */
export function apiBrokenNow(now = Date.now()) {
  if (!apiBroken) return false;
  if (now - apiBroken.at > API_BROKEN_TTL || apiBroken.fp !== cfgPrint()) { apiBroken = null; return false; }
  return true;
}
export function markApiBroken(at = Date.now()) { apiBroken = { at, fp: cfgPrint() }; }
export function resetApiBroken() { apiBroken = null; }

/** Kết quả có thêm fallback: true khi đã định dùng API mà phải chuyển sang Claude Code (engine = 'cli'). */
export async function callText(prompt, opts = {}) {
  const want = process.env.LONG_LLM || 'auto';
  if (want === 'auto' && apiBrokenNow() && findClaude()) return { ...(await callTextWith('cli', prompt, opts)), fallback: true };
  const engine = textEngine(want);
  try { return await callTextWith(engine, prompt, opts); } catch (e) {
    // auto: khoá API sai/hết hạn mà máy có Claude Code → chuyển sang CLI (như Edit), ghi lại để người dùng biết sửa khoá
    if (engine !== 'api' || want !== 'auto' || !authErr(e) || !findClaude()) throw e;
    markApiBroken();
    (opts.log || (() => {}))(`khoá API bị từ chối (${String(e.message).slice(0, 80)}) → dùng Claude Code CLI`);
    return { ...(await callTextWith('cli', prompt, opts)), fallback: true };
  }
}

async function callTextWith(engine, prompt, { log = () => {}, maxTokens = 6000, timeoutMs = 6 * 60 * 1000 } = {}) {
  if (!engine) throw new Error('Chưa cấu hình AI: mở "Kiểm tra máy" để dán khoá, hoặc cài Claude Code (lệnh claude)');
  if (engine === 'cli') {
    const model = process.env.LONG_MODEL || process.env.EDIT_MODEL || MODEL_IDS.sonnet;
    const r = await callClaude(prompt, { model, log });
    const u = r.usage || {};
    return { text: r.text, engine, model, costUSD: r.costUSD ?? null,
      usage: { inputTokens: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), outputTokens: u.output_tokens || 0 } };
  }
  const llm = createLLM({ maxRetries: 1, timeoutMs });
  const model = process.env.LONG_MODEL || (llm.official ? MODEL_IDS.sonnet : llm.models.gen);
  log(`LLM (API ${llm.label}): ${model}`);
  const msg = await llm.message({ model, maxTokens, content: prompt });
  if (msg.stop_reason === 'refusal') throw new Error(`${model} từ chối trả lời`);
  const u = msg.usage || {};
  const c = llm.cost(model, u);
  return { text: textOf(msg), engine, model, costUSD: c === null ? null : +c.toFixed(5),
    usage: { inputTokens: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), outputTokens: u.output_tokens || 0 } };
}

/**
 * Gọi AI có ẢNH (khối kiểu Anthropic: text + image base64), cùng cấu hình với callText: API khi nhà cung cấp đang chọn đọc
 * được ảnh (vision), không thì Claude Code CLI (stream-json). Không đường nào đọc được ảnh → throw lời thường.
 * Trả {text, engine, model, usage, costUSD}.
 */
export function visionEngine(want = process.env.LONG_LLM || 'auto') {
  const e = textEngine(want);
  if (e !== 'api') return e;
  let vision = true; try { vision = providerConfig().vision !== false; } catch { /* mặc định có */ }
  if (vision) return 'api';
  return want === 'auto' && findClaude() ? 'cli' : null;
}
export async function callVision(blocks, { log = () => {}, maxTokens = 2500, timeoutMs = 4 * 60 * 1000 } = {}) {
  const want = process.env.LONG_LLM || 'auto';
  let engine = want === 'auto' && apiBrokenNow() && findClaude() ? 'cli' : visionEngine(want);
  if (!engine) {
    if (textEngine(want) === 'api') throw new Error('Nhà cung cấp AI đang chọn không đọc được ảnh: chọn nhà có vision trong "Kiểm tra máy" hoặc cài Claude Code');
    throw new Error('Chưa cấu hình AI: mở "Kiểm tra máy" để dán khoá, hoặc cài Claude Code (lệnh claude)');
  }
  const viaCli = async () => {
    const model = process.env.LONG_MODEL || process.env.EDIT_MODEL || MODEL_IDS.sonnet;
    const r = await callClaudeContent(blocks, { model, log, timeoutMs });
    const u = r.usage || {};
    return { text: r.text, engine: 'cli', model, costUSD: r.costUSD ?? null,
      usage: { inputTokens: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), outputTokens: u.output_tokens || 0 } };
  };
  if (engine === 'cli') return viaCli();
  try {
    const llm = createLLM({ maxRetries: 1, timeoutMs });
    const model = process.env.LONG_MODEL || (llm.official ? MODEL_IDS.sonnet : llm.models.gen);
    log(`LLM ảnh (API ${llm.label}): ${model}`);
    const msg = await llm.message({ model, maxTokens, content: blocks });
    if (msg.stop_reason === 'refusal') throw new Error(`${model} từ chối trả lời`);
    const u = msg.usage || {}; const c = llm.cost(model, u);
    return { text: textOf(msg), engine: 'api', model, costUSD: c === null ? null : +c.toFixed(5),
      usage: { inputTokens: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), outputTokens: u.output_tokens || 0 } };
  } catch (e) {
    if (want !== 'auto' || !authErr(e) || !findClaude()) throw e;
    markApiBroken();
    return { ...(await viaCli()), fallback: true };
  }
}
