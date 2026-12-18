const fs = require('fs');
const path = require('path');
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);
const mongoose = require('mongoose');
const envText = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
let uri = null;
for (const line of envText.split(/\r?\n/)) {
  const m = line.match(/^MONGODB_URI\s*=\s*(.+)$/);
  if (m) { uri = m[1].trim().replace(/^["']|["']$/g, ''); break; }
}
(async () => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  const db = mongoose.connection.db;
  const TEST_RE = /@sparex\.test$/;
  const users = await db.collection('users').find({}).project({ _id: 1, email: 1, org_name: 1, role: 1, phone: 1, email_verified: 1, suspended: 1, created_at: 1 }).toArray();
  const testUsers = users.filter((u) => u.email && TEST_RE.test(u.email));
  const ids = testUsers.map((u) => u._id);
  console.log(`test-domain users (${testUsers.length}):`);
  for (const u of testUsers) console.log(`  ${u._id}  ${u.email}  "${u.org_name}"  role=${u.role} verified=${u.email_verified} phone=${u.phone} created=${u.created_at}`);
  if (ids.length) {
    const in_ = { $in: ids };
    const reqs = await db.collection('requests').find({ org_id: in_ }).project({ _id: 1, name: 1, org_id: 1, status: 1 }).toArray();
    console.log(`requests by test users: ${reqs.length}`);
    for (const r of reqs) console.log(`  ${r._id} "${r.name}" org=${r.org_id} status=${r.status}`);
    const reqIds = reqs.map((r) => r._id);
    const offersBy = await db.collection('offers').find({ supplier_org_id: in_ }).project({ _id: 1, request_id: 1, status: 1 }).toArray();
    console.log(`offers by test suppliers: ${offersBy.length}`);
    for (const o of offersBy.slice(0, 30)) console.log(`  ${o._id} req=${o.request_id} status=${o.status}`);
    const offersOn = reqIds.length ? await db.collection('offers').find({ request_id: { $in: reqIds } }).countDocuments() : 0;
    console.log(`offers on test users' requests: ${offersOn}`);
    const txs = await db.collection('transactions').find({ $or: [{ buyer_org_id: in_ }, { supplier_org_id: in_ }] }).countDocuments();
    const resBy = await db.collection('reservations').find({ holder_org_id: in_ }).project({ _id: 1, status: 1, part_id: 1, code: 1 }).toArray();
    console.log(`transactions involving test users: ${txs} | reservations held by test users: ${resBy.length}`);
    for (const r of resBy) console.log(`  reservation ${r._id} part=${r.part_id} status=${r.status} code=${r.code}`);
    const notifs = await db.collection('notifications').countDocuments({ $or: [{ recipient_org_id: in_ }, { actor_org_id: in_ }] });
    const ratings = await db.collection('ratings').countDocuments({ rater_org_id: in_ });
    console.log(`notifications: ${notifs} | ratings: ${ratings}`);
  }
  await mongoose.disconnect();
})().catch((e) => { console.error('ERR:', e.message); process.exitCode = 1; });
