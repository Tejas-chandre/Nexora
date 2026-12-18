// Read-only ownership audit (Task D): find Requests/Offers with missing or inconsistent owners.
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const envText = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
let uri = null;
for (const line of envText.split(/\r?\n/)) {
  const m = line.match(/^MONGODB_URI\s*=\s*(.+)$/);
  if (m) {
    uri = m[1].trim().replace(/^["']|["']$/g, '');
    break;
  }
}
if (!uri) { console.error('MONGODB_URI not set in backend/.env'); process.exit(1); }

(async () => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  const db = mongoose.connection.db;

  const [requests, offers, users] = await Promise.all([
    db.collection('requests').find({}).project({ _id: 1, org_id: 1, status: 1, name: 1, created_at: 1 }).toArray(),
    db.collection('offers').find({}).project({ _id: 1, request_id: 1, supplier_org_id: 1, status: 1 }).toArray(),
    db.collection('users').find({}).project({ _id: 1, email: 1, org_name: 1, role: 1 }).toArray(),
  ]);

  const userById = new Map(users.map((u) => [String(u._id), u]));
  const reqById = new Map(requests.map((r) => [String(r._id), r]));

  console.log(`users=${users.length} requests=${requests.length} offers=${offers.length}`);

  const orphanReqOwner = requests.filter((r) => !userById.has(String(r.org_id)));
  console.log(`requests with org_id pointing to missing user: ${orphanReqOwner.length}`);
  for (const r of orphanReqOwner.slice(0, 10)) console.log('  req', r._id, 'org_id=', r.org_id, 'status=', r.status, 'name=', r.name);

  const reqNoOwner = requests.filter((r) => r.org_id == null || r.org_id === '');
  console.log(`requests with missing org_id: ${reqNoOwner.length}`);

  const orphanOfferReq = offers.filter((o) => !reqById.has(String(o.request_id)));
  console.log(`offers with request_id pointing to missing request: ${orphanOfferReq.length}`);

  const orphanOfferSupplier = offers.filter((o) => !userById.has(String(o.supplier_org_id)));
  console.log(`offers with supplier_org_id pointing to missing user: ${orphanOfferSupplier.length}`);

  const selfOffers = offers.filter((o) => o.supplier_org_id && reqById.has(String(o.request_id)) && String(reqById.get(String(o.request_id)).org_id) === String(o.supplier_org_id));
  console.log(`offers where supplier == request owner (self-offer records): ${selfOffers.length}`);
  for (const o of selfOffers.slice(0, 5)) console.log('  offer', o._id, 'req=', o.request_id, 'supplier=', o.supplier_org_id, 'status=', o.status);

  const adminReqs = requests.filter((r) => userById.get(String(r.org_id))?.role === 'admin');
  console.log(`requests owned by admin-role users: ${adminReqs.length}`);
  for (const r of adminReqs.slice(0, 10)) console.log('  req', r._id, 'org=', userById.get(String(r.org_id))?.email, 'status=', r.status);

  const byOrg = {};
  for (const r of requests) byOrg[String(r.org_id)] = (byOrg[String(r.org_id)] || 0) + 1;
  const dist = Object.entries(byOrg).sort((a, b) => b[1] - a[1]).slice(0, 8);
  console.log('top request owners:');
  for (const [oid, n] of dist) console.log(`  ${oid} (${userById.get(oid)?.email || userById.get(oid)?.org_name || '<missing user>'}): ${n}`);

  await mongoose.disconnect();
  console.log('audit done');
})().catch((e) => { console.error('AUDIT ERROR:', e.message); process.exitCode = 1; });
