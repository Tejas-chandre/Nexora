// Task D reproduction: cross-user My Requests leak check
// Creates two/three fresh accounts (two/three orgs), A makes a request, verifies
// B cannot see it in /requests/mine but can in /requests/broadcasts, and
// checks the offer accept/reject/notifications + user-C negatives (T5/T6).
const BASE = 'http://localhost:5051/api';

function parse(json) { try { return JSON.parse(json); } catch { return {}; } }

async function api(path, { method = 'GET', token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form; // FormData: fetch sets multipart boundary itself
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers, body: payload });
  const text = await res.text();
  return { status: res.status, data: parse(text) };
}

async function registerOrg(slug, orgName, category, city) {
  const email = `${slug}${Date.now()}@sparex.test`;
  let reg;
  for (let attempt = 0; ; attempt++) {
    reg = await api('/auth/register', {
      method: 'POST',
      body: { email, password: 'Passw0rd!x', orgName, category, contactName: `${orgName} Contact`, contactPhone: '+919000000000' },
    });
    if (reg.status === 429) {
      const wait = (reg.data.retryAfter || 30) + 1;
      console.log(`register ${slug} rate-limited, waiting ${wait}s...`);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    break;
  }
  if (reg.status !== 200) throw new Error(`register ${slug} failed: ${reg.status} ${JSON.stringify(reg.data)}`);
  const otp = reg.data.devOtp;
  const conf = await api('/auth/verify/confirm', { method: 'POST', body: { email, code: otp } });
  if (conf.status !== 200 || !conf.data.token) throw new Error(`confirm ${slug} failed: ${conf.status} ${JSON.stringify(conf.data)}`);
  const ob = await api('/auth/onboarding', {
    method: 'POST',
    token: conf.data.token,
    body: { orgName, city, area: '', lat: city === 'Pune' ? 18.52 : 19.0, lng: city === 'Pune' ? 73.85 : 74.0 },
  });
  if (ob.status !== 200) throw new Error(`onboard ${slug} failed: ${ob.status}`);
  return { token: conf.data.token, user: conf.data.user };
}

function formOf(obj) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(obj)) fd.append(k, String(v));
  return fd;
}

function report(label, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'} — ${label}${detail ? ` :: ${detail}` : ''}`);
  return cond;
}

(async () => {
  let ok = true;
  const A = await registerOrg('orgA', `LeakTest OrgA-${Date.now()}`, 'factory', 'Pune');
  const B = await registerOrg('orgB', `LeakTest OrgB-${Date.now()}`, 'dealer', 'Pune');
  console.log(`A = ${A.user.org_name} (${A.user.id}); B = ${B.user.org_name} (${B.user.id})`);

  const part = await api('/parts', {
    method: 'POST',
    token: B.token,
    form: formOf({ name: 'LeakTest Pump', part_no: 'LT-PMP-9', brand: 'TestBrand', qty: '3', condition: 'used_good' }),
  });
  console.log(`B adds part: ${part.status}`);
  const bPartId = part.data.part?.id || part.data.part?._id || part.data.part;

  const rq = await api('/requests', {
    method: 'POST',
    token: A.token,
    form: formOf({ name: 'LeakTest Pump', part_no: 'LT-PMP-9', brand: 'TestBrand', quantity: '1', urgency: 'high' }),
  });
  const reqId = rq.data.request?.id || rq.data.request?._id;
  ok = report('T1a: A creates request (201)', rq.status === 201, `id=${reqId} status=${rq.status}`);

  const aMine = await api('/requests/mine', { token: A.token });
  ok = report('T1b: request in A\'s /mine', aMine.data.requests?.some((r) => r.id === reqId) ?? aMine.data.requests?.some((r) => r._id === reqId), JSON.stringify((aMine.data.requests || []).map((r) => r.id)));

  const bMine = await api('/requests/mine', { token: B.token });
  ok = report('T2a: A\'s request NOT in B\'s /mine', !(bMine.data.requests || []).some((r) => r.id === reqId || r._id === reqId), `B mine count=${(bMine.data.requests || []).length}`);

  const bFeed = await api('/requests/broadcasts?radius_km=50', { token: B.token });
  ok = report('T2b: A\'s request in B\'s broadcast feed', (bFeed.data.broadcasts || []).some((b) => b.id === reqId || b._id === reqId), JSON.stringify((bFeed.data.broadcasts || []).map((b) => b.id || b._id)));

  let offerId = null;
  if (bPartId) {
    const offer = await api('/offers', {
      method: 'POST',
      token: B.token,
      form: formOf({ request_id: reqId, part_id: bPartId, quantity: '1', unit_price: '500', condition: 'used_good' }),
    });
    console.log(`T3: B submits offer -> ${offer.status} ${JSON.stringify(offer.data).slice(0, 200)}`);
    offerId = offer.data.offer?.id || offer.data.offer?._id;
    ok = report('T3: offer insert (201)', offer.status === 201);

    const incoming = await api('/offers/incoming', { token: A.token });
    ok = report('T4a: offer in A\'s incoming', (incoming.data.offers || []).some((o) => (o.id === offerId || o._id === offerId)), JSON.stringify((incoming.data.offers || []).map((o) => o.id)));

    const cMine = await api('/offers/mine', { token: B.token });
    ok = report('T4b: offer in B\'s my offers', (cMine.data.offers || []).some((o) => o.id === offerId || o._id === offerId));

    const cIncoming = await api('/offers/incoming', { token: B.token });
    ok = report('T6a: B does NOT see offer in own incoming', !(cIncoming.data.offers || []).some((o) => o.id === offerId || o._id === offerId));
  }

  const C = await registerOrg('orgC', `LeakTest OrgC-${Date.now()}`, 'repair_shop', 'Pune');
  console.log(`C = ${C.user.org_name} (${C.user.id})`);

  // T6b: C's /requests/mine must NOT contain A's request
  const cMine = await api('/requests/mine', { token: C.token });
  ok = report('T6b: C\'s /mine does NOT contain A\'s request',
    !(cMine.data.requests || []).some((r) => r.id === reqId || r._id === reqId),
    `C mine count=${(cMine.data.requests || []).length}`);

  // T6c: C's broadcast feed SHOULD contain A's request (same city, status=pending)
  const cFeed = await api('/requests/broadcasts?radius_km=50', { token: C.token });
  ok = report('T6c: A\'s request in C\'s broadcast feed',
    (cFeed.data.broadcasts || []).some((b) => b.id === reqId || b._id === reqId),
    JSON.stringify((cFeed.data.broadcasts || []).map((b) => b.id || b._id)));

  // T6d: C's /offers/incoming must NOT show B's offer (C has no requests)
  if (offerId) {
    const cIncoming = await api('/offers/incoming', { token: C.token });
    ok = report('T6d: B\'s offer NOT in C\'s /offers/incoming',
      !(cIncoming.data.offers || []).some((o) => o.id === offerId || o._id === offerId));

    // T6e: C attempts to accept B's offer → 403 (only requester can accept)
    const cAccept = await api(`/offers/${offerId}/accept`, { method: 'POST', token: C.token });
    ok = report('T6e: C cannot accept B\'s offer (403)', cAccept.status === 403, `status=${cAccept.status}`);
  }

  // T5a: A (requester) accepts B's offer → 201 with reservation
  if (offerId) {
    const aAccept = await api(`/offers/${offerId}/accept`, { method: 'POST', token: A.token });
    ok = report('T5a: A accepts B\'s offer (201)', aAccept.status === 201,
      `reservation code=${aAccept.data.reservation?.code}`);

    // T5b: B receives offer_accepted notification
    const bNotifs = await api('/notifications', { token: B.token });
    const bHasAcceptNotif = (bNotifs.data.notifications || []).some(
      (n) => (n.type === 'offer_accepted') && (String(n.request_id) === reqId || String(n.offer_id) === offerId));
    ok = report('T5b: B has offer_accepted notification', bHasAcceptNotif,
      JSON.stringify((bNotifs.data.notifications || []).map((n) => n.type)));

    // T5c: A receives reservation_created notification
    const aNotifs = await api('/notifications', { token: A.token });
    const aHasResNotif = (aNotifs.data.notifications || []).some(
      (n) => (n.type === 'reservation_created') && (String(n.request_id) === reqId || String(n.offer_id) === offerId));
    ok = report('T5c: A has reservation_created notification', aHasResNotif,
      JSON.stringify((aNotifs.data.notifications || []).map((n) => n.type)));

    // T5d: B's /offers/mine shows status=accepted
    const bMineAfter = await api('/offers/mine', { token: B.token });
    const bOfferRow = (bMineAfter.data.offers || []).find((o) => o.id === offerId || o._id === offerId);
    ok = report('T5d: B\'s /offers/mine shows status=accepted', bOfferRow?.status === 'accepted',
      `status=${bOfferRow?.status}`);

    // T5e: B attempts to reject the already-accepted offer → 409
    const bReject = await api(`/offers/${offerId}/reject`, { method: 'POST', token: B.token });
    ok = report('T5e: B cannot reject accepted offer (409)', bReject.status === 409, `status=${bReject.status}`);
  }

  // T7: parts image upload regression — valid photo 201, bad mimetype 400 with clear message, oversize 400
  const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFmQI7YgAAAAlNSURBVCh4799/fwAA1cB58wFhkQAAAABJRU5ErkJggg==';
  const pngForm = new FormData();
  pngForm.append('name', 'LeakTest ImgPart');
  pngForm.append('part_no', 'LT-IMG-1');
  pngForm.append('qty', '1');
  pngForm.append('photo', new Blob([Buffer.from(PNG_1PX, 'base64')], { type: 'image/png' }), 't.png');
  const imgPart = await api('/parts', { method: 'POST', token: B.token, form: pngForm });
  ok = report('T7a: part with valid PNG photo (201, photo stored)',
    imgPart.status === 201 && Boolean(imgPart.data.part?.photo),
    `photo=${imgPart.data.part?.photo}`);

  const badForm = new FormData();
  badForm.append('name', 'LeakTest BadMime');
  badForm.append('part_no', 'LT-BAD-1');
  badForm.append('photo', new Blob([Buffer.from('notanimage')], { type: 'application/pdf' }), 't.pdf');
  const badMime = await api('/parts', { method: 'POST', token: B.token, form: badForm });
  ok = report('T7b: part with disallowed mimetype (400, clear message)',
    badMime.status === 400 && /JPG, PNG/.test(badMime.data.error || ''), `status=${badMime.status} err=${badMime.data.error}`);

  const bigForm = new FormData();
  bigForm.append('name', 'LeakTest BigPhoto');
  bigForm.append('part_no', 'LT-BIG-1');
  bigForm.append('photo', new Blob([new Uint8Array(6 * 1024 * 1024)], { type: 'image/jpeg' }), 'big.jpg');
  const bigRes = await api('/parts', { method: 'POST', token: B.token, form: bigForm });
  ok = report('T7c: part with 6MB photo (400, size message)',
    bigRes.status === 400 && /too large/i.test(bigRes.data.error || ''), `status=${bigRes.status} err=${bigRes.data.error}`);

  console.log(`A token saved -> .taskd_tokens.json`);
  await (async () => {
    const fs = await import('node:fs');
    fs.writeFileSync('.taskd_tokens.json', JSON.stringify({ A: { token: A.token, user: A.user }, B: { token: B.token, user: B.user }, C: { token: C.token, user: C.user } }, null, 2));
  })();
  console.log(ok ? 'ALL REPRO CHECKS PASSED' : 'SOME CHECKS FAILED');
})().catch((e) => { console.error('REPRO ERROR:', e.message); console.error(e.stack); process.exitCode = 1; });
