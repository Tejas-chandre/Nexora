require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const bcrypt = require('bcryptjs');
const { connectMongo } = require('./db/mongoose');
const User = require('./models/User');
const Part = require('./models/Part');
const Request = require('./models/Request');
const Reservation = require('./models/Reservation');
const Rating = require('./models/Rating');
const SearchLog = require('./models/SearchLog');
const { seedKnowledge } = require('./services/knowledge');

function daysAgo(d) {
  return new Date(Date.now() - d * 86400000);
}
function minsAgo(m) {
  return new Date(Date.now() - m * 60000);
}

const orgs = [
  { email: 'aakash@nexora.test', password: 'Nexora#1234', org_name: 'Aakash Precision', org_type: 'factory', city: 'Nagpur', area: 'MIDC Phase 1', lat: 21.129, lng: 79.079, contact_name: 'R. Kadam', contact_phone: '9000000001', address: 'Plot 45, MIDC Phase 1, Nagpur', approvalStatus: 'approved' },
  { email: 'birla@nexora.test', password: 'Nexora#1234', org_name: 'Birla Tooling Works', org_type: 'factory', city: 'Nagpur', area: 'MIDC Phase 2', lat: 21.145, lng: 79.112, contact_name: 'S. Birla', contact_phone: '9000000002', address: 'Plot 12, MIDC Phase 2, Nagpur', approvalStatus: 'approved' },
  { email: 'cityauto@nexora.test', password: 'Nexora#1234', org_name: 'City Auto Spares', org_type: 'dealer', city: 'Nagpur', area: 'MIHAN Gate 2', lat: 21.295, lng: 79.26, contact_name: 'V. Patil', contact_phone: '9000000003', address: 'Shop 7, MIHAN Gate 2, Nagpur', approvalStatus: 'approved' },
  { email: 'admin@nexora.test', password: 'Admin#1234', org_name: 'Nagpur Industrial Admin', org_type: 'admin', city: 'Nagpur', area: 'MIDC HQ', lat: 21.13, lng: 79.09, contact_name: 'Admin', contact_phone: '9000000004', address: 'MIDC Office, Nagpur', role: 'admin', approvalStatus: 'approved' },
];

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('[seed] MONGODB_URI is not set. Add it to backend/.env first.');
    process.exit(1);
  }
  await connectMongo(uri);

  const knowledgeCount = await seedKnowledge();
  if (knowledgeCount) console.log(`[seed] Knowledge: ${knowledgeCount} verified SpareX articles.`);

  const existing = await User.estimatedDocumentCount();
  if (existing > 0) {
    console.log(`[seed] Users collection already has ${existing} documents — skipping. Drop them in Atlas to reseed.`);
    process.exit(0);
  }

  const users = [];
  for (const o of orgs) {
    const u = await User.create({
      email: o.email,
      password_hash: await bcrypt.hash(o.password, 10),
      role: o.role || 'user',
      org_type: o.org_type,
      org_name: o.org_name,
      contact_name: o.contact_name,
      contact_phone: o.contact_phone,
      city: o.city,
      area: o.area,
      address: o.address,
      lat: o.lat,
      lng: o.lng,
      email_verified: true,
      onboarded: true,
      approvalStatus: o.approvalStatus,
      approved_at: daysAgo(29),
      created_at: daysAgo(30),
    });
    users.push(u);
  }
  const [u1, u2, u3] = users;

  async function part(owner, name, partNo, brand, qty, condition, verifiedDaysAgo, status = 'available') {
    return Part.create({
      owner_id: owner._id,
      name,
      part_no: partNo,
      brand,
      qty,
      qty_unknown: qty === null,
      call_to_confirm: qty === null,
      condition,
      photo: null,
      lat: owner.lat,
      lng: owner.lng,
      last_verified_at: daysAgo(verifiedDaysAgo),
      status,
      created_at: daysAgo(Math.max(verifiedDaysAgo, 10)),
    });
  }

  const pVfd = await part(u3, 'VFD 5.5KW', 'ATV340-5.5', 'Schneider', 2, 'reconditioned', 15);
  await part(u1, 'Ball bearing 6305-2RS', '6305-2RS', 'SKF', 12, 'new', 5);
  await part(u1, 'Hydraulic seal kit 40mm', 'HS-40K', 'Bosch', 4, 'used_good', 12);
  await part(u1, 'V-belt A42', 'A42', 'Bando', 20, 'new', 45);
  await part(u2, 'Gear motor 0.75KW', 'GM-075', 'SEW', 2, 'reconditioned', 8);
  await part(u2, 'Linear guide rail HGH20', 'HGH20', 'Hiwin', 6, 'new', 20);
  await part(u2, 'PLC module S7-300', '6ES7-318', 'Siemens', 1, 'used_good', 60);
  await part(u3, 'Contactor 3-pole 25A', 'LC1-D25', 'Schneider', 8, 'new', 3);
  await part(u3, 'Motor 3KW 415V', '3KW-415', 'Crompton', 5, 'new', 25);
  await part(u3, 'Proximity sensor M12', 'PS-M12', 'Omron', 14, 'new', 2);
  await part(u1, 'Spindle nose cone BT40', 'BT40', 'Harter', 1, 'used_fair', 80);
  await part(u2, 'Air filter element AF-200', 'AF-200', 'Donaldson', 30, 'new', 10);
  await part(u3, 'Fuse 32A cartridge', '32A-CAR', 'L&T', null, 'new', 40);
  await part(u1, 'Coupling jaw kit 40', 'CWJ-40', 'Rexnord', 2, 'new', 35);
  await part(u2, 'Servo motor 400W', 'SGM7J-04A', 'Yaskawa', 1, 'used_good', 50);
  pVfd.qty = 2;
  pVfd.status = 'unavailable';
  await pVfd.save();

  await Request.create({ org_id: u2._id, name: 'Bearing 6305-2RS for conveyor motor', part_no: '6305-2RS', brand: 'SKF', urgency: 'critical', description: 'Conveyor line 3 stopped, bearing noise + vibration. Need 1 immediately.', deadline_hours: 2, status: 'pending', created_at: minsAgo(45), found_at: null });
  await Request.create({ org_id: u3._id, name: 'Hydraulic seal kit 40mm', part_no: 'HS-40K', brand: 'Bosch', urgency: 'high', description: 'Press #2 leaking, need seal kit before weekend.', deadline_hours: 12, status: 'pending', created_at: minsAgo(90), found_at: null });
  await Request.create({ org_id: u1._id, name: 'Gear motor 0.75KW (spare)', part_no: 'GM-075', brand: 'SEW', urgency: 'normal', description: 'Scheduled PM next week, want a spare on shelf.', deadline_hours: 48, status: 'pending', created_at: minsAgo(1440), found_at: null });

  const r4 = await Request.create({
    org_id: u1._id,
    name: 'VFD 5.5KW for press line',
    part_no: 'ATV340-5.5',
    brand: 'Schneider',
    urgency: 'critical',
    description: 'Press line tripping, need VFD today.',
    deadline_hours: 4,
    status: 'picked_up',
    created_at: minsAgo(300),
    found_at: minsAgo(255),
    reserved_part_id: pVfd._id,
    reserved_at: minsAgo(255),
    picked_up_at: minsAgo(200),
    closed_at: minsAgo(190),
  });
  await Reservation.create({
    request_id: r4._id,
    part_id: pVfd._id,
    holder_org_id: u3._id,
    code: 'DEMO77',
    status: 'picked_up',
    created_at: minsAgo(255),
    expires_at: minsAgo(135),
  });
  await Rating.create({
    request_id: r4._id,
    rater_org_id: u1._id,
    stars: 5,
    comment: 'Picked up in 55 min, smooth handover. Great dealer.',
    created_at: minsAgo(185),
  });

  await SearchLog.create({ q: '6305', brand: '', at: minsAgo(50) });
  await SearchLog.create({ q: '6305-2RS', brand: 'SKF', at: minsAgo(44) });
  await SearchLog.create({ q: 'hydraulic seal', brand: 'Bosch', at: minsAgo(80) });
  await SearchLog.create({ q: '6305', brand: 'SKF', at: minsAgo(20) });
  await SearchLog.create({ q: 'contact', brand: '', at: minsAgo(15) });

  console.log(
    `[seed] Done: ${users.length} orgs (3 approved + 1 admin), 15 parts, 4 requests, 1 reservation, 1 rating, 5 searches.`
  );
  console.log('[seed] Admin login: admin@nexora.test / Admin#1234');
  console.log('[seed] Org logins (all approved): aakash@nexora.test, birla@nexora.test, cityauto@nexora.test — password Nexora#1234');
  process.exit(0);
}

main().catch((err) => {
  console.error('[seed] Failed:', err.message);
  process.exit(1);
});
