/* Lightweight keyword RAG over verified SpareX knowledge articles.
   No vector DB — Mongo keyword scoring, degrades gracefully when down. */

const { isMongoConnected } = require('../db/mongoose');
const KnowledgeArticle = require('../models/KnowledgeArticle');

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'but', 'by', 'did', 'do', 'does',
  'for', 'from', 'has', 'have', 'how', 'i', 'if', 'in', 'is', 'it', 'its',
  'my', 'near', 'nearby', 'not', 'of', 'on', 'or', 'please', 'say', 'so',
  's', 'the', 'then', 'that', 'this', 'to', 'what', 'when', 'where', 'which',
  'who', 'why', 'will', 'with', 'you', 'your', 're', 'll', 've', 'm',
]);

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t.length > 2 && !STOP_WORDS.has(t));
}

function scoreArticle(article, terms) {
  if (!terms.length) return 0;
  const haystack = `${article.title} ${article.body} ${(article.tags || []).join(' ')}`.toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (haystack.includes(term)) {
      const inTitle = article.title.toLowerCase().includes(term);
      const inTags = (article.tags || []).some((t) => t.toLowerCase().includes(term));
      score += (inTitle ? 3 : 0) + (inTags ? 2 : 0) + 1;
    }
  }
  return score;
}

/*
 * Returns a formatted context block for prompt injection.
 * limit: max articles to include.
 */
async function retrieveContext(query, { limit = 3, userQuery = null } = {}) {
  if (!isMongoConnected()) return '';
  const q = String(userQuery || query || '').trim();
  if (!q) return '';
  const terms = tokenize(q);

  let articles;
  try {
    articles = await KnowledgeArticle.find().limit(50);
  } catch {
    return '';
  }
  if (!articles.length) return '';

  const scored = articles
    .map((a) => ({ a, score: scoreArticle(a, terms) }))
    .filter((s) => s.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit);

  if (!scored.length) return '';
  return scored
    .map(({ a }) => `[${a.title}] ${a.body}`.slice(0, 1200))
    .join('\n\n');
}

/*
 * Seed verified knowledge articles. Idempotent — skips when the collection
 * already has documents. Facts only: no invented prices or stock data.
 */
const SEED_ARTICLES = [
  {
    title: 'How the inventory works',
    tags: ['inventory', 'listing', 'supplier', 'part'],
    body: 'Suppliers add parts to their inventory with a name, optional part number, brand, quantity (or "unknown" with a call-to-confirm flag), condition (new, used good, used fair, reconditioned) and an optional photo. Suppliers can edit their listings and re-verify them so they stay current. Each listing records when it was last verified.',
  },
  {
    title: 'How the nearby parts search works',
    tags: ['discover', 'nearby', 'search', 'radius'],
    body: 'Buyers search by part name or brand within a radius. Results are scored and show distance from the buyer and how fresh each listing is. Search is meant to surface nearby, verifiable supply fast — useful when a machine is down and a part is needed locally.',
  },
  {
    title: 'How emergency requests work',
    tags: ['emergency', 'request', 'offer', 'urgency'],
    body: 'A buyer posts an emergency request for a part with an urgency level (critical, high, normal). Suppliers respond with offers. When the buyer accepts an offer, a reservation with an expiry is created. The buyer picks up and inspects the part; after that the transaction is completed. A request that nobody can fill stays pending until it is closed.',
  },
  {
    title: 'How reservations work',
    tags: ['reservation', 'hold', 'expiry'],
    body: 'Accepting an offer creates a reservation that holds the part for the buyer until it expires. Reserved parts show as reserved, not available, to other buyers. Expired reservations are released automatically so the part becomes available again without manual cleanup.',
  },
  {
    title: 'Roles and account approval',
    tags: ['role', 'admin', 'approval', 'supplier', 'buyer'],
    body: 'Nexora has three roles: supplier, buyer and admin. Suppliers list parts, buyers search and request parts, and admins verify listings and approve accounts. New accounts require email verification (OTP) before first use.',
  },
  {
    title: 'What happens after I reserve a part',
    tags: ['reservation', 'pickup', 'inspection', 'transaction'],
    body: 'After a reservation is created: the buyer picks up the part, inspects it, and then the transaction is completed. If the reservation expires before pickup, the hold is released and the part returns to available status.',
  },
];

async function seedKnowledge() {
  if (!isMongoConnected()) return 0;
  try {
    const count = await KnowledgeArticle.estimatedDocumentCount();
    if (count > 0) return 0;
    const docs = await KnowledgeArticle.insertMany(SEED_ARTICLES);
    return docs.length;
  } catch {
    return 0;
  }
}

module.exports = { retrieveContext, seedKnowledge, tokenize };
