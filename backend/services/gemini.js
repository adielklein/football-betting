// Minimal Gemini (Google AI Studio) client over REST, so there is no SDK to
// keep up with. The key lives only on the server (GEMINI_API_KEY).
//   GEMINI_MODELS    comma-separated, tried in order (GEMINI_MODEL also works)
//   GEMINI_BASE_URL  only for tests / a local fake
// Free-tier models are often "overloaded" (503) or out of quota (429), and
// each model has its own quota, so a busy model falls through to the next.
// Aliases first: Google moves them to the newest model, so they don't retire.
// The chain is filled up to MAX_CHAIN from the newest Flash models the key can
// use, so when the first ones are busy there are always more to fall back on.
const DEFAULT_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-3-flash-preview', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const MAX_CHAIN = 6;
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

// A model that answered 404 ("no longer available to new users" - listed, but
// not for this key) is skipped for a day, so the chain doesn't keep paying for it.
const DEAD_MS = 24 * 3600 * 1000;
const dead = new Map();
const isDead = (m) => dead.has(m) && Date.now() - dead.get(m) < DEAD_MS;
const markDead = (m, err) => { if (err && err.status === 404) dead.set(m, Date.now()); };

async function models() {
  const wanted = configuredModels().filter((m) => !isDead(m));
  const names = await availableModels();
  if (!names) return wanted;
  const set = new Set(names);
  const chain = wanted.filter((m) => set.has(m));
  const target = MAX_CHAIN;
  for (const m of bestFlash(names)) {
    if (chain.length >= target) break;
    if (isDead(m)) continue;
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
// race: N > 1 sends the request to the first N models at once and keeps the
// first good answer (the others are cancelled); if all N fail, the rest of the
// chain is tried one by one. Free-tier models are often slow or busy, and each
// has its own quota, so racing trades a few extra requests for a fast answer.
// Streaming text (onText) is not offered while racing.
// onThought(text): תקצירי המחשבה של המודל (includeThoughts) - רק כשמבקשים.
// במרוץ מועברות המחשבות של המודל הראשון שהתחיל לחשוב, כדי שלא יתערבבו.
async function generate(body, { onText = () => {}, onFallback = () => {}, onThought = null, prefer = [], budgetMs = BUDGET_MS, race = 1, raceMs = 40000 } = {}) {
  const deadline = Date.now() + budgetMs;
  const tried = [];
  let lastErr;
  let chain = [...new Set([...prefer.filter((m) => !isDead(m)), ...(await models())])];

  if (race > 1 && chain.length > 1) {
    const racers = chain.slice(0, race);
    chain = chain.slice(race);
    const stop = new AbortController();
    const started = Date.now();
    // raceMs: כמה מחכים למרוץ, כדי שאם כולם נתקעו יישאר זמן לגיבוי
    let thinker = null;
    const thoughtOf = (model) => (onThought ? (t) => { thinker = thinker || model; if (thinker === model) onThought(t); } : null);
    const runs = racers.map((model) => generateWith(model, body, Math.min(deadline - Date.now(), raceMs), () => {}, stop.signal, thoughtOf(model))
      .then((result) => {
        // An empty answer (no text, no calls) is not a win
        if (!result.text && !result.calls.length) throw new GeminiError(0, 'empty answer');
        return { ...result, model };
      })
      .catch((err) => { tried.push(model + ':' + (err.status || 0)); markDead(model, err); throw err; }));
    try {
      const win = await Promise.any(runs);
      stop.abort();
      return { ...win, tried, raced: racers, ms: Date.now() - started };
    } catch (agg) {
      const errs = (agg.errors || []).filter(Boolean);
      lastErr = errs.find((e) => e.status && e.status !== 404) || errs[0] || lastErr;
    }
  }

  for (const model of chain) {
    const left = deadline - Date.now();
    if (left < Math.min(3000, budgetMs / 3)) break;
    if (tried.length) onFallback(model);
    try {
      const result = await generateWith(model, body, Math.min(left, 40000), onText, null, onThought);
      return { ...result, model, tried };
    } catch (err) {
      tried.push(model + ':' + err.status);
      markDead(model, err);
      if (!lastErr || err.status !== 404) lastErr = err;
      // Once text reached the user, switching models would repeat it.
      if (err.streamed || !FALL_THROUGH.has(err.status)) break;
    }
  }
  // Report the most telling failure: quota/overload beats "not found".
  throw new GeminiError(lastErr ? lastErr.status : 0, lastErr ? lastErr.message : 'no model', tried);
}

async function generateWith(model, body, timeoutMs, onText, signal = null, onThought = null) {
  const base0 = thinkingFor(model);
  const thinking = base0 && onThought && base0.thinkingLevel ? { ...base0, includeThoughts: true } : base0;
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
      signal: signal ? AbortSignal.any([AbortSignal.timeout(timeoutMs), signal]) : AbortSignal.timeout(timeoutMs)
    });
  } catch (err) {
    throw new GeminiError(0, err.name === 'TimeoutError' ? 'timeout' : err.message);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const message = (data.error && data.error.message) || 'HTTP ' + res.status;
    if (res.status === 400 && thinking && /think/i.test(message)) {
      noThinkingConfig.add(model);
      return generateWith(model, body, timeoutMs, onText, signal, onThought);
    }
    throw new GeminiError(res.status, message);
  }

  // Server-sent events: each "data:" line is a partial GenerateContentResponse.
  // parts: חלקי קריאות הכלים כמו שהגיעו (עם thoughtSignature), כדי שאפשר יהיה
  // להחזיר למודל את התור שלו ואת תוצאות הכלים בסבב נוסף
  const out = { text: '', calls: [], parts: [], finishReason: null, blocked: null, usage: null };
  const decoder = new TextDecoder();
  let buffer = '';
  const handle = (line) => {
    if (!line.startsWith('data:')) return;
    let chunk;
    try { chunk = JSON.parse(line.slice(5)); } catch { return; }
    const cand = (chunk.candidates || [])[0];
    for (const p of (cand && cand.content && cand.content.parts) || []) {
      // Thought summaries (part.thought) never go into the answer; they go to
      // onThought only when asked for.
      if (p.text && p.thought) { if (onThought) { try { onThought(p.text); } catch (e) { /* ignore */ } } continue; }
      if (p.text && !p.thought) {
        out.text += p.text;
        onText(p.text);
      }
      if (p.functionCall) { out.calls.push({ name: p.functionCall.name, args: p.functionCall.args || {} }); out.parts.push(p); }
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

const resetModelList = () => { listCache = { at: 0, names: null }; dead.clear(); }; // tests

module.exports = { isEnabled, generate, checkModels, resetModelList, GeminiError };
