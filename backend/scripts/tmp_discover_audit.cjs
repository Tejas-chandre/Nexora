// Read-only Discover audit: find orphaned / demo-owned / test-named parts.
const fs = require('fs');
const path = require('path');
const dns = require('dns');
// This workstation's default resolver rejects SRV lookups; public resolvers work.
dns.setServers(['8.8.8.8', '1.1.1.1']);
const mongoose = require('mongoose');

const envText = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
let uri = null;
for (const line of envText.split(/\r?\n/)) {
  const m = line.match(/^MONGODB_URI\s*=\s*(.+)$/);
  if (m) { uri = m[1].trim().replace(/^["']|["']$/g, ''); break; }
}
if (!uri) { console.error('MONGODB_URI not set in backend/.env'); process.exit(1); }

const DEMO_EMAIL_RE = /@nexora\.test$/;
const TEST_NAME_RE = /leaktest|leak.?test|flowa|flowb|self probe|selfprobe/i;

(async () => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  const db = mongoose.connection.db;

  const [parts, users] = await Promise.all([
    db.collection('parts').find({}).project({ _id: 1, name: 1, part_no: 1, owner_id: 1, status: 1, created_at: 1, qty: 1 }).toArray(),
    db.collection('users').find({}).project({ _id: 1, email: 1, org_name: 1, role: 1, suspended: 1 }).toArray(),
  ]);

  const userById = new Map(users.map((u) => [String(u._id), u]));
  const demoUserIds = new Set(users.filter((u) => u.email && DEMO_EMAIL_RE.test(u.email)).map((u) => String(u._id)));

  console.log(`users=${users.length} (demo @nexora.test: ${demoUserIds.size}) parts=${parts.length}`);

  const orphans = parts.filter((p) => !userById.has(String(p.owner_id)));
  console.log(`\n=== ORPHANED parts (owner_id missing from users): ${orphans.length}`);
  for (const p of orphans) {
    console.log(`  ${p._id}  "${p.name}" (${p.part_no || 'no part_no'})  status=${p.status}  owner_id=${p.owner_id}  created=${p.created_at}`);
  }

  const demoOwned = parts.filter((p) => demoUserIds.has(String(p.owner_id)));
  console.log(`\n=== DEMO-owned parts: ${demoOwned.length}`);
  for (const p of demoOwned) {
    const u = userById.get(String(p.owner_id));
    console.log(`  ${p._id}  "${p.name}" (${p.part_no || '-'})  status=${p.status}  owner=${u.email} ("${u.org_name}")`);
  }

  const testNamed = parts.filter((p) => TEST_NAME_RE.test(p.name || '') || TEST_NAME_RE.test(p.part_no || ''));
  console.log(`\n=== TEST-NAMED parts: ${testNamed.length}`);
  for (const p of testNamed) {
    const u = userById.get(String(p.owner_id));
    console.log(`  ${p._id}  "${p.name}" (${p.part_no || '-'})  status=${p.status}  owner=${u ? u.email + ' ("' + u.org_name + '")' : '<MISSING>'}`);
  }

  const suspendedOwned = parts.filter((p) => userById.get(String(p.owner_id)) && userById.get(String(p.owner_id)).suspended === true);
  console.log(`\n=== parts owned by SUSPENDED users: ${suspendedOwned.length}`);
  for (const p of suspendedOwned) console.log(`  ${p._id}  "${p.name}"  status=${p.status}`);

  // Cross-check business links for every candidate that would be excluded/deleted
  const candidates = new Set();
  [...orphans, ...demoOwned, ...testNamed, ...suspendedOwned].forEach((p) => candidates.add(String(p._id)));
  console.log(`\n=== BUSINESS-LINK check for ${candidates.size} candidate part(s)`);
  if (candidates.size) {
    const resOnCandidates = await db.collection('reservations').find({ part_id: { $in: [...candidates] } }).project({ _id: 1, part_id: 1, holder_org_id: 1, status: 1, created_at: 1 }).toArray();
    const ofBySupplierParts = await db.collection('offers').countDocuments({});
    const reqs = await db.collection('requests').countDocuments({});
    const allPartsLinkedRes = await db.collection('reservations').countDocuments({});
    console.log(`reservations referencing candidate parts: ${resOnCandidates.length}`);
    for (const r of resOnCandidates.slice(0, 20)) console.log(`  reservation ${r._id} part=${r.part_id} holder=${r.holder_org_id} status=${r.status}`);
    console.log(`(context: total reservations=${allPartsLinkedRes}, total offers=${ofBySupplierParts}, total requests=${reqs})`);
  }

  // Full inventory: ownership distribution so legit parts are identifiable
  const byOwner = {};
  for (const p of parts) {
    const k = String(p.owner_id);
    const u = userById.get(k);
    const label = u ? `${u.email} ("${u.org_name}")${u.suspended ? ' [SUSPENDED]' : ''}${demoUserIds.has(k) ? ' [DEMO]' : ''}` : '<MISSING USER>';
    (byOwner[label] = byOwner[label] || []).push(p);
  }
  console.log(`\n=== PARTS BY OWNER (${parts.length} total)`);
  for (const [label, list] of Object.entries(byOwner)) {
    console.log(`${label}: ${list.length}`);
    for (const p of list) console.log(`    ${p._id}  "${p.name}" (${p.part_no || '-'})  status=${p.status}  qty=${p.qty}  created=${p.created_at}`);
  }

  await mongoose.disconnect();
  console.log('\naudit done (read-only, no changes made)');
})().catch((e) => { console.error('AUDIT ERROR:', e.message); process.exitCode = 1; });
