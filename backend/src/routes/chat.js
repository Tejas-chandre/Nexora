/* Nexora AI assistant. Public (rate-limited) so it works on every route,
   including Login/Signup. The Anthropic key never leaves the server.
   Authenticated (Bearer) users get personal context: memory, RAG retrieval
   scoped to their feedback, and persistent conversation history. */

const express = require('express');
const jwt = require('jsonwebtoken');
const { chatCompletion, chatCompletionStream } = require('../services/ai');
const { requireUser } = require('./auth');
const { retrieveContext } = require('../services/knowledge');
const store = require('../services/assistantStore');
const User = require('../models/User');

const router = express.Router();

const HISTORY_LIMIT = 20;
const MESSAGE_LIMIT = 4000;

function optionalUser(req, res, next) {
  req.user = null;
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token || !process.env.JWT_SECRET) return next();
  jwt.verify(token, process.env.JWT_SECRET, (err, payload) => {
    if (err || !payload || !payload.sub) return next();
    User.findById(payload.sub)
      .then((u) => {
        req.user = u || null;
        next();
      })
      .catch(next);
  });
}

function parseMessages(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .slice(-HISTORY_LIMIT)
    .map((m) => ({
      role: m && m.role === 'assistant' ? 'assistant' : 'user',
      content: String((m && m.content) || '').trim().slice(0, MESSAGE_LIMIT),
    }))
    .filter((m) => m.content);
}

async function buildContext(userId, messages) {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const question = lastUser ? lastUser.content : '';
  const [knowledge, userMemory, feedbackGuidance] = await Promise.all([
    retrieveContext(question),
    userId ? store.userMemoryText(userId) : Promise.resolve(''),
    store.feedbackGuidance(userId),
  ]);
  return { knowledge, userMemory, feedbackGuidance };
}

function friendlyError(err) {
  if (err.status === 504) return 'The assistant took too long to respond. Please try again.';
  if (err.status === 503) return 'The assistant is not configured on the server yet.';
  if (err.status === 429) return 'The assistant is rate-limited right now. Wait a moment and try again.';
  return 'Something went wrong with the assistant. Please try again.';
}

/* Non-streaming answer (kept for compatibility). */
router.post('/', optionalUser, async (req, res) => {
  try {
    const messages = parseMessages(req.body?.messages);
    if (!messages.length) {
      return res.status(400).json({ success: false, error: 'Message is required.' });
    }

    const context = await buildContext(req.user ? req.user._id : null, messages);
    const reply = await chatCompletion(messages, context);

    store.saveConversation(req.user ? req.user._id : null, [...messages, { role: 'assistant', content: reply }]).catch(() => {});

    res.json({ success: true, reply });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ success: false, error: err.message });
    console.error('[chat]', err);
    return res.status(500).json({ success: false, error: 'AI assistant is temporarily unavailable.' });
  }
});

/* SSE streaming answer. Events: data: {"delta": "..."} ... data: {"done": true}
   or data: {"error": "..."} then stream ends. */
router.post('/stream', optionalUser, async (req, res) => {
  const messages = parseMessages(req.body?.messages);
  if (!messages.length) {
    return res.status(400).json({ success: false, error: 'Message is required.' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.write('retry: 3000\n\n');

  let closed = false;

res.on('close', () => {
  if (!res.writableEnded) {
    closed = true;
  }
});

  try {
    const context = await buildContext(req.user ? req.user._id : null, messages);
    const userId = req.user ? req.user._id : null;

    const reply = await chatCompletionStream(messages, context, (delta) => {
      if (closed) return;
      res.write(`data: ${JSON.stringify({ delta })}\n\n`);
    });

    store.saveConversation(userId, [...messages, { role: 'assistant', content: reply }]).catch(() => {});

    if (!closed) {
      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    }
  } catch (err) {
    if (err.status === 503) {
      if (!closed) {
        res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
        res.end();
      }
      return;
    }
    console.error('[chat/stream]', err);
    if (!closed) {
      res.write(`data: ${JSON.stringify({ error: friendlyError(err) })}\n\n`);
      res.end();
    }
  }
});

/* Helpful / not-helpful feedback. Improves future answers. */
router.post('/feedback', optionalUser, async (req, res) => {
  const { question, answer, helpful, note } = req.body || {};
  if (typeof helpful !== 'boolean') {
    return res.status(400).json({ success: false, error: 'helpful must be true or false.' });
  }
  const doc = await store.recordFeedback(req.user ? req.user._id : null, {
    question,
    answer,
    helpful,
    note,
  });
  res.json({ success: true, recorded: Boolean(doc) });
});

/* ---- User memory & data controls (authenticated only) ---- */

router.post('/memory', requireUser, async (req, res) => {
  const { content, kind } = req.body || {};
  const doc = await store.saveMemory(req.user._id, { content, kind });
  res.json({ success: true, remembered: Boolean(doc) });
});

router.get('/memory', requireUser, async (req, res) => {
  const items = await store.listMemory(req.user._id);
  res.json({ success: true, memory: items });
});

router.delete('/memory', requireUser, async (req, res) => {
  const clearedMemory = await store.clearMemoryForUser(req.user._id);
  const clearedHistory = await store.clearHistoryForUser(req.user._id);
  res.json({ success: true, cleared: { memory: clearedMemory, history: clearedHistory } });
});

module.exports = { router };
