const express = require('express');
const Offer = require('../models/Offer');
const Request = require('../models/Request');
const Part = require('../models/Part');
const Reservation = require('../models/Reservation');
const User = require('../models/User');
const crypto = require('crypto');
const { requireUser } = require('./auth');
const { notify } = require('../services/notify');

const router = express.Router();
const RESERVE_LOCK_MS = 2 * 60 * 60 * 1000;

function publicUser(u) {
  if (!u) return null;
  const p = u.toJSON ? u.toJSON() : u;
  return { id: p.id || String(p._id), phone: p.phone, org_name: p.org_name, org_type: p.org_type, city: p.city, area: p.area };
}

function publicOffer(o) {
  const p = o.toJSON ? o.toJSON() : o;
  return { ...p };
}

function assertPartOwner(part, user) {
  return part && String(part.owner_id) === String(user._id);
}

// POST /api/offers — supplier submits an offer on someone else's request.
router.post('/', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const b = req.body || {};
    const request = await Request.findById(b.request_id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (String(request.org_id) === String(user._id)) {
      return res.status(400).json({ error: 'You cannot submit an offer on your own request' });
    }
    if (request.status !== 'pending') return res.status(409).json({ error: `Request is already ${request.status}` });

    const part = await Part.findById(b.part_id);
    if (!assertPartOwner(part, user)) return res.status(403).json({ error: 'You can only offer a part you own' });
    if (part.status !== 'available') return res.status(409).json({ error: 'This part is not available' });

    const quantity = Math.max(1, parseInt(b.quantity, 10) || 1);
    const unitPrice = Math.max(0, parseFloat(b.unit_price) || 0);

    const dup = await Offer.findOne({
      request_id: request._id,
      part_id: part._id,
      supplier_org_id: user._id,
      status: 'pending',
    });
    if (dup) return res.status(409).json({ error: 'You already have a pending offer for this part on that request' });

    const offer = await Offer.create({
      request_id: request._id,
      part_id: part._id,
      part_name: part.name,
      part_no: part.part_no,
      supplier_org_id: user._id,
      quantity,
      unit_price: unitPrice,
      condition: String(b.condition || part.condition || '').slice(0, 40),
      warranty: String(b.warranty || '').slice(0, 200),
      delivery_mode: ['pickup', 'delivery'].includes(b.delivery_mode) ? b.delivery_mode : 'pickup',
      est_delivery_days: b.est_delivery_days != null && b.est_delivery_days !== '' ? Math.max(0, parseInt(b.est_delivery_days, 10)) : null,
      message: String(b.message || '').trim().slice(0, 500),
      status: 'pending',
      created_at: new Date(),
      updated_at: new Date(),
    });

    await notify(request.org_id, 'offer_submitted', {
      actorOrgId: user._id,
      title: `New offer on "${request.name}"`,
      message: `${part.name} × ${quantity} offered at ${unitPrice}`,
      requestId: request._id,
      offerId: offer._id,
      dedupeKey: `offer-submitted:${offer._id}`,
    });

    res.status(201).json({ ok: true, offer: publicOffer(offer) });
  } catch (err) {
    console.error('[offers/create]', err);
    res.status(500).json({ error: 'Could not submit the offer.' });
  }
});

// GET /api/offers/incoming — requester views offers on their own open request.
router.get('/incoming', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const myRequests = await Request.find({ org_id: user._id }).select('_id').lean();
    const reqIds = myRequests.map((r) => r._id);
    const offers = await Offer.find({ request_id: { $in: reqIds }, status: { $nin: ['withdrawn'] } })
      .sort({ created_at: -1 });
    if (req.query.request_id) {
      const inMine = offers.filter((o) => {
        const mine = myRequests.some((r) => String(r._id) === String(req.query.request_id));
        return mine && String(o.request_id) === String(req.query.request_id);
      });
      return res.json({ offers: inMine });
    }
    res.json({ offers });
  } catch (err) {
    console.error('[offers/incoming]', err);
    res.status(500).json({ error: 'Could not load offers.' });
  }
});

// GET /api/offers/mine — supplier views offers they have submitted.
router.get('/mine', requireUser, async (req, res) => {
  try {
    const offers = await Offer.find({ supplier_org_id: req.user._id }).sort({ updated_at: -1, created_at: -1 });
    res.json({ offers });
  } catch (err) {
    console.error('[offers/mine]', err);
    res.status(500).json({ error: 'Could not load your offers.' });
  }
});

// POST /api/offers/:id/accept — requester accepts an offer, atomically claims stock, creates a deal reservation.
router.post('/:id/accept', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const offer = await Offer.findById(req.params.id);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    if (offer.status !== 'pending') return res.status(409).json({ error: `Offer is already ${offer.status}` });

    const request = await Request.findById(offer.request_id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (String(request.org_id) !== String(user._id)) return res.status(403).json({ error: 'Only the requester can accept this offer' });
    if (request.status !== 'pending') return res.status(409).json({ error: `Request is already ${request.status}` });

    const part = await Part.findById(offer.part_id);
    if (!part || part.status !== 'available') return res.status(409).json({ error: 'Part is no longer available' });
    if (offer.quantity > 1 && !part.qty_unknown && part.qty != null && part.qty < offer.quantity) {
      return res.status(409).json({ error: 'Insufficient stock for the requested quantity' });
    }

    // Atomically claim the part: only one acceptor can flip available -> reserved.
    const claimed = await Part.findOneAndUpdate(
      { _id: part._id, status: 'available' },
      part.qty_unknown ? { $set: { status: 'reserved' } } : { $set: { status: 'reserved' }, $inc: { qty: -offer.quantity } },
      { new: true }
    );
    if (!claimed) return res.status(409).json({ error: 'Stock was just claimed by another buyer' });

    const now = new Date();
    const reservation = await Reservation.create({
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
      expires_at: new Date(now.getTime() + RESERVE_LOCK_MS),
    });

    offer.status = 'accepted';
    offer.updated_at = now;
    await offer.save();

    // Mark all other pending offers on this request expired (buyer committed).
    await Offer.updateMany({ request_id: request._id, status: 'pending' }, { status: 'expired' });

    request.status = 'reserved';
    request.reserved_part_id = part._id;
    request.reserved_at = now;
    request.found_at = now;
    await request.save();

    await notify(offer.supplier_org_id, 'offer_accepted', {
      actorOrgId: user._id,
      title: `Your offer on "${request.name}" was accepted`,
      message: `${part.name} × ${offer.quantity} reserved. Handover code ${reservation.code}`,
      requestId: request._id,
      offerId: offer._id,
      reservationId: reservation._id,
      dedupeKey: `offer-accepted:${offer._id}`,
    });
    await notify(user._id, 'reservation_created', {
      actorOrgId: offer.supplier_org_id,
      title: `Reservation started for "${request.name}"`,
      message: `${part.name} × ${offer.quantity} held for you. Code ${reservation.code}`,
      requestId: request._id,
      offerId: offer._id,
      reservationId: reservation._id,
      dedupeKey: `reservation-created:${reservation._id}`,
    });

    res.status(201).json({
      ok: true,
      reservation: { ...reservation.toJSON(), holder: publicUser(await User.findById(reservation.holder_org_id).lean()) },
      expires_in_minutes: 120,
    });
  } catch (err) {
    console.error('[offers/accept]', err);
    res.status(500).json({ error: 'Could not accept the offer.' });
  }
});

// POST /api/offers/:id/reject — requester rejects a pending offer.
router.post('/:id/reject', requireUser, async (req, res) => {
  try {
    const offer = await Offer.findById(req.params.id);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    if (offer.status !== 'pending') return res.status(409).json({ error: `Offer is already ${offer.status}` });
    const request = await Request.findById(offer.request_id);
    if (!request || String(request.org_id) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Only the requester can reject this offer' });
    }
    offer.status = 'rejected';
    offer.updated_at = new Date();
    await offer.save();
    await notify(offer.supplier_org_id, 'offer_rejected', {
      actorOrgId: request.org_id,
      title: `Offer on "${request.name}" was not accepted`,
      message: `${offer.part_name} — the buyer did not accept this offer.`,
      requestId: request._id,
      offerId: offer._id,
      dedupeKey: `offer-rejected:${offer._id}`,
    });
    res.json({ ok: true, offer: publicOffer(offer) });
  } catch (err) {
    console.error('[offers/reject]', err);
    res.status(500).json({ error: 'Could not reject the offer.' });
  }
});

// POST /api/offers/:id/withdraw — supplier withdraws their own pending offer.
router.post('/:id/withdraw', requireUser, async (req, res) => {
  try {
    const offer = await Offer.findById(req.params.id);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    if (String(offer.supplier_org_id) !== String(req.user._id)) return res.status(403).json({ error: 'You can only withdraw your own offer' });
    if (offer.status !== 'pending') return res.status(409).json({ error: `Offer is already ${offer.status}` });
    offer.status = 'withdrawn';
    offer.updated_at = new Date();
    await offer.save();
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
    res.json({ ok: true, offer: publicOffer(offer) });
  } catch (err) {
    console.error('[offers/withdraw]', err);
    res.status(500).json({ error: 'Could not withdraw the offer.' });
  }
});

module.exports = { router };
