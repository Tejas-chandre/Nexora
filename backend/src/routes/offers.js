const express = require('express');
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const Offer = require('../models/Offer');
const Request = require('../models/Request');
const Part = require('../models/Part');
const Reservation = require('../models/Reservation');
const User = require('../models/User');
const { requireUser } = require('./auth');
const { notify } = require('../services/notify');
const { freshnessOf } = require('../utils');
const { isRequestOpen, isRequestVisibleToOrg } = require('../services/requestVisibility');

const router = express.Router();
router.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
const RESERVE_LOCK_MS = 2 * 60 * 60 * 1000;
const NEGOTIABLE_BY_REQUESTER = ['pending', 'countered'];
const WITHDRAWABLE_STATUSES = ['pending', 'negotiating', 'countered'];
const REJECTABLE_STATUSES = ['pending', 'negotiating', 'countered'];

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, '..', '..', 'uploads')),
    filename: (req, file, cb) => cb(null, `offer_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.jpg`),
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

function publicUser(u) {
  if (!u) return null;
  const p = u.toJSON ? u.toJSON() : u;
  return { id: p.id || String(p._id), phone: p.phone, org_name: p.org_name, org_type: p.org_type, city: p.city, area: p.area };
}

function publicUserFull(u) {
  if (!u) return null;
  const p = u.toJSON ? u.toJSON() : u;
  return {
    ...publicUser(p),
    contact_name: p.contact_name,
    contact_phone: p.contact_phone,
    address: p.address,
  };
}

function publicOffer(o) {
  const p = o.toJSON ? o.toJSON() : o;
  return { ...p, id: p.id || String(p._id), photo: p.photo || undefined };
}

function buildOriginalQuote(offer) {
  if (offer.original_quote && offer.original_quote.unit_price != null) {
    return offer.original_quote;
  }
  return {
    quantity: offer.quantity,
    unit_price: offer.unit_price,
    delivery_mode: offer.delivery_mode || 'pickup',
    est_delivery_days: offer.est_delivery_days ?? null,
    availability: offer.availability || '',
    description: offer.description || '',
    captured_at: offer.created_at || new Date(),
  };
}

function latestCounterEntry(offer, role = null) {
  const entries = Array.isArray(offer.negotiations) ? offer.negotiations : [];
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const e = entries[i];
    if (e.action === 'counter' && (!role || e.sender_role === role)) return e;
  }
  return null;
}

// Attach the requesting org, supplier org, part, reservation, and original request to offers
// so both menus (incoming / mine) render consistent real counterparty + part + request details.
async function enrichOffers(offers) {
  if (!offers.length) return offers;
  const uniq = (arr) => [...new Set(arr.map(String).filter(Boolean))];
  const offerIds = offers.map((o) => o._id);
  const [suppliers, requests, parts, reservations] = await Promise.all([
    User.find({ _id: { $in: uniq(offers.map((o) => o.supplier_org_id)) } }).select('_id org_name org_type city area').lean(),
    Request.find({ _id: { $in: uniq(offers.map((o) => o.request_id)) } }).select('_id org_id name part_no brand quantity urgency condition_preference city area deadline_hours status created_at').lean(),
    Part.find({ _id: { $in: uniq(offers.map((o) => o.part_id)) } }).select('_id name part_no brand condition qty qty_unknown status photo last_verified_at').lean(),
    Reservation.find({ offer_id: { $in: offerIds } }).select('_id offer_id code status expires_at reserved_qty agreed_price delivery_mode created_at').lean(),
  ]);
  const requesters = uniq(requests.map((r) => r.org_id)).length
    ? await User.find({ _id: { $in: uniq(requests.map((r) => r.org_id)) } }).select('_id org_name org_type city area').lean()
    : [];
  const supMap = new Map(suppliers.map((u) => [String(u._id), u]));
  const reqMap = new Map(requests.map((r) => [String(r._id), r]));
  const partMap = new Map(parts.map((p) => [String(p._id), p]));
  const resvMap = new Map(reservations.map((rv) => [String(rv.offer_id), rv]));
  const reqrMap = new Map(requesters.map((u) => [String(u._id), u]));

  return offers.map((o) => {
    const base = publicOffer(o);
    const req = reqMap.get(String(o.request_id));
    const requester = req ? reqrMap.get(String(req.org_id)) : null;
    const supplier = supMap.get(String(o.supplier_org_id));
    const part = partMap.get(String(o.part_id));
    const rv = resvMap.get(String(o._id));
    const orig = buildOriginalQuote(base);
    const latestCounter = latestCounterEntry(base);
    const negotiations = (base.negotiations || []).map((n) => ({
      ...n,
      id: n._id ? String(n._id) : undefined,
      sender_org_id: n.sender_org_id ? String(n.sender_org_id) : null,
    }));
    const activeProposal =
      ['negotiating', 'countered'].includes(base.status) && latestCounter
        ? {
            quantity: latestCounter.proposed_qty ?? base.quantity,
            unit_price: latestCounter.proposed_price ?? base.unit_price,
            delivery_mode: latestCounter.delivery_mode || base.delivery_mode,
            est_delivery_days:
              latestCounter.est_delivery_days != null ? latestCounter.est_delivery_days : base.est_delivery_days,
            availability: latestCounter.availability || base.availability || '',
            sender_role: latestCounter.sender_role,
            sender_name: latestCounter.sender_name || '',
            message: latestCounter.message || '',
            created_at: latestCounter.created_at,
          }
        : null;

    return {
      ...base,
      supplier_org_id: String(o.supplier_org_id),
      request_id: String(o.request_id),
      part_id: String(o.part_id),
      original_quote: orig,
      negotiations,
      active_proposal: activeProposal,
      photo: base.photo || (part && part.photo) || undefined,
      requester_org: requester
        ? { id: String(requester._id), org_name: requester.org_name, org_type: requester.org_type, city: requester.city, area: requester.area }
        : null,
      supplier_org: supplier
        ? { id: String(o.supplier_org_id), org_name: supplier.org_name, org_type: supplier.org_type, city: supplier.city, area: supplier.area }
        : null,
      part: part
        ? {
            id: String(part._id),
            name: part.name,
            part_no: part.part_no || '',
            brand: part.brand || '',
            condition: part.condition || '',
            qty: part.qty,
            qty_unknown: !!part.qty_unknown,
            status: part.status,
            photo: part.photo || undefined,
            freshness: freshnessOf(part).label,
          }
        : null,
      reservation: rv
        ? {
            id: String(rv._id),
            code: rv.code,
            status: rv.status,
            expires_at: rv.expires_at,
            reserved_qty: rv.reserved_qty,
            agreed_price: rv.agreed_price,
            delivery_mode: rv.delivery_mode,
            created_at: rv.created_at,
          }
        : null,
      request: req
        ? {
            id: String(req._id),
            org_id: String(req.org_id),
            name: req.name,
            part_no: req.part_no,
            brand: req.brand,
            quantity: req.quantity,
            urgency: req.urgency,
            condition_preference: req.condition_preference,
            city: req.city,
            area: req.area,
            deadline_hours: req.deadline_hours,
            status: req.status,
            created_at: req.created_at,
          }
        : null,
    };
  });
}

function safePhoto(req) {
  const v = String(req.body?.photo || '').trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  const clean = path.basename(v.replace(/^\/uploads\//, ''));
  return clean ? `/uploads/${clean}` : null;
}

function assertPartOwner(part, user) {
  return part && String(part.owner_id) === String(user._id);
}

function parseNegotiationTerms(body, fallback, part) {
  const b = body || {};
  const rawPrice = b.proposed_price !== undefined ? b.proposed_price : b.unit_price;
  if (rawPrice === undefined || rawPrice === '' || rawPrice === null) {
    return { error: 'Proposed price is required' };
  }
  const priceNum = Number(rawPrice);
  if (!Number.isFinite(priceNum) || priceNum < 0) {
    return { error: 'Proposed price must be 0 or greater' };
  }
  const proposedPrice = Math.round(priceNum * 100) / 100;

  const rawQty = b.proposed_qty !== undefined && b.proposed_qty !== '' ? b.proposed_qty : fallback.quantity;
  const qtyNum = Number(rawQty);
  if (!Number.isInteger(qtyNum) || qtyNum < 1) {
    return { error: 'Proposed quantity must be a whole number of at least 1' };
  }
  if (part && !part.qty_unknown && part.qty != null && qtyNum > part.qty) {
    return { error: `Proposed quantity cannot exceed available stock (${part.qty})` };
  }

  const deliveryMode = ['pickup', 'delivery'].includes(b.delivery_mode)
    ? b.delivery_mode
    : fallback.delivery_mode || 'pickup';
  const rawDays =
    b.est_delivery_days !== undefined && b.est_delivery_days !== '' && b.est_delivery_days !== null
      ? Number(b.est_delivery_days)
      : fallback.est_delivery_days;
  const estDeliveryDays =
    rawDays != null && Number.isFinite(rawDays) ? Math.max(0, Math.round(rawDays)) : null;
  const availability = String(
    b.availability !== undefined ? b.availability : fallback.availability || ''
  )
    .trim()
    .slice(0, 120);
  const message = String(b.message || '').trim().slice(0, 600);

  return {
    proposedPrice,
    proposedQty: qtyNum,
    deliveryMode,
    estDeliveryDays,
    availability,
    message,
  };
}

// POST /api/offers — supplier submits an offer on another org's request.
router.post('/', requireUser, photoUpload, async (req, res) => {
  try {
    const user = req.user;
    const b = req.body || {};
    const request = await Request.findById(b.request_id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (String(request.org_id) === String(user._id)) {
      return res.status(400).json({ error: 'You cannot submit an offer on your own request' });
    }
    if (request.status !== 'pending') return res.status(409).json({ error: `Request is already ${request.status}` });
    const requester = await User.findById(request.org_id).select('lat lng').lean();
    if (!isRequestVisibleToOrg(request, user, requester, 50)) {
      return res.status(404).json({ error: 'Request not found' });
    }

    const part = await Part.findById(b.part_id);
    if (!assertPartOwner(part, user)) return res.status(403).json({ error: 'You can only offer a part you own' });
    if (part.status !== 'available') return res.status(409).json({ error: 'This part is not available' });

    const quantityRaw = b.quantity === undefined || b.quantity === '' ? 1 : Number(b.quantity);
    if (!Number.isInteger(quantityRaw) || quantityRaw < 1) {
      return res.status(400).json({ error: 'Offered quantity must be a whole number of at least 1' });
    }
    const quantity = quantityRaw;

    const unitPriceRaw = b.unit_price === undefined || b.unit_price === '' ? 0 : Number(b.unit_price);
    if (!Number.isFinite(unitPriceRaw) || unitPriceRaw < 0) {
      return res.status(400).json({ error: 'Unit price must be 0 or greater' });
    }
    const unitPrice = Math.round(unitPriceRaw * 100) / 100;

    if (!part.qty_unknown && part.qty != null && quantity > part.qty) {
      return res.status(400).json({ error: `Offered quantity cannot exceed the available quantity (${part.qty})` });
    }

    const dup = await Offer.findOne({
      request_id: request._id,
      part_id: part._id,
      supplier_org_id: user._id,
      status: { $in: ['pending', 'negotiating', 'countered', 'accepted'] },
    });
    if (dup) return res.status(409).json({ error: 'You already have an active offer for this part on that request' });

    const parsedDays = b.est_delivery_days != null && b.est_delivery_days !== '' ? Number(b.est_delivery_days) : null;
    const estDeliveryDays = parsedDays != null && Number.isFinite(parsedDays) ? Math.max(0, Math.round(parsedDays)) : null;
    const deliveryMode = ['pickup', 'delivery'].includes(b.delivery_mode) ? b.delivery_mode : 'pickup';
    const availability = String(b.availability || '').trim().slice(0, 120);
    const description = String(b.description || b.message || '').trim().slice(0, 800);
    const now = new Date();

    const offer = await Offer.create({
      request_id: request._id,
      part_id: part._id,
      supplier_org_id: user._id,
      part_name: part.name,
      part_no: part.part_no,
      oem_no: String(b.oem_no || part.part_no || '').trim().slice(0, 80),
      brand: String(b.brand || part.brand || '').trim().slice(0, 80),
      quantity,
      unit_price: unitPrice,
      condition: String(b.condition || part.condition || '').slice(0, 40),
      specifications: String(b.specifications || '').trim().slice(0, 400),
      warranty: String(b.warranty || '').trim().slice(0, 200),
      delivery_mode: deliveryMode,
      est_delivery_days: estDeliveryDays,
      availability,
      description,
      photo: req.file ? `/uploads/${req.file.filename}` : (safePhoto(req) || part.photo || null),
      original_quote: {
        quantity,
        unit_price: unitPrice,
        delivery_mode: deliveryMode,
        est_delivery_days: estDeliveryDays,
        availability,
        description,
        captured_at: now,
      },
      status: 'pending',
      created_at: now,
      updated_at: now,
    });

    await notify(request.org_id, 'offer_submitted', {
      actorOrgId: user._id,
      title: 'New offer received for your spare-part request.',
      message: `${part.name} × ${quantity} at ₹${unitPrice} from ${user.org_name || 'a supplier'} for "${request.name}".`,
      requestId: request._id,
      offerId: offer._id,
      dedupeKey: `offer-submitted:${offer._id}`,
    });

    const [enriched] = await enrichOffers([offer]);
    res.status(201).json({ ok: true, offer: enriched });
  } catch (err) {
    console.error('[offers/create]', err);
    res.status(500).json({ error: 'Could not submit the offer.' });
  }
});

// GET /api/offers/incoming — offers submitted by OTHER orgs against requests owned by req.user.
router.get('/incoming', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const myRequests = await Request.find({ org_id: user._id }).select('_id').lean();
    const reqIds = myRequests.map((r) => r._id);
    if (!reqIds.length) return res.json({ offers: [] });

    let queryIds = reqIds;
    if (req.query.request_id) {
      const mine = myRequests.some((r) => String(r._id) === String(req.query.request_id));
      if (!mine) return res.json({ offers: [] });
      queryIds = [req.query.request_id];
    }

    const offers = await Offer.find({
      request_id: { $in: queryIds },
      supplier_org_id: { $ne: user._id },
      status: { $nin: ['withdrawn'] },
    }).sort({ updated_at: -1, created_at: -1 });

    res.json({ offers: await enrichOffers(offers) });
  } catch (err) {
    console.error('[offers/incoming]', err);
    res.status(500).json({ error: 'Could not load offers.' });
  }
});

// GET /api/offers/mine — offers submitted by req.user against OTHER orgs' requests.
router.get('/mine', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const offers = await Offer.find({ supplier_org_id: user._id }).sort({ updated_at: -1, created_at: -1 });
    res.json({ offers: await enrichOffers(offers) });
  } catch (err) {
    console.error('[offers/mine]', err);
    res.status(500).json({ error: 'Could not load your offers.' });
  }
});

// POST /api/offers/:id/accept — requester accepts an incoming pending or supplier-countered offer.
// Distinct from /reserve: transitions offer -> 'accepted' and notifies supplier so reservation can follow.
router.post('/:id/accept', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const offer = await Offer.findById(req.params.id);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    if (String(offer.supplier_org_id) === String(user._id)) {
      return res.status(403).json({ error: 'You cannot accept your own offer' });
    }

    const request = await Request.findById(offer.request_id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (String(request.org_id) !== String(user._id)) {
      return res.status(403).json({ error: 'Only the requester can accept this offer' });
    }
    if (request.status !== 'pending') {
      return res.status(409).json({ error: `Request is already ${request.status}` });
    }
    if (!isRequestOpen(request)) return res.status(409).json({ error: 'Request has expired' });
    if (offer.status === 'negotiating') {
      return res.status(409).json({ error: 'Waiting for the supplier to respond to your counteroffer' });
    }
    if (!NEGOTIABLE_BY_REQUESTER.includes(offer.status)) {
      return res.status(409).json({ error: `Offer is already ${offer.status}` });
    }

    const latestSupplierCounter = offer.status === 'countered' ? latestCounterEntry(offer, 'supplier') : null;
    const agreedQty = latestSupplierCounter?.proposed_qty ?? offer.quantity;
    const agreedPrice = latestSupplierCounter?.proposed_price ?? offer.unit_price;
    const agreedDelivery = latestSupplierCounter?.delivery_mode || offer.delivery_mode;
    const agreedDays =
      latestSupplierCounter && latestSupplierCounter.est_delivery_days != null
        ? latestSupplierCounter.est_delivery_days
        : offer.est_delivery_days;
    const agreedAvailability = latestSupplierCounter?.availability || offer.availability || '';

    const part = await Part.findById(offer.part_id);
    if (!part || part.status !== 'available') return res.status(409).json({ error: 'Part is no longer available' });
    if (!part.qty_unknown && part.qty != null && part.qty < agreedQty) {
      return res.status(409).json({ error: 'Insufficient stock for the selected quantity' });
    }

    const now = new Date();
    const updateSet = {
      status: 'accepted',
      quantity: agreedQty,
      unit_price: agreedPrice,
      delivery_mode: agreedDelivery,
      est_delivery_days: agreedDays,
      availability: agreedAvailability,
      accepted_at: now,
      updated_at: now,
    };
    if (!offer.original_quote || offer.original_quote.unit_price == null) {
      updateSet.original_quote = buildOriginalQuote(offer);
    }

    const updateOp = { $set: updateSet };
    if (offer.status === 'countered' || (offer.negotiations && offer.negotiations.length > 0)) {
      updateOp.$push = {
        negotiations: {
          round: (offer.negotiations?.length || 0) + 1,
          sender_org_id: user._id,
          sender_role: 'requester',
          sender_name: user.org_name || '',
          action: 'accept',
          proposed_price: agreedPrice,
          proposed_qty: agreedQty,
          delivery_mode: agreedDelivery,
          est_delivery_days: agreedDays,
          availability: agreedAvailability,
          message: String(req.body?.message || 'Accepted offer terms').trim().slice(0, 600),
          created_at: now,
        },
      };
    }

    const updated = await Offer.findOneAndUpdate(
      { _id: offer._id, status: { $in: NEGOTIABLE_BY_REQUESTER } },
      updateOp,
      { new: true }
    );
    if (!updated) return res.status(409).json({ error: 'Offer status changed before acceptance' });

    await notify(offer.supplier_org_id, 'offer_accepted', {
      actorOrgId: user._id,
      title: 'Your offer has been accepted.',
      message: `${part.name} × ${agreedQty} at ₹${agreedPrice} on "${request.name}" was accepted and is eligible for reservation.`,
      requestId: request._id,
      offerId: offer._id,
      dedupeKey: `offer-accepted:${offer._id}`,
    });

    const [enriched] = await enrichOffers([updated]);
    res.json({ ok: true, offer: enriched });
  } catch (err) {
    console.error('[offers/accept]', err);
    res.status(500).json({ error: 'Could not accept the offer.' });
  }
});

// POST /api/offers/:id/reserve — requester reserves an accepted offer, atomically claims stock, creates a reservation.
router.post('/:id/reserve', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const offer = await Offer.findById(req.params.id);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    if (String(offer.supplier_org_id) === String(user._id)) {
      return res.status(403).json({ error: 'You cannot reserve your own offer' });
    }
    if (offer.status !== 'accepted') {
      return res.status(409).json({
        error: offer.status === 'pending' ? 'Accept the offer before reserving it' : `Offer is ${offer.status}`,
      });
    }

    const request = await Request.findById(offer.request_id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (String(request.org_id) !== String(user._id)) {
      return res.status(403).json({ error: 'Only the requester can reserve this offer' });
    }
    if (request.status !== 'pending') return res.status(409).json({ error: `Request is already ${request.status}` });
    if (!isRequestOpen(request)) return res.status(409).json({ error: 'Request has expired' });

    const existingActiveResv = await Reservation.findOne({ request_id: request._id, status: 'active' }).lean();
    if (existingActiveResv) return res.status(409).json({ error: 'This request already has an active reservation' });

    const part = await Part.findById(offer.part_id);
    if (!part || part.status !== 'available') return res.status(409).json({ error: 'Part is no longer available' });
    const trackedQty = !part.qty_unknown && part.qty != null;
    if (trackedQty && part.qty < offer.quantity) {
      return res.status(409).json({ error: 'Insufficient stock for the requested quantity' });
    }

    const now = new Date();
    const lockedOffer = await Offer.findOneAndUpdate(
      { _id: offer._id, status: 'accepted' },
      { $set: { status: 'reserved', reserved_at: now, updated_at: now } },
      { new: true }
    );
    if (!lockedOffer) return res.status(409).json({ error: 'Offer was already reserved or modified' });

    const prevFoundAt = request.found_at || now;
    const lockedRequest = await Request.findOneAndUpdate(
      { _id: request._id, status: 'pending' },
      { $set: { status: 'reserved', reserved_part_id: part._id, reserved_at: now, found_at: prevFoundAt } },
      { new: true }
    );
    if (!lockedRequest) {
      await Offer.updateOne({ _id: offer._id, status: 'reserved' }, { $set: { status: 'accepted', reserved_at: null, updated_at: now } });
      return res.status(409).json({ error: 'Request is already reserved' });
    }

    let claimed = null;
    if (!trackedQty) {
      claimed = await Part.findOneAndUpdate(
        { _id: part._id, status: 'available' },
        { $set: { status: 'reserved' } },
        { new: true }
      );
    } else {
      claimed = await Part.findOneAndUpdate(
        { _id: part._id, status: 'available', qty: { $gte: offer.quantity } },
        { $inc: { qty: -offer.quantity } },
        { new: true }
      );
      if (claimed && claimed.qty <= 0) {
        await Part.updateOne({ _id: part._id, qty: { $lte: 0 }, status: 'available' }, { $set: { status: 'reserved' } });
        claimed.status = 'reserved';
      }
    }

    if (!claimed) {
      await Offer.updateOne({ _id: offer._id, status: 'reserved' }, { $set: { status: 'accepted', reserved_at: null, updated_at: now } });
      await Request.updateOne(
        { _id: request._id, status: 'reserved' },
        { $set: { status: 'pending', reserved_part_id: null, reserved_at: null, found_at: request.found_at || null } }
      );
      return res.status(409).json({ error: 'Stock was just claimed or is insufficient' });
    }

    let reservation;
    try {
      reservation = await Reservation.create({
        request_id: request._id,
        part_id: part._id,
        holder_org_id: offer.supplier_org_id,
        code: crypto.randomBytes(3).toString('hex').toUpperCase(),
        status: 'active',
        buyer_org_id: user._id,
        supplier_org_id: offer.supplier_org_id,
        offer_id: offer._id,
        reserved_qty: offer.quantity,
        agreed_price: offer.unit_price,
        delivery_mode: offer.delivery_mode,
        created_at: now,
        updated_at: now,
        expires_at: new Date(now.getTime() + RESERVE_LOCK_MS),
      });
    } catch (createErr) {
      if (!trackedQty) {
        await Part.updateOne({ _id: part._id, status: 'reserved' }, { $set: { status: 'available' } });
      } else {
        await Part.updateOne({ _id: part._id }, { $inc: { qty: offer.quantity } });
        await Part.updateOne({ _id: part._id, status: 'reserved', qty: { $gt: 0 } }, { $set: { status: 'available' } });
      }
      await Offer.updateOne({ _id: offer._id, status: 'reserved' }, { $set: { status: 'accepted', reserved_at: null, updated_at: now } });
      await Request.updateOne(
        { _id: request._id, status: 'reserved' },
        { $set: { status: 'pending', reserved_part_id: null, reserved_at: null, found_at: request.found_at || null } }
      );
      throw createErr;
    }

    await Offer.updateMany(
      { request_id: request._id, _id: { $ne: offer._id }, status: { $in: ['pending', 'negotiating', 'countered'] } },
      { $set: { status: 'expired', updated_at: now } }
    );

    await notify(offer.supplier_org_id, 'reservation_created', {
      actorOrgId: user._id,
      title: `Reservation created for "${request.name}"`,
      message: `${part.name} × ${offer.quantity} reserved. Handover code ${reservation.code}`,
      requestId: request._id,
      offerId: offer._id,
      reservationId: reservation._id,
      dedupeKey: `reservation-created:${reservation._id}:supplier`,
    });
    await notify(user._id, 'reservation_created', {
      actorOrgId: offer.supplier_org_id,
      title: `Reservation started for "${request.name}"`,
      message: `${part.name} × ${offer.quantity} held for you. Code ${reservation.code}`,
      requestId: request._id,
      offerId: offer._id,
      reservationId: reservation._id,
      dedupeKey: `reservation-created:${reservation._id}:buyer`,
    });

    const supplierDoc = await User.findById(reservation.holder_org_id).lean();
    const [enrichedOffer] = await enrichOffers([lockedOffer]);
    res.status(201).json({
      ok: true,
      offer: enrichedOffer,
      reservation: {
        ...reservation.toJSON(),
        holder: publicUserFull(supplierDoc),
        supplier: publicUserFull(supplierDoc),
        buyer: publicUserFull(user),
      },
      expires_in_minutes: 120,
    });
  } catch (err) {
    console.error('[offers/reserve]', err);
    res.status(500).json({ error: 'Could not reserve the offer.' });
  }
});

// POST /api/offers/:id/reject — requester rejects an incoming pending/negotiating/countered offer.
router.post('/:id/reject', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const offer = await Offer.findById(req.params.id);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    if (String(offer.supplier_org_id) === String(user._id)) {
      return res.status(403).json({ error: 'You cannot reject your own offer on behalf of the requester' });
    }
    const request = await Request.findById(offer.request_id);
    if (!request || String(request.org_id) !== String(user._id)) {
      return res.status(403).json({ error: 'Only the requester can reject this offer' });
    }
    if (!REJECTABLE_STATUSES.includes(offer.status)) {
      return res.status(409).json({ error: `Offer is already ${offer.status}` });
    }

    const reason = String(req.body?.reason || '').trim().slice(0, 400);
    const now = new Date();
    const updateSet = {
      status: 'rejected',
      rejection_reason: reason,
      rejected_at: now,
      updated_at: now,
    };
    if (!offer.original_quote || offer.original_quote.unit_price == null) {
      updateSet.original_quote = buildOriginalQuote(offer);
    }

    const updateOp = { $set: updateSet };
    if (offer.negotiations && offer.negotiations.length > 0) {
      updateOp.$push = {
        negotiations: {
          round: offer.negotiations.length + 1,
          sender_org_id: user._id,
          sender_role: 'requester',
          sender_name: user.org_name || '',
          action: 'reject',
          message: reason || 'Offer rejected',
          created_at: now,
        },
      };
    }

    const updated = await Offer.findOneAndUpdate(
      { _id: offer._id, status: { $in: REJECTABLE_STATUSES } },
      updateOp,
      { new: true }
    );
    if (!updated) return res.status(409).json({ error: 'Offer status changed before rejection' });

    await notify(offer.supplier_org_id, 'offer_rejected', {
      actorOrgId: request.org_id,
      title: 'Your offer has been rejected.',
      message: reason
        ? `${offer.part_name} on "${request.name}" was rejected: ${reason}`
        : `${offer.part_name} on "${request.name}" was rejected by the requester.`,
      requestId: request._id,
      offerId: offer._id,
      dedupeKey: `offer-rejected:${offer._id}`,
    });

    const [enriched] = await enrichOffers([updated]);
    res.json({ ok: true, offer: enriched });
  } catch (err) {
    console.error('[offers/reject]', err);
    res.status(500).json({ error: 'Could not reject the offer.' });
  }
});

// POST /api/offers/:id/negotiate — requester initiates/continues negotiation, or supplier sends counteroffer.
router.post('/:id/negotiate', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const offer = await Offer.findById(req.params.id);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });

    const request = await Request.findById(offer.request_id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (request.status !== 'pending') return res.status(409).json({ error: `Request is already ${request.status}` });
    if (!isRequestOpen(request)) return res.status(409).json({ error: 'Request has expired' });

    const isRequester = String(request.org_id) === String(user._id);
    const isSupplier = String(offer.supplier_org_id) === String(user._id);
    if ((!isRequester && !isSupplier) || (isRequester && isSupplier)) {
      return res.status(403).json({ error: 'Not authorized to negotiate this offer' });
    }

    const part = await Part.findById(offer.part_id);
    if (!part || part.status !== 'available') return res.status(409).json({ error: 'Part is no longer available' });

    if (isRequester && !NEGOTIABLE_BY_REQUESTER.includes(offer.status)) {
      return res.status(409).json({
        error:
          offer.status === 'negotiating'
            ? 'Waiting for supplier response to your current counteroffer'
            : `Offer is already ${offer.status}`,
      });
    }
    if (isSupplier && offer.status !== 'negotiating') {
      return res.status(409).json({
        error:
          offer.status === 'countered'
            ? 'Waiting for requester response to your counteroffer'
            : `Offer cannot be countered while ${offer.status}`,
      });
    }

    const latest = latestCounterEntry(offer);
    const fallback = latest
      ? {
          quantity: latest.proposed_qty ?? offer.quantity,
          delivery_mode: latest.delivery_mode || offer.delivery_mode,
          est_delivery_days: latest.est_delivery_days ?? offer.est_delivery_days,
          availability: latest.availability || offer.availability,
        }
      : offer;

    const terms = parseNegotiationTerms(req.body, fallback, part);
    if (terms.error) return res.status(400).json({ error: terms.error });

    const now = new Date();
    const round = (offer.negotiations?.length || 0) + 1;
    const senderRole = isRequester ? 'requester' : 'supplier';
    const nextStatus = isRequester ? 'negotiating' : 'countered';
    const entry = {
      round,
      sender_org_id: user._id,
      sender_role: senderRole,
      sender_name: user.org_name || '',
      action: 'counter',
      proposed_price: terms.proposedPrice,
      proposed_qty: terms.proposedQty,
      delivery_mode: terms.deliveryMode,
      est_delivery_days: terms.estDeliveryDays,
      availability: terms.availability,
      message: terms.message,
      created_at: now,
    };

    const updateSet = {
      status: nextStatus,
      last_negotiation_by: senderRole,
      updated_at: now,
    };
    if (!offer.original_quote || offer.original_quote.unit_price == null) {
      updateSet.original_quote = buildOriginalQuote(offer);
    }

    const allowedStatuses = isRequester ? NEGOTIABLE_BY_REQUESTER : ['negotiating'];
    const updated = await Offer.findOneAndUpdate(
      { _id: offer._id, status: { $in: allowedStatuses } },
      { $set: updateSet, $push: { negotiations: entry } },
      { new: true }
    );
    if (!updated) return res.status(409).json({ error: 'Offer state changed; reload and try again' });

    if (isRequester) {
      await notify(offer.supplier_org_id, 'offer_negotiated', {
        actorOrgId: user._id,
        title: 'New counteroffer received. Review and respond.',
        message: `${user.org_name || 'Requester'} proposed ₹${terms.proposedPrice} × ${terms.proposedQty} for "${request.name}".`,
        requestId: request._id,
        offerId: offer._id,
        dedupeKey: `offer-neg:${offer._id}:${round}`,
      });
    } else {
      await notify(request.org_id, 'offer_countered', {
        actorOrgId: user._id,
        title: 'Supplier responded to your negotiation.',
        message: `${user.org_name || 'Supplier'} proposed ₹${terms.proposedPrice} × ${terms.proposedQty} for "${request.name}".`,
        requestId: request._id,
        offerId: offer._id,
        dedupeKey: `offer-neg:${offer._id}:${round}`,
      });
    }

    const [enriched] = await enrichOffers([updated]);
    res.json({ ok: true, offer: enriched });
  } catch (err) {
    console.error('[offers/negotiate]', err);
    res.status(500).json({ error: 'Could not send counteroffer.' });
  }
});

// POST /api/offers/:id/negotiate/respond — supplier accepts, rejects, or counters a requester counteroffer.
router.post('/:id/negotiate/respond', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const action = String(req.body?.action || '').trim().toLowerCase();
    if (!['accept', 'reject', 'counter'].includes(action)) {
      return res.status(400).json({ error: 'action must be accept, reject, or counter' });
    }

    const offer = await Offer.findById(req.params.id);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    if (String(offer.supplier_org_id) !== String(user._id)) {
      return res.status(403).json({ error: 'Only the supplier can respond to this counteroffer' });
    }
    if (offer.status !== 'negotiating') {
      return res.status(409).json({ error: `No active requester counteroffer to respond to (status: ${offer.status})` });
    }

    const request = await Request.findById(offer.request_id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (request.status !== 'pending') return res.status(409).json({ error: `Request is already ${request.status}` });
    if (!isRequestOpen(request)) return res.status(409).json({ error: 'Request has expired' });

    const part = await Part.findById(offer.part_id);
    const now = new Date();
    const round = (offer.negotiations?.length || 0) + 1;
    const latestReqCounter = latestCounterEntry(offer, 'requester');

    if (action === 'accept') {
      if (!part || part.status !== 'available') return res.status(409).json({ error: 'Part is no longer available' });
      const agreedPrice = latestReqCounter?.proposed_price ?? offer.unit_price;
      const agreedQty = latestReqCounter?.proposed_qty ?? offer.quantity;
      const agreedDelivery = latestReqCounter?.delivery_mode || offer.delivery_mode;
      const agreedDays =
        latestReqCounter && latestReqCounter.est_delivery_days != null
          ? latestReqCounter.est_delivery_days
          : offer.est_delivery_days;
      const agreedAvailability = latestReqCounter?.availability || offer.availability || '';

      if (!part.qty_unknown && part.qty != null && part.qty < agreedQty) {
        return res.status(409).json({ error: `Insufficient stock (${part.qty}) for agreed quantity (${agreedQty})` });
      }

      const entry = {
        round,
        sender_org_id: user._id,
        sender_role: 'supplier',
        sender_name: user.org_name || '',
        action: 'accept',
        proposed_price: agreedPrice,
        proposed_qty: agreedQty,
        delivery_mode: agreedDelivery,
        est_delivery_days: agreedDays,
        availability: agreedAvailability,
        message: String(req.body?.message || 'Counteroffer accepted').trim().slice(0, 600),
        created_at: now,
      };

      const updateSet = {
        status: 'accepted',
        quantity: agreedQty,
        unit_price: agreedPrice,
        delivery_mode: agreedDelivery,
        est_delivery_days: agreedDays,
        availability: agreedAvailability,
        last_negotiation_by: 'supplier',
        accepted_at: now,
        updated_at: now,
      };
      if (!offer.original_quote || offer.original_quote.unit_price == null) {
        updateSet.original_quote = buildOriginalQuote(offer);
      }

      const updated = await Offer.findOneAndUpdate(
        { _id: offer._id, supplier_org_id: user._id, status: 'negotiating' },
        { $set: updateSet, $push: { negotiations: entry } },
        { new: true }
      );
      if (!updated) return res.status(409).json({ error: 'Offer state changed; reload and try again' });

      await notify(request.org_id, 'offer_counter_accepted', {
        actorOrgId: user._id,
        title: 'Supplier responded to your negotiation.',
        message: `${user.org_name || 'Supplier'} accepted your counteroffer (₹${agreedPrice} × ${agreedQty}) on "${request.name}". Ready to reserve.`,
        requestId: request._id,
        offerId: offer._id,
        dedupeKey: `offer-neg:${offer._id}:${round}`,
      });

      const [enriched] = await enrichOffers([updated]);
      return res.json({ ok: true, offer: enriched });
    }

    if (action === 'reject') {
      const reason = String(req.body?.reason || req.body?.message || '').trim().slice(0, 400);
      const entry = {
        round,
        sender_org_id: user._id,
        sender_role: 'supplier',
        sender_name: user.org_name || '',
        action: 'reject',
        message: reason || 'Counteroffer declined',
        created_at: now,
      };

      const updateSet = {
        status: 'rejected',
        rejection_reason: reason,
        last_negotiation_by: 'supplier',
        rejected_at: now,
        updated_at: now,
      };
      if (!offer.original_quote || offer.original_quote.unit_price == null) {
        updateSet.original_quote = buildOriginalQuote(offer);
      }

      const updated = await Offer.findOneAndUpdate(
        { _id: offer._id, supplier_org_id: user._id, status: 'negotiating' },
        { $set: updateSet, $push: { negotiations: entry } },
        { new: true }
      );
      if (!updated) return res.status(409).json({ error: 'Offer state changed; reload and try again' });

      await notify(request.org_id, 'offer_counter_rejected', {
        actorOrgId: user._id,
        title: 'Supplier responded to your negotiation.',
        message: reason
          ? `${user.org_name || 'Supplier'} declined your counteroffer on "${request.name}": ${reason}`
          : `${user.org_name || 'Supplier'} declined your counteroffer on "${request.name}".`,
        requestId: request._id,
        offerId: offer._id,
        dedupeKey: `offer-neg:${offer._id}:${round}`,
      });

      const [enriched] = await enrichOffers([updated]);
      return res.json({ ok: true, offer: enriched });
    }

    // action === 'counter'
    if (!part || part.status !== 'available') return res.status(409).json({ error: 'Part is no longer available' });
    const fallback = latestReqCounter
      ? {
          quantity: latestReqCounter.proposed_qty ?? offer.quantity,
          delivery_mode: latestReqCounter.delivery_mode || offer.delivery_mode,
          est_delivery_days: latestReqCounter.est_delivery_days ?? offer.est_delivery_days,
          availability: latestReqCounter.availability || offer.availability,
        }
      : offer;
    const terms = parseNegotiationTerms(req.body, fallback, part);
    if (terms.error) return res.status(400).json({ error: terms.error });

    const entry = {
      round,
      sender_org_id: user._id,
      sender_role: 'supplier',
      sender_name: user.org_name || '',
      action: 'counter',
      proposed_price: terms.proposedPrice,
      proposed_qty: terms.proposedQty,
      delivery_mode: terms.deliveryMode,
      est_delivery_days: terms.estDeliveryDays,
      availability: terms.availability,
      message: terms.message,
      created_at: now,
    };

    const updateSet = {
      status: 'countered',
      last_negotiation_by: 'supplier',
      updated_at: now,
    };
    if (!offer.original_quote || offer.original_quote.unit_price == null) {
      updateSet.original_quote = buildOriginalQuote(offer);
    }

    const updated = await Offer.findOneAndUpdate(
      { _id: offer._id, supplier_org_id: user._id, status: 'negotiating' },
      { $set: updateSet, $push: { negotiations: entry } },
      { new: true }
    );
    if (!updated) return res.status(409).json({ error: 'Offer state changed; reload and try again' });

    await notify(request.org_id, 'offer_countered', {
      actorOrgId: user._id,
      title: 'Supplier responded to your negotiation.',
      message: `${user.org_name || 'Supplier'} countered with ₹${terms.proposedPrice} × ${terms.proposedQty} for "${request.name}".`,
      requestId: request._id,
      offerId: offer._id,
      dedupeKey: `offer-neg:${offer._id}:${round}`,
    });

    const [enriched] = await enrichOffers([updated]);
    return res.json({ ok: true, offer: enriched });
  } catch (err) {
    console.error('[offers/negotiate/respond]', err);
    res.status(500).json({ error: 'Could not respond to counteroffer.' });
  }
});

// POST /api/offers/:id/withdraw — supplier withdraws their own non-finalized offer.
router.post('/:id/withdraw', requireUser, async (req, res) => {
  try {
    const offer = await Offer.findById(req.params.id);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    if (String(offer.supplier_org_id) !== String(req.user._id)) {
      return res.status(403).json({ error: 'You can only withdraw your own offer' });
    }
    if (!WITHDRAWABLE_STATUSES.includes(offer.status)) {
      return res.status(409).json({ error: `Offer is already ${offer.status}` });
    }
    const updated = await Offer.findOneAndUpdate(
      { _id: offer._id, supplier_org_id: req.user._id, status: { $in: WITHDRAWABLE_STATUSES } },
      { $set: { status: 'withdrawn', updated_at: new Date() } },
      { new: true }
    );
    if (!updated) return res.status(409).json({ error: 'Offer status changed before withdrawal' });

    const request = await Request.findById(offer.request_id).lean();
    if (request) {
      await notify(request.org_id, 'offer_withdrawn', {
        actorOrgId: offer.supplier_org_id,
        title: `An offer on "${request.name}" was withdrawn`,
        message: `${offer.part_name} is no longer being offered.`,
        requestId: request._id,
        offerId: offer._id,
        dedupeKey: `offer-withdrawn:${offer._id}`,
      });
    }
    const [enriched] = await enrichOffers([updated]);
    res.json({ ok: true, offer: enriched });
  } catch (err) {
    console.error('[offers/withdraw]', err);
    res.status(500).json({ error: 'Could not withdraw the offer.' });
  }
});

module.exports = { router };
