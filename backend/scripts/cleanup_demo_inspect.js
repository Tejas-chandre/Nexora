/* Identify and (optionally) delete demo/test records in MongoDB.
 * Demo markers (reliable, project-specific):
 *  - user emails ending @nexora.test  (seed + probe/e2e test accounts only;
 *    real users register with their own email domains)
 *  - seed org names: Aakash Precision / Birla Tooling Works / City Auto Spares / Nagpur Industrial Admin
 * Everything owned by / linked to those users (parts, requests, offers, reservations,
 * transactions, ratings, notifications, search logs) is demo.
 * Knowledge articles are legit system content and are never touched.
 *
 * Usage:
 *   node scripts/cleanup_demo_inspect.js           # read-only: print IDs + collections
 *   node scripts/cleanup_demo_inspect.js --delete   # targeted deletion of identified records
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const dns = require('dns');
// This workstation's default resolver rejects SRV lookups; public resolvers work.
dns.setServers(['8.8.8.8', '1.1.1.1']);
const mongoose = require('mongoose');

const DEMO_EMAIL_RE = /@nexora\.test$/;
const DEMO_NAME_RE = /^(Aakash Precision|Birla Tooling Works|City Auto Spares|Nagpur Industrial Admin|Probe Org [AB]|Org [ABC] \((buyer|supplier|other)\))/;
const DELETE = process.argv.includes('--delete');

(async () => {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  const db = mongoose.connection.db;
  const coll = (n) => db.collection(n);

  // 1. Demo users
  const users = await coll('users').find({}).toArray();
  const demoUsers = users.filter(u => (u.email && DEMO_EMAIL_RE.test(u.email)) || (u.org_name && DEMO_NAME_RE.test(u.org_name)));
  const demoUserIds = demoUsers.map(u => u._id);
  const realUsers = users.filter(u => !demoUserIds.includes(u._id));
  console.log('=== USERS ===');
  console.log(`total: ${users.length} | demo: ${demoUsers.length} | real (preserve): ${realUsers.length}`);
  for (const u of demoUsers) console.log(`  DEMO  ${u._id}  ${u.email}  "${u.org_name}"  role=${u.role}`);
  for (const u of realUsers) console.log(`  REAL  ${u._id}  ${u.email}  "${u.org_name}"  role=${u.role}`);

  const in_ = { $in: demoUserIds };

  // 2. Demo requests (owned by demo orgs)
  const demoRequests = await coll('requests').find({ org_id: in_ }).toArray();
  const demoRequestIds = demoRequests.map(r => r._id);
  console.log(`\n=== REQUESTS (demo orgs): ${demoRequestIds.length}`);
  for (const r of demoRequests) console.log(`  ${r._id}  "${r.name}"  status=${r.status}  org=${r.org_id}`);

  // 3. Demo offers (by demo supplier OR on a demo request)
  const demoOffers = await coll('offers').find({
    $or: [{ supplier_org_id: in_ }, ...(demoRequestIds.length ? [{ request_id: { $in: demoRequestIds } }] : [])]
  }).toArray();
  console.log(`\n=== OFFERS: ${demoOffers.length}`);
  for (const o of demoOffers) console.log(`  ${o._id}  req=${o.request_id}  supp=${o.supplier_org_id}  status=${o.status}`);

  // 4. Demo reservations (held by demo org OR on demo request)
  const demoReservations = await coll('reservations').find({
    $or: [{ holder_org_id: in_ }, ...(demoRequestIds.length ? [{ request_id: { $in: demoRequestIds } }] : [])]
  }).toArray();
  console.log(`\n=== RESERVATIONS: ${demoReservations.length}`);
  for (const r of demoReservations) console.log(`  ${r._id}  req=${r.request_id}  code=${r.code}  status=${r.status}`);

  // 5. Demo transactions (between demo orgs)
  const demoTransactions = await coll('transactions').find({ $or: [{ buyer_org_id: in_ }, { supplier_org_id: in_ }] }).toArray();
  console.log(`\n=== TRANSACTIONS: ${demoTransactions.length}`);
  for (const t of demoTransactions) console.log(`  ${t._id}  buyer=${t.buyer_org_id}  supplier=${t.supplier_org_id}`);

  // 6. Demo parts owned by demo orgs
  const demoParts = await coll('parts').find({ owner_id: in_ }).toArray();
  console.log(`\n=== PARTS owned by demo orgs: ${demoParts.length}`);
  for (const p of demoParts) console.log(`  ${p._id}  "${p.name}" (${p.part_no})`);

  // 7. Notifications / ratings / search logs linked to demo orgs or demo requests
  const demoNotifFilter = { $or: [{ recipient_org_id: in_ }, { actor_org_id: in_ }, ...(demoRequestIds.length ? [{ request_id: { $in: demoRequestIds } }] : [])] };
  const demoNotifs = await coll('notifications').countDocuments(demoNotifFilter);
  const demoRatings = await coll('ratings').countDocuments({ $or: [{ rater_org_id: in_ }, ...(demoRequestIds.length ? [{ request_id: { $in: demoRequestIds } }] : [])] });
  const demoSearches = await coll('searchlogs').countDocuments({});
  console.log(`\nnotifications linked to demo: ${demoNotifs} | ratings: ${demoRatings} | search logs (all): ${demoSearches}`);
  console.log(`knowledge articles (legit, KEEP): ${await coll('knowledgearticles').countDocuments()}`);

  if (!DELETE) {
    console.log('\n[inspect only] Re-run with --delete to remove the identified records.');
    await mongoose.disconnect();
    process.exit(0);
  }

  // ===== TARGETED DELETION (referential order) =====
  console.log('\n=== DELETING ===');
  async function del(name, filter, label) {
    const r = await coll(name).deleteMany(filter);
    console.log(`  deleted ${label}: ${r.deletedCount}`);
  }
  await del('transactions', { _id: { $in: demoTransactions.map(t => t._id) } }, 'demo transactions');
  await del('ratings', { $or: [{ rater_org_id: in_ }, ...(demoRequestIds.length ? [{ request_id: { $in: demoRequestIds } }] : [])] }, 'demo ratings');
  await del('reservations', { _id: { $in: demoReservations.map(r => r._id) } }, 'demo reservations');
  await del('offers', { _id: { $in: demoOffers.map(o => o._id) } }, 'demo offers');
  await del('notifications', demoNotifFilter, 'demo notifications');
  await del('requests', { _id: { $in: demoRequestIds } }, 'demo requests');
  await del('parts', { _id: { $in: demoParts.map(p => p._id) } }, 'demo parts');
  await del('users', { _id: { $in: demoUserIds } }, 'demo users');
  const slKeys = Object.keys(await coll('searchlogs').findOne({}) || {});
  const slUserField = slKeys.find((k) => /user|org|actor/i.test(k));
  if (slUserField) {
    await del('searchlogs', { [slUserField]: in_ }, `demo search logs (by ${slUserField})`);
  } else {
    console.log('  search logs: no owner field found — left untouched (undistinguishable)');
  }

  // Verify: real users intact, no orphans left pointing at deleted records
  const remainingUsers = await coll('users').countDocuments();
  const orphanOffers = await coll('offers').countDocuments({ request_id: { $in: demoRequestIds } });
  const orphanRes = await coll('reservations').countDocuments({ request_id: { $in: demoRequestIds } });
  const orphanTx = await coll('transactions').countDocuments({ $or: [{ buyer_org_id: in_ }, { supplier_org_id: in_ }] });
  console.log(`\nverify: users remaining ${remainingUsers} (expected ${realUsers.length}) | orphans: offers ${orphanOffers}, reservations ${orphanRes}, transactions ${orphanTx} (all expected 0)`);
  await mongoose.disconnect();
  process.exit(0);
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
