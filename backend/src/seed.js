require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { connectMongo } = require('./db/mongoose');
const { seedKnowledge } = require('./services/knowledge');

/*
 * Knowledge base only. Demo marketplace records (users, parts, requests,
 * offers, reservations, transactions) are NOT inserted — the app must run on
 * genuine data created through the real registration flow.
 */
async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('[seed] MONGODB_URI is not set. Add it to backend/.env first.');
    process.exit(1);
  }
  await connectMongo(uri);

  const knowledgeCount = await seedKnowledge();
  if (knowledgeCount) console.log(`[seed] Knowledge: ${knowledgeCount} verified SpareX articles.`);
  console.log('[seed] Knowledge base ensured. No demo marketplace records are inserted by design.');
  process.exit(0);
}

main().catch((err) => {
  console.error('[seed] Failed:', err.message);
  process.exit(1);
});
