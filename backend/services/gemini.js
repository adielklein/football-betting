// Minimal Gemini (Google AI Studio) client over REST, so there is no SDK to
// keep up with. The key lives only on the server (GEMINI_API_KEY).
//   GEMINI_MODELS    comma-separated, tried in order (GEMINI_MODEL also works)
//   GEMINI_BASE_URL  only for tests / a local fake
// Free-tier models are often "overloaded" (503) or out of quota (429), and
// each model has its own quota, so a busy model falls through to the next.
// Aliases first: Google moves them to the newest model, so they don't retire.
const DEFAULT_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'];
const FALL_THROUGH = new Set([0, 404, 429, 500, 503]);
const BUDGET_MS = 55000;

function isEnabled() {
  return !!process.env.GEMINI_API_KEY;
}

function configuredModels() {
  const list = (process.env.GEMINI_MODELS || process.env.GEMINI_MODEL || '').split(',').map((m) => m.trim()).filter(Boolean);
  return list.length ? list : DEFAULT_MODELS;
}

const baseUrl = () => (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/$/, '');

// The models this key can use (ListModels), refreshed every 6 hours. Google
// retires models from time to time: a configured model that's no longer
// listed is skipped, and if fewer than two remain, the newest listed Flash
// models fill in, so the chain heals itself.
const LIST_TTL = 6 * 3600 * 1000;
let listCache = { at: 0, names: null };
async function availableModels(force = false) {
  if (!force && listCache.names && Date.now() - listCache.at < LIST_TTL) return listCache.names;
  try {
    const names = [];
    let token = '';
    for (let page = 0; page < 5; page++) {
      const res = await fetch(baseUrl() + '/v1beta/models?pageSize=1000' + (token ? '&pageToken=' + encodeURIComponent(token) : ''), {
        headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY }, signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      for (const m of data.models || []) {
        if ((m.supportedGenerationMethods || []).includes('generateContent')) names.push(String(m.name).replace(/^models\//, ''));
      }
      token = data.nextPageToken;
      if (!token) break;
    }
    listCache = { at: Date.now(), names };
  } catch {
    // Unknown: keep the last list, or none (then every configured model is tried).
    listCache = { at: Date.now() - LIST_TTL + 10 * 60 * 1000, names: listCache.names };
  }
  return listCache.names;
}

// Newest stable Flash first, then Flash-Lite (no previews, TTS, image or live models).
function bestFlash(names) {
  const ver = (n) => parseFloat((n.match(/^gemini-(\d+(?:\.\d+)?)-/) || [])[1] || 0);
  const plain = names.filter((n) => /^gemini-\d+(\.\d+)?-flash(-lite)?$/.test(n));
  return plain.sort((a, b) => (a.includes('lite') - b.includes('lite')) || ver(b) - ver(a));
}

async function models() {
  const wanted = configuredModels();
  const names = await availableModels();
  if (!names) return wanted;
  const set = new Set(names);
  const chain = wanted.filter((m) => set.has(m));
  const target = Math.max(2, Math.min(3, wanted.length));
  for (const m of bestFlash(names)) {
    if (chain.length >= target) break;
    if (!chain.includes(m)) chain.push(m);
  }
  return chain.length ? chain : wanted;
}

// For the admin system check: each model in the chain, does it exist and
// answer right now (a tiny request), and which Flash models the key can use.
async function checkModels() {
  const names = await availableModels(true);
  const chain = await models();
  const out = { wanted: configuredModels(), chain, listed: !!names, available: names ? bestFlash(names).slice(0, 8) : [], models: [] };
  for (const model of chain) {
    const started = Date.now();
    try {
      const res = await fetch(baseUrl() + '/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'ping' }] }], generationConfig: { maxOutputTokens: 16 } }),
        signal: AbortSignal.timeout(15000)
      });
      const data = res.ok ? null : await res.json().catch(() => ({}));
      out.models.push({ model, status: res.status, ok: res.ok, ms: Date.now() - started, error: data && data.error ? String(data.error.message).slice(0, 160) : undefined });
    } catch (err) {
      out.models.push({ model, status: 0, ok: false, ms: Date.now() - started, error: err.name === 'TimeoutError' ? 'timeout' : err.message });
    }
  }
  return out;
}

class GeminiError extends Error {
  constructor(status, message, tried = []) {
    super(message);
    this.status = status;
    this.tried = tried;
  }
}

// Light thinking keeps answers quick; these requests don't need deep reasoning.
// Gemini 3 takes a level, 2.5 a token budget. A model that rejects the setting
// (the "latest" aliases move) is retried without it, once, and remembered.
const noThinkingConfig = new Set();
function thinkingFor(model) {
  if (noThinkingConfig.has(model)) return null;
  if (model.includes('2.5')) return { thinkingBudget: model.includes('pro') ? 128 : 0 };
  return { thinkingLevel: 'low' };
}

// Streams the answer: onText(delta) gets the visible text as it arrives, and
// onFallback(model) is called when a busy model is skipped.
// A quick feature can ask for its own models (tried first) and a shorter budget.
async function generate(body, { onText = () => {}, onFallback = () => {}, prefer = [], budgetMs = BUDGET_MS } = {}) {
  const deadline = Date.now() + budgetMs;
  const tried = [];
  let lastErr;
  const chain = [...new Set([...prefer, ...(await models())])];
  for (const model of chain) {
    const left = deadline - Date.now();
    if (left < Math.min(3000, budgetMs / 3)) break;
    if (tried.length) onFallback(model);
    try {
      const result = await generateWith(model, body, Math.min(left, 40000), onText);
      return { ...result, model, tried };
    } catch (err) {
      tried.push(model + ':' + err.status);
      if (!lastErr || err.status !== 404) lastErr = err;
      // Once text reached the user, switching models would repeat it.
      if (err.streamed || !FALL_THROUGH.has(err.status)) break;
    }
  }
  // Report the most telling failure: quota/overload beats "not found".
  throw new GeminiError(lastErr ? lastErr.status : 0, lastErr ? lastErr.message : 'no model', tried);
}

async function generateWith(model, body, timeoutMs, onText) {
  const thinking = thinkingFor(model);
  const payload = thinking
    ? { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: thinking } }
    : body;
  const base = baseUrl();
  let res;
  try {
    res = await fetch(base + '/v1beta/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (err) {
    throw new GeminiError(0, err.name === 'TimeoutError' ? 'timeout' : err.message);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const message = (data.error && data.error.message) || 'HTTP ' + res.status;
    if (res.status === 400 && thinking && /think/i.test(message)) {
      noThinkingConfig.add(model);
      return generateWith(model, body, timeoutMs, onText);
    }
    throw new GeminiError(res.status, message);
  }

  // Server-sent events: each "data:" line is a partial GenerateContentResponse.
  const out = { text: '', calls: [], finishReason: null, blocked: null, usage: null };
  const decoder = new TextDecoder();
  let buffer = '';
  const handle = (line) => {
    if (!line.startsWith('data:')) return;
    let chunk;
    try { chunk = JSON.parse(line.slice(5)); } catch { return; }
    const cand = (chunk.candidates || [])[0];
    for (const p of (cand && cand.content && cand.content.parts) || []) {
      // Thought summaries (part.thought) are internal; only the answer is shown.
      if (p.text && !p.thought) {
        out.text += p.text;
        onText(p.text);
      }
      if (p.functionCall) out.calls.push({ name: p.functionCall.name, args: p.functionCall.args || {} });
    }
    if (cand && cand.finishReason) out.finishReason = cand.finishReason;
    if (chunk.promptFeedback && chunk.promptFeedback.blockReason) out.blocked = chunk.promptFeedback.blockReason;
    if (chunk.usageMetadata) out.usage = chunk.usageMetadata;
  };
  try {
    for await (const piece of res.body) {
      buffer += decoder.decode(piece, { stream: true });
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        handle(buffer.slice(0, nl).trim());
        buffer = buffer.slice(nl + 1);
      }
    }
    handle(buffer.trim());
  } catch (err) {
    const e = new GeminiError(0, err.name === 'TimeoutError' ? 'timeout' : err.message);
    e.streamed = out.text.length > 0;
    throw e;
  }
  out.text = out.text.trim();
  return out;
}

const resetModelList = () => { listCache = { at: 0, names: null }; }; // tests

module.exports = { isEnabled, generate, checkModels, resetModelList, GeminiError };
