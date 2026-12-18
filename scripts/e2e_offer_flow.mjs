// Task E end-to-end: broadcast -> inventory offer -> accept -> reservation -> handover.
// Two real org accounts (A=requester, B=supplier) + C (negatives). Runs against live
// backend at localhost:5051. No hardcoded users; orgs are registered fresh each run.
const BASE = process.env.SPAREX_API_BASE || 'http://127.0.0.1:5051/api';

function parse(json) { try { return JSON.parse(json); } catch { return {}; } }

async function api(path, { method = 'GET', token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers, body: payload });
  const text = await res.text();
  return { status: res.status, data: parse(text) };
}

let regCounter = 0;
async function registerOrg(slug, orgName, category, city) {
  const email = `${slug}${Date.now()}_${regCounter++}@sparex.test`;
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
  for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null) fd.append(k, String(v));
  return fd;
}

const results = [];
function report(label, cond, detail) {
  results.push({ label, pass: !!cond });
  console.log(`${cond ? 'PASS' : 'FAIL'} — ${label}${detail ? ` :: ${detail}` : ''}`);
  return !!cond;
}

(async () => {
  // S1 — two fresh orgs: A (requester), B (supplier), C (negatives)
  const A = await registerOrg('orgA', `FlowA-${Date.now()}`, 'factory', 'Pune');
  const B = await registerOrg('orgB', `FlowB-${Date.now()}`, 'dealer', 'Pune');
  const C = await registerOrg('orgC', `FlowC-${Date.now()}`, 'repair_shop', 'Pune');
  console.log(`A=${A.user.org_name} B=${B.user.org_name} C=${C.user.org_name}`);

  // S2 — supplier adds real inventory (the offer panel must source from this, not fake data)
  const p1 = await api('/parts', { method: 'POST', token: B.token, form: formOf({ name: 'Hydraulic Pump', part_no: 'HX-220', brand: 'HydraCo', qty: '3', condition: 'used_good' }) });
  const p2 = await api('/parts', { method: 'POST', token: B.token, form: formOf({ name: 'Hydraulic Valve', part_no: 'HX-330', brand: 'HydraCo', qty: '2', condition: 'new' }) });
  const p1Id = p1.data.part?.id || p1.data.part?._id;
  const p2Id = p2.data.part?.id || p2.data.part?._id;
  report('S2: B adds inventory parts', p1.status === 201 && p2.status === 201 && p1Id && p2Id, `p1=${p1.status} p2=${p2.status}`);

  // S3 — requester broadcasts the need
  const r1 = await api('/requests', { method: 'POST', token: A.token, form: formOf({ name: 'Hydraulic Pump', part_no: 'HX-220', brand: 'HydraCo', quantity: '2', urgency: 'high', deadline_hours: '24' }) });
  const r1Id = r1.data.request?.id || r1.data.request?._id;
  report('S3: A creates request R1 (201)', r1.status === 201 && r1Id, `id=${r1Id} status=${r1.status}`);

  // S4 — duplicate open-request guard
  const r1Dup = await api('/requests', { method: 'POST', token: A.token, form: formOf({ name: 'Hydraulic Pump', part_no: 'HX-220', quantity: '2' }) });
  report('S4: duplicate open request rejected (409)', r1Dup.status === 409, `status=${r1Dup.status}`);

  // S5 — broadcast feed: B (holds matching stock) sees exact match; C (no inventory) sees it with 0 matches
  const bFeed = await api('/requests/broadcasts?radius_km=50', { token: B.token });
  const bR1 = (bFeed.data.broadcasts || []).find((b) => (b.id || b._id) === r1Id);
  report('S5a: R1 in B\'s feed with exact part-number match', bR1 && bR1.exact_match === true && bR1.matching_parts >= 1, `exact=${bR1?.exact_match} matches=${bR1?.matching_parts}`);
  const cFeed = await api('/requests/broadcasts?radius_km=50', { token: C.token });
  const cR1 = (cFeed.data.broadcasts || []).find((b) => (b.id || b._id) === r1Id);
  report('S5b: supplier without matching inventory sees request but 0 matches', cR1 && cR1.matching_parts === 0 && cR1.exact_match !== true, `matches=${cR1?.matching_parts} exact=${cR1?.exact_match}`);

  // S6/S7 — B offers from its real inventory on R1 (two offers -> comparison scenario)
  const o1 = await api('/offers', { method: 'POST', token: B.token, form: formOf({ request_id: r1Id, part_id: p1Id, quantity: '1', unit_price: '500', condition: 'used_good', delivery_mode: 'delivery', est_delivery_days: '1', description: 'Pump verified this week' }) });
  const o1Id = o1.data.offer?.id || o1.data.offer?._id;
  report('S6: B submits offer O1 (201)', o1.status === 201 && o1Id, `status=${o1.status}`);
  const o2 = await api('/offers', { method: 'POST', token: B.token, form: formOf({ request_id: r1Id, part_id: p2Id, quantity: '1', unit_price: '700' }) });
  const o2Id = o2.data.offer?.id || o2.data.offer?._id;
  report('S7: B submits second offer O2 (201)', o2.status === 201 && o2Id, `status=${o2.status}`);

  // S8 — oversell guard: offered qty exceeds available stock
  const oBig = await api('/offers', { method: 'POST', token: B.token, form: formOf({ request_id: r1Id, part_id: p1Id, quantity: '4', unit_price: '400' }) });
  report('S8: offered qty > available rejected (400, clear message)', oBig.status === 400 && /cannot exceed/i.test(oBig.data.error || ''), `status=${oBig.status} err=${oBig.data.error}`);

  // S9 — duplicate pending offer guard
  const oDup = await api('/offers', { method: 'POST', token: B.token, form: formOf({ request_id: r1Id, part_id: p1Id, quantity: '1', unit_price: '450' }) });
  report('S9: duplicate pending offer rejected (409)', oDup.status === 409, `status=${oDup.status} err=${oDup.data.error}`);

  // S10 — self-offer guard: requester cannot offer on their own request
  const r2 = await api('/requests', { method: 'POST', token: A.token, form: formOf({ name: 'Self Offer Probe', quantity: '1' }) });
  const r2Id = r2.data.request?.id || r2.data.request?._id;
  const p3 = await api('/parts', { method: 'POST', token: A.token, form: formOf({ name: 'Self Probe Part', part_no: 'SX-9', qty: '1' }) });
  const p3Id = p3.data.part?.id || p3.data.part?._id;
  const oSelf = await api('/offers', { method: 'POST', token: A.token, form: formOf({ request_id: r2Id, part_id: p3Id, quantity: '1', unit_price: '10' }) });
  report('S10: self-offer on own request rejected (400)', oSelf.status === 400 && /own request/i.test(oSelf.data.error || ''), `status=${oSelf.status} err=${oSelf.data.error}`);

  // S11 — invalid offers: unknown request 404; part owned by another org 403
  const oGhost = await api('/offers', { method: 'POST', token: B.token, form: formOf({ request_id: '000000000000000000000000', part_id: p1Id, quantity: '1', unit_price: '100' }) });
  report('S11a: offer on unknown request rejected (404)', oGhost.status === 404, `status=${oGhost.status}`);
  const oForeign = await api('/offers', { method: 'POST', token: B.token, form: formOf({ request_id: r2Id, part_id: p3Id, quantity: '1', unit_price: '100' }) });
  report('S11b: offer on another org\'s part rejected (403)', oForeign.status === 403 && /only offer a part you own/i.test(oForeign.data.error || ''), `status=${oForeign.status} err=${oForeign.data.error}`);

  // S12 — cross-org reserve attempt: C (not the requester) cannot accept O1
  const cAccept = await api(`/offers/${o1Id}/accept`, { method: 'POST', token: C.token });
  report('S12: non-requester cannot accept offer (403)', cAccept.status === 403 && /requester can accept/i.test(cAccept.data.error || ''), `status=${cAccept.status} err=${cAccept.data.error}`);

  // S13 — incoming offers are enriched for the comparison UI
  const incoming = await api(`/offers/incoming?request_id=${r1Id}`, { token: A.token });
  const inO1 = (incoming.data.offers || []).find((o) => (o.id || o._id) === o1Id);
  const enriched = inO1 && inO1.supplier_org?.org_name === B.user.org_name && inO1.requester_org?.id === A.user.id && inO1.request?.id === r1Id;
  report('S13: incoming offers carry supplier/request/request details', enriched, JSON.stringify({ sup: inO1?.supplier_org, req: inO1?.request?.id }));

  // S14 — requester accepts O1: reservation + stock claim + request reserved + siblings expire
  const accept = await api(`/offers/${o1Id}/accept`, { method: 'POST', token: A.token });
  const resvId = accept.data.reservation?.id || accept.data.reservation?._id;
  report('S14a: A accepts O1 -> reservation (201)', accept.status === 201 && resvId, `code=${accept.data.reservation?.code} id=${resvId}`);
  const bPartsAfter = await api('/parts', { token: B.token });
  const p1After = (bPartsAfter.data.parts || []).find((p) => (p.id || p._id) === p1Id);
  report('S14b: stock claimed (P1 reserved, qty 3->2)', p1After?.status === 'reserved' && p1After?.qty === 2, `status=${p1After?.status} qty=${p1After?.qty}`);
  const bMineOffers = await api('/offers/mine', { token: B.token });
  const o2After = (bMineOffers.data.offers || []).find((o) => (o.id || o._id) === o2Id);
  report('S14c: competing offer O2 auto-expired', o2After?.status === 'expired', `status=${o2After?.status}`);

  // S15 — accepting an expired offer is rejected
  const o2Accept = await api(`/offers/${o2Id}/accept`, { method: 'POST', token: A.token });
  report('S15: expired offer cannot be accepted (409)', o2Accept.status === 409, `status=${o2Accept.status} err=${o2Accept.data.error}`);

  // S16 — reservation page data, both perspectives
  const aRes = await api('/reservations/mine', { token: A.token });
  const aRow = (aRes.data.reservations || []).find((r) => r.id === resvId || r._id === resvId);
  report('S16a: requester sees reservation (role=buyer, total=500, request + part owner linked)',
    aRow?.role === 'buyer' && aRow?.total_price === 500 && aRow?.request?.id === r1Id && aRow?.part_owner?.org_name === B.user.org_name,
    JSON.stringify({ role: aRow?.role, total: aRow?.total_price, req: aRow?.request?.id, owner: aRow?.part_owner?.org_name }));
  const bRes = await api('/reservations/mine', { token: B.token });
  const bRow = (bRes.data.reservations || []).find((r) => r.id === resvId || r._id === resvId);
  report('S16b: supplier sees same reservation (role=supplier)', bRow?.role === 'supplier' && bRow?.buyer?.id === A.user.id, JSON.stringify({ role: bRow?.role, buyer: bRow?.buyer?.id }));

  // S17 — insufficient stock at accept: offer valid when created, stock drops later
  const r4 = await api('/requests', { method: 'POST', token: A.token, form: formOf({ name: 'Hydraulic Valve', part_no: 'HX-330', quantity: '2' }) });
  const r4Id = r4.data.request?.id || r4.data.request?._id;
  const o4 = await api('/offers', { method: 'POST', token: B.token, form: formOf({ request_id: r4Id, part_id: p2Id, quantity: '2', unit_price: '600' }) });
  const o4Id = o4.data.offer?.id || o4.data.offer?._id;
  const p2Patch = await api(`/parts/${p2Id}`, { method: 'PATCH', token: B.token, body: { qty: 1 } });
  const o4Accept = await api(`/offers/${o4Id}/accept`, { method: 'POST', token: A.token });
  report('S17: accept with insufficient stock rejected (409)', o4.status === 201 && p2Patch.status === 200 && o4Accept.status === 409 && /insufficient stock/i.test(o4Accept.data.error || ''), `offer=${o4.status} accept=${o4Accept.status} err=${o4Accept.data.error}`);

  // S18 — cancel restores stock and re-opens the request
  const r5 = await api('/requests', { method: 'POST', token: A.token, form: formOf({ name: 'Valve Assembly', part_no: 'HX-330', quantity: '1' }) });
  const r5Id = r5.data.request?.id || r5.data.request?._id;
  const o5 = await api('/offers', { method: 'POST', token: B.token, form: formOf({ request_id: r5Id, part_id: p2Id, quantity: '1', unit_price: '650' }) });
  const o5Accept = await api(`/offers/${o5.data.offer?.id || o5.data.offer?._id}/accept`, { method: 'POST', token: A.token });
  const o5Resv = o5Accept.data.reservation?.id || o5Accept.data.reservation?._id;
  const cancel = await api(`/reservations/${o5Resv}/cancel`, { method: 'POST', token: A.token });
  const bPartsR5 = await api('/parts', { token: B.token });
  const p2AfterCancel = (bPartsR5.data.parts || []).find((p) => (p.id || p._id) === p2Id);
  const aMineR5 = await api('/requests/mine', { token: A.token });
  const r5State = (aMineR5.data.requests || []).find((r) => (r.id || r._id) === r5Id);
  report('S18: cancel restores stock + request pending', o5Accept.status === 201 && cancel.status === 200 && p2AfterCancel?.status === 'available' && p2AfterCancel?.qty === 1 && r5State?.status === 'pending',
    JSON.stringify({ cancel: cancel.status, p2: [p2AfterCancel?.status, p2AfterCancel?.qty], r5: r5State?.status }));

  // S19 — handover: non-holder blocked, holder completes deal -> transaction, then rating
  const cPickup = await api(`/requests/${r1Id}/pickup`, { method: 'POST', token: C.token });
  report('S19a: non-holder cannot mark pickup (403)', cPickup.status === 403, `status=${cPickup.status}`);
  const bPickup = await api(`/requests/${r1Id}/pickup`, { method: 'POST', token: B.token });
  const txn = bPickup.data.transaction;
  report('S19b: holder pickup creates completed deal transaction', bPickup.status === 200 && txn && /^SP-/.test(txn.reference) && txn.total === 500 && txn.status === 'completed',
    JSON.stringify({ ref: txn?.reference, total: txn?.total, status: txn?.status, req: bPickup.data.request?.status }));
  const bPartsFinal = await api('/parts', { token: B.token });
  const p1Final = (bPartsFinal.data.parts || []).find((p) => (p.id || p._id) === p1Id);
  report('S19c: part marked unavailable after handover', p1Final?.status === 'unavailable', `status=${p1Final?.status}`);
  const aNotifs = await api('/notifications', { token: A.token });
  report('S19d: requester notified of completed transaction', (aNotifs.data.notifications || []).some((n) => n.type === 'transaction_completed'),
    JSON.stringify((aNotifs.data.notifications || []).map((n) => n.type)));

  const rate = await api(`/requests/${r1Id}/rate`, { method: 'POST', token: A.token, body: { stars: 5, comment: 'Smooth handover' } });
  const ratings = await api(`/requests/ratings?org_id=${B.user.id}`, { token: A.token });
  const ratingRow = (ratings.data.ratings || []).find((rt) => rt.rated_org?.id === B.user.id);
  report('S19e: requester rates supplier; rating feed shows it', rate.status === 201 && ratingRow && ratingRow.stars === 5, `rate=${rate.status} stars=${ratingRow?.stars}`);

  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) console.log('FAILED:\n' + failed.map((f) => ` - ${f.label}`).join('\n'));
  process.exitCode = failed.length ? 1 : 0;
})().catch((e) => { console.error('E2E ERROR:', e.message); console.error(e.stack); process.exitCode = 1; });
