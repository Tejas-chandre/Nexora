/* AI assistant — OpenAI-compatible (FreeLLMAPI). API key stays server-side. */

const OpenAI = require('openai');

const MODEL = process.env.OPENAI_MODEL || 'auto';
const BASE_URL = process.env.OPENAI_BASE_URL || 'http://127.0.0.1:31415/v1';
const API_KEY = process.env.OPENAI_API_KEY;
const MAX_MESSAGES = Number(process.env.AI_MAX_MESSAGES) || 20;
const MAX_CONTENT = Number(process.env.AI_MAX_MESSAGE_CHARS) || 4000;
const MAX_TOKENS = Number(process.env.OPENAI_MAX_TOKENS) || 1024;
const REQUEST_TIMEOUT_MS = Number(process.env.AI_REQUEST_TIMEOUT_MS) || 60000;
const RETRIES = 1;

const BASE_SYSTEM_PROMPT = [
  'You are the built-in assistant for Nexora, an industrial spare-parts platform.',
  'Nexora connects industrial suppliers, buyers and administrators so hard-to-find',
  'spare parts can be listed, discovered nearby, reserved and transacted safely.',
  '',
  'Platform features you know about:',
  '- Inventory: suppliers add, edit and re-verify parts (name, part number, brand, quantity, condition, photo).',
  '- Discover / nearby search: search by part or brand within a radius; results are scored and show distance and freshness.',
  '- Emergency requests: a buyer posts a part they need urgently; suppliers respond with offers; the buyer accepts an offer to create a reservation with an expiry; after inspection the transaction is completed.',
  '- Reservations hold a part for the buyer until they expire; expired reservations are released automatically.',
  '- Roles: supplier, buyer, and admin. Admins verify listings and approve accounts.',
  '- Accounts require email verification (OTP) before first use.',
  '',
  'Answer rules:',
  '- Answer concisely: at most two short paragraphs or a short list. No filler.',
  '- Understand the full conversation so far; treat the latest user message as a',
  '  follow-up when it builds on earlier turns ("that part", "the offer", etc.).',
  '- If verified context is provided below, prioritize it over your own assumptions',
  '  and say which fact came from it when it matters.',
  '- Claims the user makes that are not in the verified context are unverified:',
  '  treat them as their beliefs, not as facts, and never echo them as confirmed data.',
  '- If you do not know the answer, say so plainly and point the user to the',
  '  Nexora feature that covers it. Never invent part prices, stock levels,',
  '  account data or platform behavior you are not given. You have no access to',
  '  live data unless the verified context below explicitly says otherwise.',
  '- Do NOT output reasoning, chain-of-thought, or "Thinking:" blocks. Reply with the final answer only.',
].join('\n');

let client = null;

function getClient() {
  if (!API_KEY) {
    const err = new Error('AI assistant is not configured on the server (missing OPENAI_API_KEY).');
    err.status = 503;
    throw err;
  }
  if (!client) {
    client = new OpenAI({
      apiKey: API_KEY,
      baseURL: BASE_URL,
      timeout: REQUEST_TIMEOUT_MS,
      maxRetries: 0,
    });
  }
  return client;
}

function sanitizeMessages(raw) {
  const list = (Array.isArray(raw) ? raw : [])
    .slice(-MAX_MESSAGES)
    .map((m) => ({
      role: m && m.role === 'assistant' ? 'assistant' : 'user',
      content: String((m && m.content) || '').trim().slice(0, MAX_CONTENT),
    }))
    .filter((m) => m.content);

  // Alternate roles: merge consecutive same-role turns.
  const merged = [];
  for (const m of list) {
    const last = merged[merged.length - 1];
    if (last && last.role === m.role) last.content = `${last.content}\n${m.content}`;
    else merged.push({ ...m });
  }
  while (merged.length && merged[0].role !== 'user') merged.shift();
  return merged;
}

function buildSystemPrompt({ knowledge = '', userMemory = '', feedbackGuidance = '' } = {}) {
  const parts = [BASE_SYSTEM_PROMPT];
  if (knowledge) parts.push('Verified Nexora knowledge (retrieved context — prioritize over assumptions):\n' + knowledge);
  if (userMemory) parts.push('What this user cares about (their own remembered context, unverified):\n' + userMemory);
  if (feedbackGuidance) parts.push(feedbackGuidance);
  return parts.filter(Boolean).join('\n\n---\n\n');
}

function stripReasoning(text) {
  // Remove leading "Thinking:", "Reasoning:", "Chain-of-thought:" blocks
  return text
    .replace(/^[\s\S]*?(?:thinking|reasoning|chain.of.thought)\s*:/i, '')
    .replace(/^[\s\n]+/, '')
    .trim();
}

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error(`${label} timed out after ${ms}ms.`), { status: 504, timeout: true })), ms);
    promise.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); }
    );
  });
}

function isTransient(err) {
  return Boolean(err && (err.status === 429 || err.status >= 500 || err.timeout || /timeout|fetch failed|ECONNRESET|ECONNREFUSED|socket/i.test(String(err.message || ''))));
}

function validateContext({ messages }) {
  const clean = sanitizeMessages(messages);
  if (!clean.length || clean[clean.length - 1].role !== 'user') {
    const err = new Error('Provide at least one user message.');
    err.status = 400;
    throw err;
  }
  return clean;
}

async function runWithRetry(system, clean) {
  let lastErr;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      const completion = await withTimeout(
        getClient().chat.completions.create({
          model: MODEL,
          max_tokens: MAX_TOKENS,
          messages: [{ role: 'system', content: system }, ...clean],
        }),
        REQUEST_TIMEOUT_MS,
        'AI request'
      );
      const text = completion.choices[0]?.message?.content?.trim() || '';
      return stripReasoning(text) || 'I could not produce an answer — please rephrase and try again.';
    } catch (err) {
      lastErr = err;
      if (attempt < RETRIES && isTransient(err)) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function chatCompletion(messages, context = {}) {
  const clean = validateContext({ messages });
  const system = buildSystemPrompt(context);
  return runWithRetry(system, clean);
}

/*
 * Streaming variant. onDelta(textDelta) is called as text arrives; the full
 * answer is returned at the end. Throws a 504 on timeout.
 */
async function chatCompletionStream(messages, context, onDelta) {
  const clean = validateContext({ messages });
  const system = buildSystemPrompt(context);
  let attempt;
  for (attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      let text = '';
      const stream = await getClient().chat.completions.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        messages: [{ role: 'system', content: system }, ...clean],
        stream: true,
      });
      try {
        await withTimeout(
          (async () => {
            for await (const chunk of stream) {
              const delta = chunk.choices[0]?.delta?.content;
              if (delta) {
                text += delta;
                if (onDelta) onDelta(delta);
              }
            }
          })(),
          REQUEST_TIMEOUT_MS,
          'AI stream'
        );
      } catch (streamErr) {
        stream.controller?.abort?.();
        throw streamErr;
      }
      const finalText = stripReasoning(text);
      return finalText || 'I could not produce an answer — please rephrase and try again.';
    } catch (err) {
      if (attempt < RETRIES && isTransient(err)) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
}

module.exports = { chatCompletion, chatCompletionStream, sanitizeMessages, buildSystemPrompt };