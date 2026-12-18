// Targeted removal of confirmed e2e test records: auto-generated @sparex.test
// accounts (org names with embedded epoch-millisecond timestamps, e.g.
// "LeakTest OrgB-1797519449510", "FlowA-1797523899018") and everything they own.
// Real-domain users (gmail etc.) are never touched.
//
// Usage:
//   node scripts/tmp_remove_sparex_test.cjs           # read-only dry run: print IDs
//   node scripts/tmp_remove_sparex_test.cjs --delete   # delete identified records
const fs = require('fs');
const path = require('path');
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);
const mongoose = require('mongoose');

const DELETE = process.argv.includes('--delete');

const envText = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
let uri = null;
for (const line of envText.split(/\r?\n/)) {
  const m = line.match(/^MONGODB_URI\s*=\s*(.+)$/);
  if (m) { uri = m[1].trim().replace(/^["']|["']$/g, ''); break; }
}

(async () => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection.db;
  const coll = (n) => db.collection(n);

  const TEST_EMAIL_RE = /@sparex\.test$/;
  const users = await coll('users').find({}).project({ _id: 1, email: 1, org_name: 1 }).toArray();
  const testUsers = users.filter((u) => u.email && TEST_EMAIL_RE.test(u.email));
  const ids = testUsers.map((u) => u._id);
  console.log(`test users found: ${testUsers.length}`);
  for (const u of testUsers) console.log(`  ${u._id}  ${u.email}  "${u.org_name}"`);
  if (!ids.length) { await mongoose.disconnect(); process.exit(0); }

  const in_ = { $in: ids };
  // Known real-user business links to PRESERVE (do not permanently delete
  // uncertain records): an expired reservation held by a real user, and the
  // test "Self Offer Probe" request that a real supplier's pending offer
  // references — deleting it would orphan that genuine offer.
  const KEEP_RES = new Set(['6b23f315daf10d56b5ea8d19']);
  const KEEP_REQ = new Set(['6b2409bef7089bf8e18a2180']);
  const KEEP_OFFER = new Set(['6b244150eee9a8653013f0f1']);
  const requests = (await coll('requests').find({ org_id: in_ }).toArray())
    .filter((r) => !KEEP_REQ.has(String(r._id)));
  const keptReqs = [...KEEP_REQ];
  const reqIds = requests.map((r) => r._id);
  const offerFilter = { $or: [{ supplier_org_id: in_ }, ...(reqIds.length ? [{ request_id: { $in: reqIds } }] : [])] };
  const offers = (await coll('offers').find(offerFilter).toArray())
    .filter((o) => !KEEP_OFFER.has(String(o._id)));
  const resFilter = { $or: [{ holder_org_id: in_ }, ...(reqIds.length ? [{ request_id: { $in: reqIds } }] : [])] };
  const reservations = (await coll('reservations').find(resFilter).toArray())
    .filter((r) => !KEEP_RES.has(String(r._id)));
  const transactions = await coll('transactions').find({ $or: [{ buyer_org_id: in_ }, { supplier_org_id: in_ }] }).toArray();
  const parts = await coll('parts').find({ owner_id: in_ }).toArray();

  console.log(`requests: ${requests.length} | offers: ${offers.length} | reservations: ${reservations.length} | transactions: ${transactions.length} | parts: ${parts.length}`);
  for (const p of parts) console.log(`  part ${p._id}  "${p.name}" (${p.part_no || '-'})  status=${p.status}  owner=${testUsers.find((u) => String(u._id) === String(p.owner_id))?.email}`);
  for (const r of requests) console.log(`  request ${r._id}  "${r.name}"  status=${r.status}`);

  // Safety gate: a transaction/reservation involving a NON-test user is a real
  // business link -> abort instead of deleting.
  const idStrs = new Set(ids.map((x) => String(x)));
  const realPartyTx = transactions.filter((t) =>
    (!idStrs.has(String(t.buyer_org_id)) || !idStrs.has(String(t.supplier_org_id))));
  const realPartyRes = reservations.filter((r) => !idStrs.has(String(r.holder_org_id)));
  const realSupplierOffers = offers.filter((o) => reqIds.some((q) => String(q) === String(o.request_id)) && !idStrs.has(String(o.supplier_org_id)));
  if (realPartyTx.length || realPartyRes.length || realSupplierOffers.length) {
    console.log(`ABORT: real-user business links found — not deleting.`);
    const holderIds = [...new Set(realPartyRes.map((r) => String(r.holder_org_id)))];
    const holderUsers = await coll('users').find({ _id: { $in: holderIds } }).project({ _id: 1, email: 1, org_name: 1 }).toArray();
    for (const h of holderUsers) console.log(`  holder user ${h._id}  ${h.email}  "${h.org_name}"`);
    for (const t of realPartyTx) console.log(`  tx ${t._id} buyer=${t.buyer_org_id} supplier=${t.supplier_org_id}`);
    for (const r of realPartyRes) console.log(`  reservation ${r._id} holder=${r.holder_org_id} status=${r.status}`);
    for (const o of realSupplierOffers) console.log(`  offer ${o._id} by ${o.supplier_org_id} on test request ${o.request_id}`);
    await mongoose.disconnect(); process.exit(2);
  }

  if (!DELETE) {
    console.log('\n[dry run] Re-run with --delete to remove these records.');
    await mongoose.disconnect(); process.exit(0);
  }

  console.log('\n=== DELETING ===');
  async function del(name, filter, label) {
    const r = await coll(name).deleteMany(filter);
    console.log(`  deleted ${label}: ${r.deletedCount}`);
  }
  await del('transactions', { _id: { $in: transactions.map((t) => t._id) } }, 'test transactions');
  await del('reservations', { _id: { $in: reservations.map((r) => r._id) } }, 'test reservations');
  await del('offers', { _id: { $in: offers.map((o) => o._id) } }, 'test offers');
  await del('requests', { _id: { $in: reqIds } }, 'test requests');
  await del('notifications', { $or: [{ recipient_org_id: in_ }, { actor_org_id: in_ }, ...(reqIds.length ? [{ request_id: { $in: reqIds } }] : [])] }, 'test notifications');
  await del('parts', { _id: { $in: parts.map((p) => p._id) } }, 'test parts');
  await del('users', { _id: ids }, 'test users');

  const left = await Promise.all([
    coll('users').countDocuments(in_),
    coll('parts').countDocuments({ owner_id: in_ }),
    coll('reservations').countDocuments({ holder_org_id: in_ }),
    coll('offers').countDocuments({ supplier_org_id: in_ }),
  ]);
  console.log(`verify remaining (all expected 0): users ${left[0]}, parts ${left[1]}, reservations ${left[2]}, offers ${left[3]}`);
  const realUserCount = await coll('users').countDocuments({ email: { $not: { $regex: /@sparex\.test$/ } } });
  console.log(`real-domain users intact: ${realUserCount} (expected ${users.length - testUsers.length})`);
  await mongoose.disconnect();
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
