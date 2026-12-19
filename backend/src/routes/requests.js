const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const path = require('path');
const Request = require('../models/Request');
const Offer = require('../models/Offer');
const Reservation = require('../models/Reservation');
const Rating = require('../models/Rating');
const Part = require('../models/Part');
const User = require('../models/User');
const { requireUser } = require('./auth');
const { norm } = require('../utils');
const { finalizeReservation } = require('../services/transaction');
const { notify } = require('../services/notify');
const { withoutExactCoordinates } = require('../services/location');
const {
  isRequestOpen,
  requestDistanceKm,
  isRequestVisibleToOrg,
} = require('../services/requestVisibility');

// Event A — fan a new request out to every eligible org except the creator.
async function broadcastNewRequest(r) {
  const [creator, candidates] = await Promise.all([
    User.findById(r.org_id).select('org_name lat lng').lean(),
    User.find({
      _id: { $ne: r.org_id },
      role: 'user',
      suspended: false,
      onboarded: true,
      email_verified: true,
    })
      .select('_id lat lng')
      .lean(),
  ]);
  const eligible = candidates.filter((org) => isRequestVisibleToOrg(r, org, creator, 20));
  const label = [r.name, r.part_no].filter(Boolean).join(' · ');
  const from = creator && creator.org_name ? `${creator.org_name} is looking for` : 'An organisation is looking for';
  await Promise.all(
    eligible.map((o) =>
      notify(o._id, 'request_new', {
        actorOrgId: r.org_id,
        title: `New part request: ${label}`.slice(0, 140),
        message:
          `${from} ${label}${r.quantity > 1 ? ` (qty ${r.quantity})` : ''} — open a matching inventory item in Broadcast to reserve it.`.slice(0, 500),
        requestId: r._id,
        dedupeKey: `request-new:${r._id}`,
      })
    )
  );
}

const router = express.Router();
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, '..', '..', 'uploads')),
    filename: (req, file, cb) => cb(null, `req_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.jpg`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!IMAGE_TYPES.includes(file.mimetype)) {
      const e = new Error('Photo must be a JPG, PNG, WEBP or GIF image.');
      e.status = 400;
      return cb(e);
    }
    cb(null, true);
  },
});

// Run the single-file multer upload and surface validation/size problems as
// client (4xx) errors instead of an opaque 500. Multer throws in this
// middleware, before the route's try/catch, so tag the error status here.
function photoUpload(req, res, next) {
  upload.single('photo')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      const e = new Error('Photo is too large. Maximum size is 5MB.');
      e.status = 400;
      return next(e);
    }
    if (!err.status) err.status = 400;
    next(err);
  });
}

const RESERVE_LOCK_MS = 2 * 60 * 60 * 1000;

function publicUser(u) {
  if (!u) return null;
  const plain = u.toJSON ? u.toJSON() : u;
  return { id: plain.id || String(plain._id), phone: plain.phone, org_name: plain.org_name, org_type: plain.org_type, city: plain.city, area: plain.area };
}

function publicUserFull(u) {
  if (!u) return null;
  return { ...publicUser(u), contact_name: u.contact_name, contact_phone: u.contact_phone, address: u.address };
}

function publicReq(r) {
  const plain = r.toJSON ? r.toJSON() : r;
  const publicFields = withoutExactCoordinates(plain);
  return {
    ...publicFields,
    id: plain.id || String(plain._id),
    photo: plain.photo || undefined,
    mine: false,
  };
}

async function activeReservationForPart(partId) {
  if (!partId) return null;
  return Reservation.findOne({
    part_id: partId,
    status: 'active',
    expires_at: { $gt: new Date() },
  }).lean();
}

async function usersByIds(ids) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return {};
  const docs = await User.find({ _id: { $in: unique } }).lean();
  return Object.fromEntries(docs.map((u) => [String(u._id), u]));
}

router.get('/mine', requireUser, async (req, res) => {
  try {
    const list = await Request.find({ org_id: req.user._id }).sort({ created_at: -1 }).lean();
    const orgIds = [...new Set(list.map((r) => String(r.org_id)))];
    const users = await usersByIds(orgIds);

    const reqIds = list.map((r) => r._id);
    const allOffers = reqIds.length
      ? await Offer.find({
          request_id: { $in: reqIds },
          supplier_org_id: { $ne: req.user._id },
          status: { $ne: 'withdrawn' },
        }).lean()
      : [];
    const offersByReq = {};
    for (const o of allOffers) {
      (offersByReq[String(o.request_id)] = offersByReq[String(o.request_id)] || []).push(o);
    }
    const supplierIds = [...new Set(allOffers.map((o) => String(o.supplier_org_id)))];
    const supplierUsers = await usersByIds(supplierIds);

    // Related active/reserved reservation per request, for the history view.
    const resvs = reqIds.length
      ? await Reservation.find({ request_id: { $in: reqIds } }).lean()
      : [];
    const resvByReq = {};
    for (const rv of resvs) {
      resvByReq[String(rv.request_id)] = rv; // latest insert order (requests sorted created desc, resvs in insertion order)
    }
    const holderIds = [...new Set(resvs.map((rv) => String(rv.holder_org_id)))];
    const holderUsers = await usersByIds(holderIds);

    res.json({
      requests: list.map((r) => {
        const offers = (offersByReq[String(r._id)] || [])
          .map((o) => ({
            ...o,
            id: o.id || String(o._id),
            supplier: publicUserFull(supplierUsers[String(o.supplier_org_id)]),
          }))
          .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        const rv = resvByReq[String(r._id)] || null;
        return {
          ...publicReq(r),
          mine: true,
          org: publicUser(users[String(r.org_id)]),
          offers,
          offers_count: offers.length,
          reservation: rv
            ? {
                ...rv,
                id: rv.id || String(rv._id),
                holder: publicUserFull(holderUsers[String(rv.holder_org_id)]),
                seeker: publicUserFull(users[String(r.org_id)]),
              }
            : null,
        };
      }),
    });
  } catch (err) {
    console.error('[requests/mine]', err);
    res.status(500).json({ error: 'Could not load your requests.' });
  }
});

router.post('/', requireUser, photoUpload, async (req, res) => {
  try {
    const b = req.body || {};
    if (!String(b.name || '').trim()) return res.status(400).json({ error: 'name required' });
    const now = new Date();

    const dupWindowMs = 5 * 60 * 1000;
    const dup = await Request.findOne({
      org_id: req.user._id,
      name: String(b.name).trim(),
      part_no: String(b.part_no || '').trim().toUpperCase(),
      status: 'pending',
      created_at: { $gte: new Date(now.getTime() - dupWindowMs) },
    }).lean();
    if (dup) {
      return res.status(409).json({ error: 'An identical open request was just submitted', duplicate: publicReq(dup) });
    }

    const quantity = Math.max(1, parseInt(b.quantity, 10) || 1);
    const conditionPreference = ['any', 'new', 'used_good', 'used_fair', 'reconditioned'].includes(b.condition_preference)
      ? b.condition_preference
      : 'any';
    const reqLat = req.user.lat;
    const reqLng = req.user.lng;

    const r = await Request.create({
      org_id: req.user._id,
      photo: req.file ? `/uploads/${req.file.filename}` : null,
      name: String(b.name).trim().slice(0, 120),
      part_no: String(b.part_no || '').trim().toUpperCase().slice(0, 60),
      brand: String(b.brand || '').trim().slice(0, 60),
      urgency: ['critical', 'high', 'normal'].includes(b.urgency) ? b.urgency : 'normal',
      quantity,
      specifications: String(b.specifications || '').trim().slice(0, 500),
      condition_preference: conditionPreference,
      city: String(b.city || req.user.city || '').trim().slice(0, 60),
      area: String(b.area || req.user.area || '').trim().slice(0, 60),
      lat: Number.isFinite(reqLat) ? reqLat : null,
      lng: Number.isFinite(reqLng) ? reqLng : null,
      description: String(b.description || '').trim().slice(0, 500),
      deadline_hours: Math.min(72, Math.max(1, parseInt(b.deadline_hours, 10) || 4)),
      status: 'pending',
      created_at: now,
      found_at: null,
    });
    broadcastNewRequest(r).catch((err) => console.error('[requests/broadcast-notify]', err));
    res.status(201).json({ ok: true, request: { ...publicReq(r), org: publicUser(req.user) } });
  } catch (err) {
    console.error('[requests/create]', err);
    res.status(500).json({ error: 'Could not create the request.' });
  }
});

router.get('/broadcasts', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const now = new Date();
    const radiusKm = Math.min(50, Number(req.query.radius_km) || 20);
    const open = await Request.find({ status: 'pending', org_id: { $ne: user._id } }).lean();
    const liveRequests = open.filter((r) => isRequestOpen(r, now));

    // Search + filter params: q (name/part_no/brand free text), part_no, brand, urgency, city.
    const q = norm(String(req.query.q || '').trim());
    const partNo = norm(String(req.query.part_no || '').trim());
    const brand = norm(String(req.query.brand || '').trim());
    const urgency = String(req.query.urgency || '').trim();
    const city = norm(String(req.query.city || req.query.location || '').trim());

    const orgIds = [...new Set(liveRequests.map((r) => String(r.org_id)))];
    const users = await usersByIds(orgIds);
    const filtered = liveRequests.filter((r) =>
      isRequestVisibleToOrg(r, user, users[String(r.org_id)], radiusKm, now)
    );
    const myParts = await Part.find({ owner_id: user._id, status: 'available' }).lean();
    const myNorm = myParts.map((p) => ({ pno: norm(p.part_no), pnm: norm(p.name) }));
    const [offerCounts, myPendingOffers] = filtered.length
      ? await Promise.all([
          Offer.aggregate([
            { $match: { request_id: { $in: filtered.map((r) => r._id) }, status: { $ne: 'withdrawn' } } },
            { $group: { _id: '$request_id', count: { $sum: 1 } } },
          ]),
          Offer.find({
            request_id: { $in: filtered.map((r) => r._id) },
            supplier_org_id: user._id,
            status: 'pending',
          })
            .select('request_id part_id')
            .lean(),
        ])
      : [[], []];
    const offerCountByReq = Object.fromEntries(offerCounts.map((c) => [String(c._id), c.count]));
    const myPendingByReq = {};
    for (const mo of myPendingOffers) {
      const k = String(mo.request_id);
      (myPendingByReq[k] = myPendingByReq[k] || []).push(String(mo.part_id));
    }

    const feeds = filtered
      .map((r) => {
        const owner = users[String(r.org_id)];
        const distance = requestDistanceKm(r, user, owner);
        const distanceKm = distance == null ? null : Math.round(distance * 10) / 10;
        // Per-part match quality so the UI can flag "possible match — verification required".
        let matchCount = 0;
        let exactMatch = false;
        if (myNorm.length) {
          const rn = norm(r.name);
          const rpn = norm(r.part_no);
          for (const m of myNorm) {
            const nameHit = rn && m.pnm && (m.pnm.includes(rn) || rn.includes(m.pnm));
            const partNoHit = rpn && m.pno && m.pno === rpn;
            const looseHit =
              (rpn && m.pno && (m.pno.includes(rpn) || rpn.includes(m.pno))) ||
              (rn && m.pnm && m.pnm.split(' ').filter((w) => w.length > 3).some((w) => rn.includes(w)));
            const hit = partNoHit || nameHit || looseHit;
            if (hit) {
              matchCount++;
              if (partNoHit && (nameHit || !rn)) exactMatch = true;
            }
          }
        }
        const conditionOk = !r.condition_preference || r.condition_preference === 'any' || myParts.some((p) => p.condition === r.condition_preference);
        return {
          ...publicReq(r),
          org: publicUser(owner),
          distance_km: distanceKm,
          in_radius: true,
          matching_parts: matchCount,
          exact_match: exactMatch,
          condition_ok: conditionOk,
          offers_count: offerCountByReq[String(r._id)] || 0,
          my_pending_part_ids: myPendingByReq[String(r._id)] || [],
        };
      })
      .filter((f) => f.in_radius)
      .filter((f) => {
        if (q && !(norm(f.name).includes(q) || norm(f.part_no).includes(q) || norm(f.brand).includes(q))) return false;
        if (partNo && !norm(f.part_no).includes(partNo)) return false;
        if (brand && !norm(f.brand).includes(brand)) return false;
        if (urgency && f.urgency !== urgency) return false;
        if (city && !norm(f.city).includes(city) && !norm(f.org?.city || '').includes(city)) return false;
        return true;
      })
      .sort((a, b) => b.matching_parts - a.matching_parts)
      .slice(0, 30);
    res.json({ broadcasts: feeds });
  } catch (err) {
    console.error('[requests/broadcasts]', err);
    res.status(500).json({ error: 'Could not load broadcasts.' });
  }
});

router.get('/ratings', requireUser, async (req, res) => {
  try {
    const ratings = await Rating.find({}).sort({ created_at: -1 }).lean();
    const reqIds = [...new Set(ratings.map((rt) => String(rt.request_id)))];
    const requests = reqIds.length ? await Request.find({ _id: { $in: reqIds } }).lean() : [];
    const reqById = Object.fromEntries(requests.map((r) => [String(r._id), r]));
    const pickedRvs = reqIds.length
      ? await Reservation.find({ request_id: { $in: reqIds }, status: 'picked_up' }).lean()
      : [];
    const pickedByReq = Object.fromEntries(pickedRvs.map((rv) => [String(rv.request_id), rv]));
    const holderIds = pickedRvs.map((rv) => String(rv.holder_org_id));
    const users = await usersByIds(holderIds);
    const byOrg = ratings.map((rt) => {
      const r = reqById[String(rt.request_id)];
      const picked = pickedByReq[String(rt.request_id)];
      const holder = picked ? users[String(picked.holder_org_id)] : null;
      return { ...rt, request_name: r ? r.name : null, rated_org: holder ? publicUser(holder) : null };
    });
    const orgId = req.query.org_id;
    res.json({ ratings: byOrg.filter((rt) => !orgId || !rt.rated_org || rt.rated_org.id === orgId) });
  } catch (err) {
    console.error('[requests/ratings]', err);
    res.status(500).json({ error: 'Could not load ratings.' });
  }
});

router.get('/:id', requireUser, async (req, res) => {
  try {
    const r = await Request.findById(req.params.id).lean();
    if (!r) return res.status(404).json({ error: 'Request not found' });
    const active = await activeReservationForPart(r.reserved_part_id);
    const isHolder =
      active &&
      String(active.request_id) === String(r._id) &&
      String(active.holder_org_id) === String(req.user._id);
    const party = req.user.role === 'admin' || String(r.org_id) === String(req.user._id) || isHolder;
    const users = await usersByIds([String(r.org_id), active ? String(active.holder_org_id) : null]);
    if (!party && !isRequestVisibleToOrg(r, req.user, users[String(r.org_id)], 50)) {
      return res.status(404).json({ error: 'Request not found' });
    }
    const openOffers = await Offer.find({
      request_id: r._id,
      supplier_org_id: { $ne: r.org_id },
      status: { $ne: 'withdrawn' },
    }).lean();
    const offersCount = openOffers.length;
    let out = {
      ...publicReq(r),
      org: publicUser(users[String(r.org_id)]),
      offers_count: offersCount,
      reservation:
        party && active
          ? { ...active, holder: publicUserFull(users[String(active.holder_org_id)]), seeker: publicUserFull(users[String(r.org_id)]) }
          : null,
    };
    if (party) {
      out.full_org = publicUserFull(users[String(r.org_id)]);
      out.holder = active ? publicUserFull(users[String(active.holder_org_id)]) : null;
      const supplierIds = [...new Set(openOffers.map((o) => String(o.supplier_org_id)))];
      const supplierUsers = await usersByIds(supplierIds);
      out.offers = openOffers
        .map((o) => ({ ...o, id: o.id || String(o._id), supplier: publicUserFull(supplierUsers[String(o.supplier_org_id)]) }))
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
    res.json({ request: out });
  } catch (err) {
    console.error('[requests/get]', err);
    res.status(500).json({ error: 'Could not load the request.' });
  }
});

router.post('/:id/reserve', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const part = await Part.findById(req.body.part_id);
    if (!part) return res.status(404).json({ error: 'Part not found' });
    if (String(part.owner_id) !== String(user._id)) {
      return res.status(403).json({ error: 'You can only reserve a part you own' });
    }
    if (part.status !== 'available') return res.status(409).json({ error: 'Part is not available' });

    const request = await Request.findById(req.params.id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (request.status !== 'pending') return res.status(409).json({ error: `Request is already ${request.status}` });
    if (String(request.org_id) === String(user._id)) {
      return res.status(400).json({ error: 'You cannot reserve for your own request' });
    }
    const requester = await User.findById(request.org_id).select('lat lng').lean();
    if (!isRequestVisibleToOrg(request, user, requester, 50)) {
      return res.status(404).json({ error: 'Request not found' });
    }

    // Quantity check — no overselling. If stock is unknown, allow it but flag the match for verification.
    const reservedQty = Math.max(1, request.quantity || 1);
    let stockOk = true;
    let stockUnknown = false;
    if (part.qty_unknown) {
      stockUnknown = true;
    } else if (part.qty != null && part.qty < reservedQty) {
      stockOk = false;
    }
    if (!stockOk) {
      return res.status(409).json({
        error: 'Not enough available stock for the requested quantity',
        requested_qty: reservedQty,
        available_qty: part.qty,
      });
    }

    // Compatibility: exact when part numbers agree (or names agree); otherwise a "possible match".
    const pName = norm(part.name);
    const pNo = norm(part.part_no);
    const rName = norm(request.name);
    const rNo = norm(request.part_no);
    const exactPartNo = rNo && pNo && (pNo === rNo || pNo.includes(rNo) || rNo.includes(pNo));
    const exactName = rName && pName && pName === rName;
    const matchQuality = stockUnknown ? 'possible' : exactPartNo || exactName ? 'exact' : 'possible';

    const existing = await activeReservationForPart(part._id);
    if (existing) return res.status(409).json({ error: 'This part was just reserved by someone else' });
    // Duplicate-reservation guard: this request may only be reserved once while active.
    const dupForRequest = await Reservation.findOne({ request_id: request._id, status: 'active' });
    if (dupForRequest) return res.status(409).json({ error: 'This request already has an active reservation' });
    const openReqForPart = await Request.findOne({
      reserved_part_id: part._id,
      status: { $nin: ['closed', 'picked_up'] },
    });
    if (openReqForPart) return res.status(409).json({ error: 'Part is already reserved for another request' });

    // Atomic transition so two suppliers can never both claim the same available part.
    const now = new Date();
    const claim = await Part.findOneAndUpdate(
      { _id: part._id, status: 'available' },
      { status: 'reserved' },
      { new: true }
    );
    if (!claim) return res.status(409).json({ error: 'Part is no longer available' });

    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    const reservation = await Reservation.create({
      request_id: request._id,
      part_id: part._id,
      holder_org_id: user._id,
      buyer_org_id: request.org_id,
      supplier_org_id: user._id,
      reserved_qty: reservedQty,
      code,
      status: 'active',
      created_at: now,
      expires_at: new Date(now.getTime() + RESERVE_LOCK_MS),
    });
    request.status = 'reserved';
    request.reserved_part_id = part._id;
    request.reserved_at = reservation.created_at;
    request.found_at = request.found_at || reservation.created_at;
    await request.save();

    // Event C — notify both orgs. Buyer is notified with the supplier as actor; the supplier is
    // notified with the buyer as actor so notify()'s self-skip does not swallow it.
    const reqLabel = [request.name, request.part_no].filter(Boolean).join(' · ');
    notify(request.org_id, 'reservation_created', {
      actorOrgId: user._id,
      title: `Your request "${reqLabel}" was reserved`.slice(0, 140),
      message:
        `${user.org_name || 'A supplier'} reserved ${part.name}${part.part_no ? ` (${part.part_no})` : ''} for your request.`.slice(0, 500),
      requestId: request._id,
      reservationId: reservation._id,
      dedupeKey: `reservation-created:${reservation._id}`,
    });
    notify(user._id, 'reservation_created', {
      actorOrgId: request.org_id,
      title: `Reservation created for "${reqLabel}"`.slice(0, 140),
      message:
        `You reserved ${part.name}${part.part_no ? ` (${part.part_no})` : ''} — qty ${reservedQty} held for 120 minutes.`.slice(0, 500),
      requestId: request._id,
      reservationId: reservation._id,
      dedupeKey: `reservation-created:${reservation._id}`,
    });

    res.status(201).json({
      ok: true,
      match_quality: matchQuality,
      stock_unknown: stockUnknown,
      reserved_qty: reservedQty,
      reservation: {
        ...reservation.toJSON(),
        holder: publicUserFull(user),
        seeker: publicUserFull(await User.findById(request.org_id).lean()),
      },
      expires_in_minutes: 120,
    });
  } catch (err) {
    console.error('[requests/reserve]', err);
    res.status(500).json({ error: 'Could not reserve the part.' });
  }
});

router.post('/:id/pickup', requireUser, async (req, res) => {
  try {
    const request = await Request.findById(req.params.id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (request.status !== 'reserved') return res.status(409).json({ error: 'Only reserved requests can be picked up' });
    const existingRes = await Reservation.findOne({ request_id: request._id, status: 'active' });
    if (req.user.role !== 'admin' && (!existingRes || String(existingRes.holder_org_id) !== String(req.user._id))) {
      return res.status(403).json({ error: 'Only the holding org or admin can mark pickup' });
    }
    let deal = null;
    let reservation = null;
    if (existingRes) {
      reservation = await Reservation.findOneAndUpdate(
        { _id: existingRes._id, status: 'active' },
        { $set: { status: 'picked_up', updated_at: new Date() } },
        { new: true }
      );
      if (!reservation) return res.status(409).json({ error: 'Reservation was already picked up or updated' });
      // A deal reservation (from an accepted offer) genuinely completes at pickup.
      if (reservation.offer_id && reservation.buyer_org_id && reservation.supplier_org_id) {
        deal = await finalizeReservation(reservation);
      }
    }
    request.status = 'picked_up';
    request.picked_up_at = new Date();
    await request.save();
    if (request.reserved_part_id) {
      if (reservation && reservation.offer_id) {
        const partDoc = await Part.findById(request.reserved_part_id).lean();
        if (partDoc && (partDoc.qty_unknown || partDoc.qty == null || partDoc.qty <= 0)) {
          await Part.updateOne({ _id: request.reserved_part_id }, { status: 'unavailable' });
        }
      } else {
        await Part.updateOne({ _id: request.reserved_part_id }, { status: 'unavailable' });
      }
    }
    const fresh = await Request.findById(request._id).lean();
    const org = await User.findById(fresh.org_id).lean();
    res.json({ ok: true, request: { ...publicReq(fresh), org: publicUser(org) }, transaction: deal && deal.transaction ? deal.transaction : null });
  } catch (err) {
    console.error('[requests/pickup]', err);
    res.status(500).json({ error: 'Could not mark pickup.' });
  }
});

router.post('/:id/close', requireUser, async (req, res) => {
  try {
    const request = await Request.findById(req.params.id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (String(req.user._id) !== String(request.org_id) && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only the requester can close' });
    }
    if (['reserved', 'picked_up'].includes(request.status) && request.reserved_part_id && req.user.role === 'admin') {
      await Part.updateOne({ _id: request.reserved_part_id }, { status: 'available' });
    }
    request.status = 'closed';
    request.closed_at = new Date();
    await request.save();
    await Reservation.updateMany({ request_id: request._id, status: 'active' }, { status: 'expired' });
    const fresh = await Request.findById(request._id).lean();
    const org = await User.findById(fresh.org_id).lean();
    res.json({ ok: true, request: { ...publicReq(fresh), org: publicUser(org) } });
  } catch (err) {
    console.error('[requests/close]', err);
    res.status(500).json({ error: 'Could not close the request.' });
  }
});

router.post('/:id/rate', requireUser, async (req, res) => {
  try {
    const request = await Request.findById(req.params.id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (String(req.user._id) !== String(request.org_id) && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only the requester can rate' });
    }
    const stars = Math.min(5, Math.max(1, parseInt(req.body.stars, 10) || 5));
    const rating = await Rating.create({
      request_id: request._id,
      rater_org_id: req.user._id,
      stars,
      comment: String(req.body.comment || '').trim().slice(0, 300),
      created_at: new Date(),
    });
    request.status = 'closed';
    request.closed_at = request.closed_at || new Date();
    await request.save();
    res.status(201).json({ ok: true, rating: rating.toJSON() });
  } catch (err) {
    console.error('[requests/rate]', err);
    res.status(500).json({ error: 'Could not save the rating.' });
  }
});

module.exports = { router };
