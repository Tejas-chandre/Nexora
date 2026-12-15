/**
 * P10: Multi-Org End-to-End 29-Step Scenario
 * Tests complete NEXORA/SpareX workflow across 4 organizations
 * with persistence across logout/login cycles
 */

const axios = require('axios');

const BASE_URL = 'http://localhost:5051/api';
const RUN_SUFFIX = Date.now().toString().slice(-6);

const ORGS = {
  BUYER1: { email: 'buyer1@test.com', password: 'password123', orgName: 'BuyerCorp', category: 'repair_shop', contactName: 'Buyer One', contactPhone: '9000000001' },
  BUYER2: { email: 'buyer2@test.com', password: 'password123', orgName: 'BuyerCorp2', category: 'repair_shop', contactName: 'Buyer Two', contactPhone: '9000000002' },
  SUPPLIER1: { email: 'supplier1@test.com', password: 'password123', orgName: 'SupplierCorp', category: 'dealer', contactName: 'Supplier One', contactPhone: '9000000011' },
  SUPPLIER2: { email: 'supplier2@test.com', password: 'password123', orgName: 'SupplierCorp2', category: 'dealer', contactName: 'Supplier Two', contactPhone: '9000000012' },
};

let tokens = {};
let passed = 0;
let failed = 0;

function assert(cond, msg, detail = '') {
  if (cond) {
    console.log(`  ✓ ${msg}`);
    passed++;
  } else {
    console.log(`  ✗ ${msg} ${detail}`);
    failed++;
  }
}

async function api(method, path, data, token = null, retries = 6) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const body = method.toLowerCase() === 'get' ? undefined : data;
  try {
    const res = await axios({ method, url: `${BASE_URL}${path}`, data: body, headers, validateStatus: () => true });
    if (res.status === 429 && retries > 0) {
      const waitS = res.data?.retryAfter ?? 15;
      console.log(`    … 429 on ${method} ${path}, retrying in ${waitS}s`);
      await new Promise(r => setTimeout(r, waitS * 1000));
      return api(method, path, data, token, retries - 1);
    }
    return { status: res.status, data: res.data };
  } catch (e) {
    return { status: 0, data: { error: e.message } };
  }
}

async function ensureOrg(key, loginOnly = false) {
  const org = ORGS[key];
  if (!loginOnly) {
    // Register — returns verificationRequired + devOtp (or 409 if already exists)
    const regRes = await api('post', '/auth/register', org);
    if (regRes.status === 200 && regRes.data.verificationRequired && regRes.data.devOtp) {
      await api('post', '/auth/verify/confirm', { email: org.email, code: regRes.data.devOtp });
    }
  }
  // Login
  const loginRes = await api('post', '/auth/login', { email: org.email, password: org.password });
  if (loginRes.status === 200 && loginRes.data.token) {
    tokens[org.orgName] = loginRes.data.token;
    return loginRes.data.user;
  }
  console.error(`  ✗ ${org.orgName} login failed (${loginRes.status}):`, loginRes.data);
  return null;
}

async function ensureOnboarded(key) {
  const user = ORGS[key].email && tokens[ORGS[key].orgName];
  if (!user) return false;
  const token = tokens[ORGS[key].orgName];
  // Check if already onboarded
  const meRes = await api('get', '/auth/me', null, token);
  if (meRes.data?.user?.onboarded) return true;
  // Complete onboarding
  const org = ORGS[key];
  const obs = await api('post', '/auth/onboarding', {
    orgName: org.orgName,
    city: 'Pune',
    area: 'Hinjewadi',
    address: '123 Test Street',
    lat: 18.5617,
    lng: 73.7707,
  }, token);
  return obs.status === 200;
}

async function createPart(key, partData) {
  const token = tokens[ORGS[key].orgName];
  let res = await api('post', '/parts', partData, token);
  if (res.status === 201 && res.data.part) return res.data.part;
  // Handle onboarding requirement
  if (res.status === 200 && res.data.next === 'onboarding') {
    await ensureOnboarded(key);
    res = await api('post', '/parts', partData, token);
    if (res.status === 201 && res.data.part) return res.data.part;
  }
  console.error(`  ✗ ${ORGS[key].orgName} create part failed (${res.status}):`, res.data);
  return null;
}

async function createRequest(key, reqData) {
  const token = tokens[ORGS[key].orgName];
  let res = await api('post', '/requests', reqData, token);
  if (res.status === 201 && res.data.request) return res.data.request;
  if (res.status === 200 && res.data.next === 'onboarding') {
    await ensureOnboarded(key);
    res = await api('post', '/requests', reqData, token);
    if (res.status === 201 && res.data.request) return res.data.request;
  }
  console.error(`  ✗ ${ORGS[key].orgName} create request failed (${res.status}):`, res.data);
  return null;
}

async function createOffer(key, offerData) {
  const token = tokens[ORGS[key].orgName];
  const res = await api('post', '/offers', offerData, token);
  if (res.status === 201 && res.data.offer) {
    console.log(`  ✓ ${ORGS[key].orgName} created offer ${res.data.offer._id}`);
    return res.data.offer;
  }
  console.error(`  ✗ ${ORGS[key].orgName} create offer failed (${res.status}):`, res.data);
  return res;
}

async function acceptOffer(key, offerId) {
  const token = tokens[ORGS[key].orgName];
  const res = await api('post', `/offers/${offerId}/accept`, undefined, token);
  if ((res.status === 200 || res.status === 201) && res.data?.reservation) {
    console.log(`  ✓ ${ORGS[key].orgName} accepted offer, reservation: ${res.data.reservation._id}`);
    return res.data.reservation;
  }
  console.error(`  ✗ ${ORGS[key].orgName} accept offer failed (${res.status}):`, res.data);
  return res;
}

async function markPickedUp(key, reservationId, requestId) {
  const token = tokens[ORGS[key].orgName];
  const res = await api('post', `/requests/${requestId}/pickup`, { reservation_id: reservationId }, token);
  if (res.status === 200 || res.status === 201) {
    console.log(`  ✓ ${ORGS[key].orgName} marked pickup on ${reservationId}`);
  } else {
    console.error(`  ✗ ${ORGS[key].orgName} pickup failed (${res.status}):`, res.data);
  }
  return res;
}

async function list(key, path) {
  const token = tokens[ORGS[key].orgName];
  const res = await api('get', path, null, token);
  if (res.status >= 400) {
    console.error(`    ! ${ORGS[key].orgName} GET ${path} → ${res.status}:`, res.data);
  }
  return res.data;
}

const listTransactions = key => list(key, ORGS[key].category === 'dealer' ? '/transactions/supplier' : '/transactions');
const listParts = key => list(key, '/parts');
const listRequests = key => list(key, '/requests/mine');
const listReservations = key => list(key, '/reservations/mine');
const listNotifications = key => list(key, '/notifications');

async function run() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log(`  P10: Multi-Org E2E — Run ${RUN_SUFFIX}`);
  console.log('═══════════════════════════════════════════════════════════');

  // ── Steps 1-4: Auth for 4 orgs ──
  console.log('\n── Steps 1-4: Authenticate 4 Organizations ──');

  const u1 = await ensureOrg('BUYER1');
  assert(!!u1, 'Step 1: BuyerCorp authenticated', `(email_verified: ${u1?.email_verified}, onboarded: ${u1?.onboarded})`);

  const u2 = await ensureOrg('BUYER2');
  assert(!!u2, 'Step 2: BuyerCorp2 authenticated', `(email_verified: ${u2?.email_verified}, onboarded: ${u2?.onboarded})`);

  const u3 = await ensureOrg('SUPPLIER1');
  assert(!!u3, 'Step 3: SupplierCorp authenticated', `(email_verified: ${u3?.email_verified}, onboarded: ${u3?.onboarded})`);

  const u4 = await ensureOrg('SUPPLIER2');
  assert(!!u4, 'Step 4: SupplierCorp2 authenticated', `(email_verified: ${u4?.email_verified}, onboarded: ${u4?.onboarded})`);

  // ── Step 5: Ensure all onboarded ──
  console.log('\n── Step 5: Ensure Onboarding Complete ──');
  const o1 = await ensureOnboarded('BUYER1');
  const o2 = await ensureOnboarded('BUYER2');
  const o3 = await ensureOnboarded('SUPPLIER1');
  const o4 = await ensureOnboarded('SUPPLIER2');
  assert(o1 && o2 && o3 && o4, 'Step 5: All 4 orgs onboarded');

  // ── Steps 6-8: Parts inventory ──
  console.log('\n── Steps 6-8: Create Parts Inventory ──');

  const part1 = await createPart('SUPPLIER1', {
    name: `Brake Pad Set ${RUN_SUFFIX}`, part_no: `BPS-${RUN_SUFFIX}`, category: 'Brakes',
    brand: 'Bosch', condition: 'new', price: 2500, qty: 10, qty_unknown: false,
    description: 'Front brake pads', location: 'Warehouse A',
  });
  assert(!!part1, 'Step 6: SupplierCorp created Brake Pad Set', `(id: ${part1?._id})`);

  const part2 = await createPart('SUPPLIER1', {
    name: `Oil Filter ${RUN_SUFFIX}`, part_no: `OF-${RUN_SUFFIX}`, category: 'Filters',
    brand: 'Mann', condition: 'new', price: 350, qty: 20, qty_unknown: false,
    description: 'Engine oil filter', location: 'Warehouse B',
  });
  assert(!!part2, 'Step 7: SupplierCorp created Oil Filter', `(id: ${part2?._id})`);

  const part3 = await createPart('SUPPLIER2', {
    name: `Air Filter ${RUN_SUFFIX}`, part_no: `AF-${RUN_SUFFIX}`, category: 'Filters',
    brand: 'K&N', condition: 'new', price: 800, qty: 15, qty_unknown: false,
    description: 'High flow air filter', location: 'Warehouse C',
  });
  assert(!!part3, 'Step 8: SupplierCorp2 created Air Filter', `(id: ${part3?._id})`);

  // ── Steps 9-11: Requests ──
  console.log('\n── Steps 9-11: Create Purchase Requests ──');

  const req1 = await createRequest('BUYER1', {
    name: `Need Brake Pads ${RUN_SUFFIX}`, category: 'Brakes', part_no: `BPS-${RUN_SUFFIX}`,
    quantity: 2, urgency: 'high', description: 'Brake pads for 2020 Honda City', max_price: 6000,
  });
  assert(!!req1, 'Step 9: BuyerCorp created brake pads request', `(id: ${req1?._id})`);

  const req2 = await createRequest('BUYER1', {
    name: `Need Oil Filters ${RUN_SUFFIX}`, category: 'Filters', part_no: `OF-${RUN_SUFFIX}`,
    quantity: 5, urgency: 'normal', description: 'Oil filters for fleet', max_price: 2000,
  });
  assert(!!req2, 'Step 10: BuyerCorp created oil filter request', `(id: ${req2?._id})`);

  const req3 = await createRequest('BUYER2', {
    name: `Need Air Filter ${RUN_SUFFIX}`, category: 'Filters', part_no: `AF-${RUN_SUFFIX}`,
    quantity: 3, urgency: 'normal', description: 'Air filters for SUV', max_price: 3000,
  });
  assert(!!req3, 'Step 11: BuyerCorp2 created air filter request', `(id: ${req3?._id})`);

  // ── Steps 12-14: Offers ──
  console.log('\n── Steps 12-14: Submit Offers ──');

  const offer1 = await createOffer('SUPPLIER1', {
    request_id: req1._id, part_id: part1._id, quantity: 2,
    unit_price: 2500, condition: 'new', delivery_mode: 'pickup',
  });
  assert(offer1 && offer1._id, 'Step 12: SupplierCorp offered brake pads', `(offer: ${offer1?._id})`);

  const offer2 = await createOffer('SUPPLIER1', {
    request_id: req2._id, part_id: part2._id, quantity: 5,
    unit_price: 350, condition: 'new', delivery_mode: 'pickup',
  });
  assert(offer2 && offer2._id, 'Step 13: SupplierCorp offered oil filters', `(offer: ${offer2?._id})`);

  const offer3 = await createOffer('SUPPLIER2', {
    request_id: req3._id, part_id: part3._id, quantity: 3,
    unit_price: 800, condition: 'new', delivery_mode: 'pickup',
  });
  assert(offer3 && offer3._id, 'Step 14: SupplierCorp2 offered air filters', `(offer: ${offer3?._id})`);

  // ── Steps 15-17: Accept offers → reservations ──
  console.log('\n── Steps 15-17: Accept Offers (Create Reservations) ──');

  const res1 = await acceptOffer('BUYER1', offer1._id);
  assert(res1 && res1._id, 'Step 15: BuyerCorp accepted brake pads offer', `(reservation: ${res1?._id})`);

  const res2 = await acceptOffer('BUYER1', offer2._id);
  assert(res2 && res2._id, 'Step 16: BuyerCorp accepted oil filter offer', `(reservation: ${res2?._id})`);

  const res3 = await acceptOffer('BUYER2', offer3._id);
  assert(res3 && res3._id, 'Step 17: BuyerCorp2 accepted air filter offer', `(reservation: ${res3?._id})`);

  // ── Steps 18-20: Mark picked up → transactions ──
  console.log('\n── Steps 18-20: Mark Picked Up (Create Transactions) ──');

  const p1 = await markPickedUp('SUPPLIER1', res1._id, req1._id);
  assert(p1.status === 200 || p1.status === 201, 'Step 18: SupplierCorp picked up brake pads', `(status: ${p1.status})`);

  const p2 = await markPickedUp('SUPPLIER1', res2._id, req2._id);
  assert(p2.status === 200 || p2.status === 201, 'Step 19: SupplierCorp picked up oil filters', `(status: ${p2.status})`);

  const p3 = await markPickedUp('SUPPLIER2', res3._id, req3._id);
  assert(p3.status === 200 || p3.status === 201, 'Step 20: SupplierCorp2 picked up air filters', `(status: ${p3.status})`);

  // ── Steps 21-24: Verify transactions exist for all 4 orgs ──
  console.log('\n── Steps 21-24: Verify Transactions for All Orgs ──');

  const txns1 = await listTransactions('BUYER1');
  assert(txns1 && txns1.transactions && txns1.transactions.length >= 2,
    'Step 21: BuyerCorp has ≥2 transactions', `(count: ${txns1?.transactions?.length})`);

  const txns2 = await listTransactions('SUPPLIER1');
  assert(txns2 && txns2.transactions && txns2.transactions.length >= 2,
    'Step 22: SupplierCorp has ≥2 transactions', `(count: ${txns2?.transactions?.length})`);

  const txns3 = await listTransactions('BUYER2');
  assert(txns3 && txns3.transactions && txns3.transactions.length >= 1,
    'Step 23: BuyerCorp2 has ≥1 transaction', `(count: ${txns3?.transactions?.length})`);

  const txns4 = await listTransactions('SUPPLIER2');
  assert(txns4 && txns4.transactions && txns4.transactions.length >= 1,
    'Step 24: SupplierCorp2 has ≥1 transaction', `(count: ${txns4?.transactions?.length})`);

  // ── Steps 25-26: Verify reservations ──
  console.log('\n── Steps 25-26: Verify Reservations ──');

  const rsv1 = await listReservations('BUYER1');
  assert(rsv1 && rsv1.reservations && rsv1.reservations.length >= 2,
    'Step 25: BuyerCorp has ≥2 reservations', `(count: ${rsv1?.reservations?.length})`);

  const rsv2 = await listReservations('SUPPLIER1');
  assert(rsv2 && rsv2.reservations && rsv2.reservations.length >= 2,
    'Step 26: SupplierCorp has ≥2 reservations', `(count: ${rsv2?.reservations?.length})`);

  // ── Steps 27-28: Verify notifications ──
  console.log('\n── Steps 27-28: Verify Notifications ──');

  const notif1 = await listNotifications('BUYER1');
  assert(notif1 && notif1.notifications && notif1.notifications.length > 0,
    'Step 27: BuyerCorp has notifications', `(count: ${notif1?.notifications?.length})`);

  const notif2 = await listNotifications('SUPPLIER1');
  assert(notif2 && notif2.notifications && notif2.notifications.length > 0,
    'Step 28: SupplierCorp has notifications', `(count: ${notif2?.notifications?.length})`);

  // ── Step 29: Persistence across logout/login ──
  console.log('\n── Step 29: Persistence Across Logout/Login ──');

  // Simulate logout: discard all tokens, then re-login (login only — no register)
  tokens = {};

  // Re-authenticate all 4 via login only
  const re1 = await ensureOrg('BUYER1', true);
  const re2 = await ensureOrg('BUYER2', true);
  const re3 = await ensureOrg('SUPPLIER1', true);
  const re4 = await ensureOrg('SUPPLIER2', true);

  const allRelogged = re1 && re2 && re3 && re4;
  assert(allRelogged, 'Step 29: All 4 orgs re-authenticated');

  // Verify data persists
  const p1Re = await listParts('SUPPLIER1');
  assert(p1Re && p1Re.parts && p1Re.parts.length >= 2,
    'Step 29a: SupplierCorp parts persist', `(count: ${p1Re?.parts?.length})`);

  const r1Re = await listRequests('BUYER1');
  assert(r1Re && r1Re.requests && r1Re.requests.length >= 2,
    'Step 29b: BuyerCorp requests persist', `(count: ${r1Re?.requests?.length})`);

  const t1Re = await listTransactions('BUYER1');
  assert(t1Re && t1Re.transactions && t1Re.transactions.length >= 2,
    'Step 29c: BuyerCorp transactions persist', `(count: ${t1Re?.transactions?.length})`);

  const rsvRe = await listReservations('BUYER1');
  assert(rsvRe && rsvRe.reservations && rsvRe.reservations.length >= 2,
    'Step 29d: BuyerCorp reservations persist', `(count: ${rsvRe?.reservations?.length})`);

  const n1Re = await listNotifications('BUYER1');
  assert(n1Re && n1Re.notifications && n1Re.notifications.length > 0,
    'Step 29e: BuyerCorp notifications persist', `(count: ${n1Re?.notifications?.length})`);
}

run()
  .then(() => {
    console.log('\n═══════════════════════════════════════════════════════════');
    console.log(`  P10 RESULTS: ${passed} passed, ${failed} failed`);
    console.log('═══════════════════════════════════════════════════════════');
    process.exit(failed > 0 ? 1 : 0);
  })
  .catch(err => {
    console.error('Fatal:', err.message || err);
    process.exit(1);
  });
