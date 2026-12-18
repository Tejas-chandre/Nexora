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
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection.db;
  const [res, offer, req, u1, u2] = await Promise.all([
    db.collection('reservations').find({ _id: { $in: ['6b23f315daf10d56b5ea8d19', '6b23fdf5ddbd4351c464cb5d', '6b23fe32ddbd4351c464cba5', '6b2409bff7089bf8e18a21a3', '6b2409c2f7089bf8e18a21ee'] } }).toArray(),
    db.collection('offers').find({ _id: '6b244150eee9a8653013f0f1' }).toArray(),
    db.collection('requests').find({ _id: '6b2409bef7089bf8e18a2180' }).toArray(),
    db.collection('users').findOne({ _id: '6b1e3dbd3f858defe67b7f15' }),
    db.collection('users').findOne({ _id: '6b1e3d4b3f858defe67b7f14' }),
  ]);
  console.log('RESERVATIONS:');
  for (const r of res) console.log(JSON.stringify({ _id: String(r._id), request_id: String(r.request_id), part_id: r.part_id ? String(r.part_id) : null, holder_org_id: String(r.holder_org_id), status: r.status, code: r.code, created: r.created_at }));
  console.log('OFFER:', JSON.stringify({ _id: String(offer[0]._id), request_id: String(offer[0].request_id), supplier_org_id: String(offer[0].supplier_org_id), status: offer[0].status, created: offer[0].created_at }, null, 1));
  console.log('REQUEST Self Offer Probe:', JSON.stringify({ _id: String(req[0]._id), name: req[0].name, org_id: String(req[0].org_id), status: req[0].status, created: req[0].created_at }));
  console.log('HOLDER USER:', u1 && `${u1._id} ${u1.email} "${u1.org_name}" role=${u1.role} created=${u1.created_at}`);
  console.log('OFFER SUPPLIER:', u2 && `${u2._id} ${u2.email} "${u2.org_name}" role=${u2.role} created=${u2.created_at}`);
  await mongoose.disconnect();
})().catch((e) => { console.error('ERR:', e.message); process.exitCode = 1; });
