/* Persistence for assistant conversations, user memory and feedback.
   Every operation degrades gracefully when MongoDB is down. */

const { isMongoConnected } = require('../db/mongoose');
const ChatConversation = require('../models/ChatConversation');
const AssistantMemory = require('../models/AssistantMemory');
const AssistantFeedback = require('../models/AssistantFeedback');

const dbUp = () => isMongoConnected();

function sanitizeHistory(raw) {
  const list = (Array.isArray(raw) ? raw : [])
    .map((m) => ({
      role: m && m.role === 'assistant' ? 'assistant' : 'user',
      content: String((m && m.content) || '').trim().slice(0, 4000),
    }))
    .filter((m) => m.content)
    .slice(-40);
  return list;
}

function publicMemoryDoc(doc) {
  if (!doc) return null;
  return {
    id: doc.id,
    kind: doc.kind,
    content: doc.content,
    times_used: doc.times_used,
    created_at: doc.created_at,
  };
}

async function saveConversation(userId, messages) {
  if (!dbUp()) return null;
  const clean = sanitizeHistory(messages);
  if (!clean.length) return null;
  try {
    const doc = await ChatConversation.create({ user_id: userId || null, messages: clean });
    return doc;
  } catch {
    return null;
  }
}

/* Recent helpful conversation snippets for a user (RAG source). */
async function recentHelpfulConversations(userId, limit = 3) {
  if (!dbUp()) return [];
  try {
    const filter = {};
    filter.user_id = userId || { $ne: null };
    return (
      await ChatConversation.find(filter)
        .sort({ created_at: -1 })
        .limit(limit * 4)
        .select({ created_at: 1 })
    ).map((c) => c);
  } catch {
    return [];
  }
}

async function saveMemory(userId, { content, kind }) {
  if (!userId || !dbUp()) return null;
  const text = String(content || '').trim().slice(0, 200);
  const type = AssistantMemory.KINDS.includes(kind) ? kind : 'topic';
  if (!text) return null;
  try {
    const existing = await AssistantMemory.findOne({ user_id: userId, content: text });
    if (existing) {
      existing.times_used += 1;
      await existing.save();
      return existing;
    }
    return await AssistantMemory.create({ user_id: userId, content: text, kind: type });
  } catch {
    return null;
  }
}

async function listMemory(userId) {
  if (!userId || !dbUp()) return [];
  try {
    const docs = await AssistantMemory.find({ user_id: userId }).sort({ times_used: -1 }).limit(25);
    return docs.map(publicMemoryDoc);
  } catch {
    return [];
  }
}

async function userMemoryText(userId) {
  const items = await listMemory(userId);
  if (!items.length) return '';
  return items.map((m) => `- ${m.content}`).join('\n');
}

async function clearMemoryForUser(userId) {
  if (!userId || !dbUp()) return 0;
  try {
    const res = await AssistantMemory.deleteMany({ user_id: userId });
    return res.deletedCount || 0;
  } catch {
    return 0;
  }
}

async function clearHistoryForUser(userId) {
  if (!userId || !dbUp()) return 0;
  try {
    const res = await ChatConversation.deleteMany({ user_id: userId });
    return res.deletedCount || 0;
  } catch {
    return 0;
  }
}

async function recordFeedback(userId, { question, answer, helpful, note }) {
  if (!dbUp()) return null;
  try {
    return await AssistantFeedback.create({
      user_id: userId || null,
      question: String(question || '').trim().slice(0, 500) || '(no question)',
      answer: String(answer || '').trim().slice(0, 2000),
      helpful: Boolean(helpful),
      note: String(note || '').trim().slice(0, 300),
    });
  } catch {
    return null;
  }
}

/* Guidance derived from recent feedback: which topics the user found lacking. */
async function feedbackGuidance(userId) {
  if (!dbUp()) return '';
  try {
    const bad = await AssistantFeedback.find({ helpful: false }).sort({ created_at: -1 }).limit(6);
    if (!bad.length) return '';
    const topics = bad
      .map((f) => [f.question, f.note].filter(Boolean).join(' — ').slice(0, 200))
      .join('\n');
    return (
      'The user previously marked these answers as not helpful — be more specific, shorter and more careful with assumptions on these topics:\n' +
      topics
    );
  } catch {
    return '';
  }
}

module.exports = {
  saveConversation,
  recentHelpfulConversations,
  saveMemory,
  listMemory,
  userMemoryText,
  clearMemoryForUser,
  clearHistoryForUser,
  recordFeedback,
  feedbackGuidance,
};
