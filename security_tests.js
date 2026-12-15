/**
 * P9 Security Tests for NEXORA/SpareX
 * Tests against live backend :5051 with real MongoDB
 *
 * Test vectors:
 * 1. Cross-org access denied (wrong token on notification read / transaction / reservation)
 * 2. Oversell: accept offer with quantity > available stock → expect 409
 * 3. Duplicate transaction: double pickup on same reservation → expect 409
 * 4. Duplicate offer: same supplier submits twice on same request → expect 409
 * 5. Self-offer: supplier offers on own request → expect 403
 */

const axios = require('axios');

const BASE_URL = 'http://localhost:5051/api';

let tokens = {}; // org_name -> token
let users = {}; // org_name -> user object
let parts = {}; // org_name -> parts array
let requests = {}; // org_name -> requests array
let offers = {}; // org_name -> offers array
let reservations = {}; // org_name -> reservations array

const TEST_ORG_KEYS = ['BUYER1', 'BUYER2', 'SUPPLIER1', 'SUPPLIER2'];
const TEST_ORGS = {
  BUYER1: { email: 'buyer1@test.com', password: 'password123', orgName: 'BuyerCorp', category: 'repair_shop', contactName: 'Buyer One', contactPhone: '9000000001' },
  BUYER2: { email: 'buyer2@test.com', password: 'password123', orgName: 'BuyerCorp2', category: 'repair_shop', contactName: 'Buyer Two', contactPhone: '9000000002' },
  SUPPLIER1: { email: 'supplier1@test.com', password: 'password123', orgName: 'SupplierCorp', category: 'dealer', contactName: 'Supplier One', contactPhone: '9000000011' },
  SUPPLIER2: { email: 'supplier2@test.com', password: 'password123', orgName: 'SupplierCorp2', category: 'dealer', contactName: 'Supplier Two', contactPhone: '9000000012' },
};

// Unique suffix for each test run to avoid duplicate request detection
const RUN_SUFFIX = Date.now().toString().slice(-6);

function getOrgName(key) {
  return TEST_ORGS[key].orgName;
}

async function apiRequest(method, url, data, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await axios({ method, url: `${BASE_URL}${url}`, data, headers, validateStatus: () => true });
    return { status: res.status, data: res.data };
  } catch (e) {
    return { status: 0, data: { error: e.message } };
  }
}

async function registerAndLogin(key) {
  const org = TEST_ORGS[key];
  // Try register
  const regRes = await apiRequest('post', '/auth/register', org);
  // If verification required, confirm with dev OTP
  if (regRes.status === 200 && regRes.data.verificationRequired && regRes.data.devOtp) {
    await apiRequest('post', '/auth/verify/confirm', { email: org.email, code: regRes.data.devOtp });
  }
  // Login
  const res = await apiRequest('post', '/auth/login', { email: org.email, password: org.password });
  if (res.status === 200 && res.data.token) {
    const orgName = org.orgName;
    tokens[orgName] = res.data.token;
    users[orgName] = res.data.user;
    console.log(`✓ ${orgName} logged in (${res.data.user._id})`);
  } else {
    console.error(`✗ ${org.orgName} login failed:`, res.data);
  }
}

async function createPart(orgName, partData) {
  const res = await apiRequest('post', '/parts', partData, tokens[orgName]);
  if (res.status === 201 && res.data.part) {
    if (!parts[orgName]) parts[orgName] = [];
    parts[orgName].push(res.data.part);
    console.log(`  ✓ ${orgName} created part: ${res.data.part.name} (${res.data.part._id})`);
    return res.data.part;
  }
  // Handle onboarding requirement
  if (res.status === 200 && res.data.next === 'onboarding') {
    await apiRequest('post', '/auth/onboarding', { orgName: TEST_ORGS[Object.keys(TEST_ORGS).find(k => k.startsWith(orgName.toUpperCase()) || k.startsWith(orgName.toLowerCase()))].orgName, city: 'Pune', area: 'Hinjewadi' }, tokens[orgName]);
    // Retry
    const retry = await apiRequest('post', '/parts', partData, tokens[orgName]);
    if (retry.status === 201 && retry.data.part) {
      if (!parts[orgName]) parts[orgName] = [];
      parts[orgName].push(retry.data.part);
      console.log(`  ✓ ${orgName} created part: ${retry.data.part.name} (${retry.data.part._id})`);
      return retry.data.part;
    }
    console.error(`  ✗ ${orgName} create part failed after onboarding:`, retry.data);
    return null;
  }
  console.error(`  ✗ ${orgName} create part failed:`, res.data);
  return null;
}

async function createRequest(orgName, requestData) {
  const res = await apiRequest('post', '/requests', requestData, tokens[orgName]);
  if (res.status === 201 && res.data.request) {
    if (!requests[orgName]) requests[orgName] = [];
    requests[orgName].push(res.data.request);
    console.log(`  ✓ ${orgName} created request: ${res.data.request.name} (${res.data.request._id})`);
    return res.data.request;
  }
  console.error(`  ✗ ${orgName} create request failed:`, res.data);
  return null;
}

async function createOffer(orgName, offerData) {
  const res = await apiRequest('post', '/offers', offerData, tokens[orgName]);
  if (res.status === 201 && res.data.offer) {
    if (!offers[orgName]) offers[orgName] = [];
    offers[orgName].push(res.data.offer);
    console.log(`  ✓ ${orgName} created offer: ${res.data.offer._id} on request ${offerData.request_id}`);
    return res.data.offer;
  }
  console.error(`  ✗ ${orgName} create offer failed (${res.status}):`, res.data);
  return res; // return full response for error checking
}

async function acceptOffer(orgName, offerId) {
  const res = await apiRequest('post', `/offers/${offerId}/accept`, {}, tokens[orgName]);
  if (res.status === 201 && res.data.reservation) {
    if (!reservations[orgName]) reservations[orgName] = [];
    reservations[orgName].push(res.data.reservation);
    console.log(`  ✓ ${orgName} accepted offer ${offerId}, reservation: ${res.data.reservation._id}`);
    return res.data.reservation;
  }
  console.error(`  ✗ ${orgName} accept offer failed (${res.status}):`, res.data);
  return res;
}

async function getNotifications(orgName) {
  const res = await apiRequest('get', '/notifications', null, tokens[orgName]);
  return res;
}

async function markNotificationRead(orgName, notificationId) {
  const res = await apiRequest('post', `/notifications/${notificationId}/read`, {}, tokens[orgName]);
  return res;
}

async function getReservations(orgName, params = {}) {
  const query = new URLSearchParams(params).toString();
  const res = await apiRequest('get', `/reservations/mine?${query}`, null, tokens[orgName]);
  return res;
}

async function getTransactions(orgName, params = {}) {
  const query = new URLSearchParams(params).toString();
  const res = await apiRequest('get', `/transactions?${query}`, null, tokens[orgName]);
  return res;
}

async function markPickedUp(orgName, reservationId, requestId) {
  // The actual endpoint is /requests/:id/pickup
  const res = await apiRequest('post', `/requests/${requestId}/pickup`, {}, tokens[orgName]);
  return res;
}

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  P9 SECURITY TESTS - NEXORA/SpareX');
  console.log('═══════════════════════════════════════════════════════════════\n');

  // Setup: Register and login all test orgs
  console.log('--- SETUP: Register & Login ---');
  for (const key of TEST_ORG_KEYS) {
    await registerAndLogin(key);
  }
  console.log('');

  // Setup: Create parts for suppliers
  console.log('--- SETUP: Create Parts ---');
  await createPart('SupplierCorp', { name: 'Brake Pad Set', part_no: 'BP-001', category: 'Brakes', brand: 'Bosch', condition: 'new', price: 1500, qty: 5, qty_unknown: false, description: 'Front brake pads', location: 'Warehouse A' });
  await createPart('SupplierCorp', { name: 'Oil Filter', part_no: 'OF-001', category: 'Filters', brand: 'Mann', condition: 'new', price: 300, qty: 10, qty_unknown: false, description: 'Oil filter', location: 'Warehouse A' });
  await createPart('SupplierCorp2', { name: 'Air Filter', part_no: 'AF-001', category: 'Filters', brand: 'K&N', condition: 'new', price: 500, qty: 3, qty_unknown: false, description: 'Air filter', location: 'Warehouse B' });
  console.log('');

  // Setup: Create requests from buyers
  console.log('--- SETUP: Create Requests ---');
  const req1 = await createRequest('BuyerCorp', { name: 'Need Brake Pads', category: 'Brakes', part_no: 'BP-001', quantity: 2, urgency: 'normal', description: 'Front brake pads for Honda City', max_price: 2000 });
  const req2 = await createRequest('BuyerCorp', { name: 'Need Oil Filters', category: 'Filters', part_no: 'OF-001', quantity: 3, urgency: 'normal', description: 'Oil filters for fleet', max_price: 1000 });
  const req3 = await createRequest('BuyerCorp2', { name: 'Need Air Filter', category: 'Filters', part_no: 'AF-001', quantity: 1, urgency: 'normal', description: 'Air filter for SUV', max_price: 800 });
  console.log('');

  let passed = 0;
  let failed = 0;

  function assert(condition, testName, details = '') {
    if (condition) {
      console.log(`  ✓ PASS: ${testName}`);
      passed++;
    } else {
      console.log(`  ✗ FAIL: ${testName} ${details}`);
      failed++;
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // TEST 1: Cross-org access denied
  // ═══════════════════════════════════════════════════════════════
  console.log('--- TEST 1: Cross-org Access Denied ---');

  // Create an offer from SupplierCorp on BuyerCorp's request
  const offer1 = await createOffer('SupplierCorp', {
    request_id: req1._id,
    part_id: parts['SupplierCorp'][0]._id,
    quantity: 2,
    unit_price: 1500,
    condition: 'new',
    delivery_mode: 'pickup',
  });

  if (offer1 && offer1._id) {
    // BuyerCorp accepts the offer (creates reservation)
    const reservation = await acceptOffer('BuyerCorp', offer1._id);

    if (reservation && reservation._id) {
      const resId = reservation._id;

      // TEST 1a: SupplierCorp2 tries to read BuyerCorp's reservation
      const res1a = await getReservations('SupplierCorp2');
      const canSee = res1a.data.reservations?.some(r => r._id === resId) || false;
      assert(!canSee, 'SupplierCorp2 cannot see BuyerCorp reservation', `(status: ${res1a.status})`);

      // TEST 1b: BuyerCorp2 tries to read BuyerCorp's reservation
      const res1b = await getReservations('BuyerCorp2');
      const canSee1b = res1b.data.reservations?.some(r => r._id === resId) || false;
      assert(!canSee1b, 'BuyerCorp2 cannot see BuyerCorp reservation', `(status: ${res1b.status})`);

      // TEST 1c: SupplierCorp2 tries to mark picked up on BuyerCorp's reservation
      const res1c = await markPickedUp('SupplierCorp2', resId, req1._id);
      assert(res1c.status === 403 || res1c.status === 404, 'SupplierCorp2 cannot mark picked up on BuyerCorp reservation', `(status: ${res1c.status})`);

      // TEST 1d: After pickup, SupplierCorp2 tries to read the transaction
      // First, let BuyerCorp (legitimate party) mark picked up
      await markPickedUp('BuyerCorp', resId, req1._id);

      const res1d = await getTransactions('SupplierCorp2');
      const canSeeTx = res1d.data.transactions?.some(t => t.reservation_id === resId) || false;
      assert(!canSeeTx, 'SupplierCorp2 cannot see BuyerCorp transaction', `(status: ${res1d.status})`);

      // TEST 1e: BuyerCorp2 tries to read the transaction
      const res1e = await getTransactions('BuyerCorp2');
      const canSeeTx1e = res1e.data.transactions?.some(t => t.reservation_id === resId) || false;
      assert(!canSeeTx1e, 'BuyerCorp2 cannot see BuyerCorp transaction', `(status: ${res1e.status})`);
    }
  }

  // TEST 1f: Notification cross-org access
  // BuyerCorp has notifications from the offer acceptance
  const notifRes = await getNotifications('BuyerCorp');
  if (notifRes.data.notifications && notifRes.data.notifications.length > 0) {
    const notifId = notifRes.data.notifications[0]._id;
    // SupplierCorp2 tries to mark BuyerCorp's notification as read
    const res1f = await markNotificationRead('SupplierCorp2', notifId);
    assert(res1f.status === 403 || res1f.status === 404, 'SupplierCorp2 cannot mark BuyerCorp notification read', `(status: ${res1f.status})`);
  }

  console.log('');

  // ═══════════════════════════════════════════════════════════════
  // TEST 2: Oversell prevention (quantity > available stock)
  // ═══════════════════════════════════════════════════════════════
  console.log('--- TEST 2: Oversell Prevention ---');

  // Create a fresh part with known qty for oversell test
  const oversellPart = await createPart('SupplierCorp', { name: 'Test Brake Rotor', part_no: 'BR-001', category: 'Brakes', brand: 'Brembo', condition: 'new', price: 3000, qty: 3, qty_unknown: false, description: 'Test oversell rotor', location: 'Warehouse A' });

  if (oversellPart) {
    // Create a new request for testing oversell - use unique name to avoid duplicate detection
    const oversellReq = await createRequest('BuyerCorp', {
      name: `Oversell Test ${RUN_SUFFIX}`,
      category: 'Brakes',
      part_no: 'BR-001',
      quantity: 5, // Request 5 but only 3 in stock
      urgency: 'normal',
      description: 'Test oversell',
      max_price: 10000
    });

    if (oversellReq) {
      // SupplierCorp offers 5 (more than available 3)
      const oversellOffer = await createOffer('SupplierCorp', {
        request_id: oversellReq._id,
        part_id: oversellPart._id,
        quantity: 5, // Only 3 in stock
        unit_price: 3000,
        condition: 'new',
        delivery_mode: 'pickup',
      });

      if (oversellOffer && oversellOffer._id) {
        // BuyerCorp tries to accept - should fail with 409
        const res2 = await acceptOffer('BuyerCorp', oversellOffer._id);
        assert(res2.status === 409, 'Accepting offer with quantity > stock returns 409', `(status: ${res2.status}, error: ${res2.data?.error})`);
      }
    }
  }
  console.log('');

  // ═══════════════════════════════════════════════════════════════
  // TEST 3: Duplicate transaction prevention (double pickup)
  // ═══════════════════════════════════════════════════════════════
  console.log('--- TEST 3: Duplicate Transaction Prevention ---');

  // Create another request and offer - use unique name to avoid duplicate detection
  const dupReq = await createRequest('BuyerCorp', {
    name: `Duplicate Tx Test ${RUN_SUFFIX}`,
    category: 'Filters',
    part_no: 'OF-001',
    quantity: 1,
    urgency: 'normal',
    description: 'Test duplicate tx',
    max_price: 500
  });

  if (dupReq) {
    const dupOffer = await createOffer('SupplierCorp', {
      request_id: dupReq._id,
      part_id: parts['SupplierCorp'][1]._id,
      quantity: 1,
      unit_price: 300,
      condition: 'new',
      delivery_mode: 'pickup',
    });

    if (dupOffer && dupOffer._id) {
      const dupReservation = await acceptOffer('BuyerCorp', dupOffer._id);

      if (dupReservation && dupReservation._id) {
        // First pickup - should succeed (SupplierCorp is the holder, they mark pickup)
        const pickup1 = await markPickedUp('SupplierCorp', dupReservation._id, dupReq._id);
        assert(pickup1.status === 200 || pickup1.status === 201, 'First pickup succeeds', `(status: ${pickup1.status})`);

        // Second pickup on same reservation - should fail with 409 (unique reservation_id in Transaction)
        const pickup2 = await markPickedUp('SupplierCorp', dupReservation._id, dupReq._id);
        assert(pickup2.status === 409, 'Second pickup on same reservation returns 409', `(status: ${pickup2.status}, error: ${pickup2.data?.error})`);
      }
    }
  }
  console.log('');

  // ═══════════════════════════════════════════════════════════════
  // TEST 4: Duplicate offer prevention (same supplier, same request, same part)
  // ═══════════════════════════════════════════════════════════════
  console.log('--- TEST 4: Duplicate Offer Prevention ---');

  const dupOfferReq = await createRequest('BuyerCorp', {
    name: `Duplicate Offer Test ${RUN_SUFFIX}`,
    category: 'Filters',
    part_no: 'AF-001',
    quantity: 1,
    urgency: 'normal',
    description: 'Test duplicate offer',
    max_price: 600
  });

  if (dupOfferReq) {
    // First offer from SupplierCorp2
    await createOffer('SupplierCorp2', {
      request_id: dupOfferReq._id,
      part_id: parts['SupplierCorp2'][0]._id,
      quantity: 1,
      unit_price: 500,
      condition: 'new',
      delivery_mode: 'pickup',
    });

    // Second offer from same supplier on same request/part - should fail with 409
    const res4 = await createOffer('SupplierCorp2', {
      request_id: dupOfferReq._id,
      part_id: parts['SupplierCorp2'][0]._id,
      quantity: 1,
      unit_price: 450, // Different price
      condition: 'new',
      delivery_mode: 'pickup',
    });

    assert(res4.status === 409, 'Duplicate offer from same supplier returns 409', `(status: ${res4.status}, error: ${res4.data?.error})`);
  }
  console.log('');

  // ═══════════════════════════════════════════════════════════════
  // TEST 5: Self-offer prevention (supplier offers on own request)
  // ═══════════════════════════════════════════════════════════════
  console.log('--- TEST 5: Self-Offer Prevention ---');

  // SupplierCorp creates a request (acting as buyer) - use unique name to avoid duplicate detection
  const selfReq = await createRequest('SupplierCorp', {
    name: `Self Offer Test ${RUN_SUFFIX}`,
    category: 'Brakes',
    part_no: 'BP-001',
    quantity: 1,
    urgency: 'normal',
    description: 'Test self offer',
    max_price: 2000
  });

  if (selfReq) {
    // SupplierCorp tries to offer on their own request
    const res5 = await createOffer('SupplierCorp', {
      request_id: selfReq._id,
      part_id: parts['SupplierCorp'][0]._id,
      quantity: 1,
      unit_price: 1500,
      condition: 'new',
      delivery_mode: 'pickup',
    });

    assert(res5.status === 400, 'Supplier cannot offer on own request returns 400', `(status: ${res5.status}, error: ${res5.data?.error})`);
  }
  console.log('');

  // ═══════════════════════════════════════════════════════════════
  // SUMMARY
  // ═══════════════════════════════════════════════════════════════
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`  RESULTS: ${passed} passed, ${failed} failed`);
  console.log('═══════════════════════════════════════════════════════════════');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(console.error);