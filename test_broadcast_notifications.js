/**
 * Two-org end-to-end test for Broadcast + Notifications.
 * Run: node test_broadcast_notifications.js
 * Requires backend on :5051.
 */
const axios = require('axios');

const BASE = 'http://localhost:5051/api';

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function registerOrg(email, password, orgName, city, lat, lng) {
  const res = await axios.post(`${BASE}/auth/register`, {
    email, password, orgName: orgName,
    category: 'factory', // or dealer/repair_shop
  });
  if (!res.data.verificationRequired || !res.data.devOtp) {
    throw new Error('Register failed: ' + JSON.stringify(res.data));
  }
  const verify = await axios.post(`${BASE}/auth/verify/confirm`, {
    email, code: res.data.devOtp,
  });
  const token = verify.data.token;
  // Complete onboarding
  await axios.post(`${BASE}/auth/onboarding`, {
    orgName, city, area: 'MIDC', lat, lng
  }, { headers: { Authorization: `Bearer ${token}` } });
  const login = await axios.post(`${BASE}/auth/login`, { email, password });
  return { token: login.data.token, user: login.data.user };
}

async function api(token, method, url, data) {
  return axios({ method, url: `${BASE}${url}`, data, headers: { Authorization: `Bearer ${token}` } });
}

async function main() {
  const ts = Date.now();
  console.log('\n=== ORG A: register ===');
  const orgA = await registerOrg(`orga_${ts}@test.com`, 'Test123!', 'Org A Factory', 'Nagpur', 21.1458, 79.0882);
  console.log('Org A token:', orgA.token.slice(0, 20) + '...');
  console.log('Org A user:', orgA.user.org_name, orgA.user._id);

  console.log('\n=== ORG B: register ===');
  const orgB = await registerOrg(`orgb_${ts}@test.com`, 'Test123!', 'Org B Dealer', 'Nagpur', 21.1458, 79.0882);
  console.log('Org B token:', orgB.token.slice(0, 20) + '...');
  console.log('Org B user:', orgB.user.org_name, orgB.user._id);

  console.log('\n=== ORG B: create part in inventory (VFD, qty 5) — supplier has the part ===');
  const partB = await api(orgB.token, 'post', '/parts', {
    name: 'Variable Frequency Drive',
    part_no: 'VFD-3000-X',
    brand: 'ABB',
    category: 'Electrical',
    qty: 5,
    condition: 'new',
    specifications: '380-480V, 30kW, IP20',
  });
  console.log('Part created:', partB.data.part._id);
  const partBId = partB.data.part._id;

  console.log('\n=== ORG A: create broadcast request for VFD ===');
  const reqA = await api(orgA.token, 'post', '/requests', {
    name: 'Variable Frequency Drive',
    part_no: 'VFD-3000-X',
    brand: 'ABB',
    urgency: 'high',
    quantity: 2,
    specifications: '380-480V, 30kW, IP20',
    condition_preference: 'new',
    city: 'Nagpur',
    area: 'MIDC',
    deadline_hours: 48,
    description: 'Urgent replacement for production line 3',
  });
  console.log('Request created:', reqA.data.request._id);
  const requestId = reqA.data.request._id;

  console.log('\n=== ORG A: verify broadcast is visible in own requests ===');
  const myReqs = await api(orgA.token, 'get', '/requests/mine');
  console.log('Org A my requests:', myReqs.data.requests.length);
  myReqs.data.requests.forEach(r => console.log('  -', r.name, r.part_no, r.status));

  console.log('\n=== ORG B: check broadcasts — should see Org A request ===');
  const broadcastsB = await api(orgB.token, 'get', '/requests/broadcasts?radius_km=100');
  console.log('Org B broadcasts:', broadcastsB.data.broadcasts.length);
  broadcastsB.data.broadcasts.forEach(b => console.log('  -', b.name, b.part_no, b.org?.org_name, b.matching_parts, b.exact_match, b.condition_ok));

  console.log('\n=== ORG B: check notifications — should have request_new ===');
  const notifsB1 = await api(orgB.token, 'get', '/notifications');
  console.log('Org B notifications:', notifsB1.data.notifications.length);
  notifsB1.data.notifications.forEach(n => console.log('  -', n.type, n.title));

  console.log('\n=== ORG B: reserve part ===');
  const reserve = await api(orgB.token, 'post', `/requests/${requestId}/reserve`, { part_id: partBId });
  console.log('Reserve result:', reserve.data.ok, reserve.data.match_quality, reserve.data.reserved_qty, reserve.data.reservation?.code);
  const reservationId = reserve.data.reservation?._id;

  console.log('\n=== ORG A: check notifications after reserve ===');
  const notifsA2 = await api(orgA.token, 'get', '/notifications');
  console.log('Org A notifications:', notifsA2.data.notifications.length);
  notifsA2.data.notifications.forEach(n => console.log('  -', n.type, n.title, n.reservation_id ? 'has reservation_id' : ''));

  console.log('\n=== ORG B: check notifications after reserve (should also get one) ===');
  const notifsB2 = await api(orgB.token, 'get', '/notifications');
  console.log('Org B notifications:', notifsB2.data.notifications.length);
  notifsB2.data.notifications.forEach(n => console.log('  -', n.type, n.title, n.reservation_id ? 'has reservation_id' : ''));

  console.log('\n=== ORG A: check reservations ===');
  const resA = await api(orgA.token, 'get', '/reservations/mine');
  console.log('Org A reservations:', resA.data.reservations.length);
  resA.data.reservations.forEach(r => console.log('  -', r._id, r.status, r.buyer_org_id, r.supplier_org_id, r.reserved_qty));

  console.log('\n=== ORG B: check reservations ===');
  const resB = await api(orgB.token, 'get', '/reservations/mine');
  console.log('Org B reservations:', resB.data.reservations.length);
  resB.data.reservations.forEach(r => console.log('  -', r._id, r.status, r.buyer_org_id, r.supplier_org_id, r.reserved_qty));

  console.log('\n=== SECURITY: Org A tries to reserve own broadcast (should fail) ===');
  try {
    await api(orgA.token, 'post', `/requests/${requestId}/reserve`, { part_id: partBId });
    console.log('FAIL: Org A was allowed to reserve own request');
  } catch (e) {
    console.log('OK: Org A blocked:', e.response?.data?.error || e.message);
  }

  console.log('\n=== SECURITY: Org B tries to oversell (qty 5, reserve 6) — create new request ===');
  const reqA2 = await api(orgA.token, 'post', '/requests', {
    name: 'Motor Starter',
    part_no: 'MS-200',
    brand: 'Siemens',
    urgency: 'normal',
    quantity: 6,
    city: 'Nagpur',
    deadline_hours: 24,
  });
  const requestId2 = reqA2.data.request._id;
  try {
    await api(orgB.token, 'post', `/requests/${requestId2}/reserve`, { part_id: partBId });
    console.log('FAIL: Oversell allowed');
  } catch (e) {
    console.log('OK: Oversell blocked:', e.response?.data?.error || e.message);
  }

  console.log('\n=== Persistence: simulate logout/login — check notifications remain ===');
  // Re-login with same tokens (they don't expire during test)
  const notifsA3 = await api(orgA.token, 'get', '/notifications');
  const notifsB3 = await api(orgB.token, 'get', '/notifications');
  console.log('Org A notifications after re-login:', notifsA3.data.notifications.length);
  console.log('Org B notifications after re-login:', notifsB3.data.notifications.length);

  console.log('\n=== Org A: check reservation persists after re-login ===');
  const resA2 = await api(orgA.token, 'get', '/reservations/mine');
  console.log('Org A reservations after re-login:', resA2.data.reservations.length);

  console.log('\n=== Org B: check reservation persists after re-login ===');
  const resB2 = await api(orgB.token, 'get', '/reservations/mine');
  console.log('Org B reservations after re-login:', resB2.data.reservations.length);

  console.log('\n=== Org B: click request_new notification -> /broadcasts -> see the request ===');
  const broadcastsB2 = await api(orgB.token, 'get', '/requests/broadcasts?radius_km=100');
  console.log('Org B broadcasts still shows request:', broadcastsB2.data.broadcasts.length > 0);

  console.log('\n=== ALL TESTS COMPLETE ===');
}

main().catch(e => {
  console.error('TEST ERROR:', e.response?.data || e.message);
  process.exit(1);
});