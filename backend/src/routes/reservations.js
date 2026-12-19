const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const Reservation = require('../models/Reservation');
const Request = require('../models/Request');
const Part = require('../models/Part');
const Offer = require('../models/Offer');
const User = require('../models/User');
const { requireUser } = require('./auth');
const { notify } = require('../services/notify');
const { freshnessOf } = require('../utils');
const { claimPartStock, releasePartStock } = require('../services/marketplaceStock');

const router = express.Router();
router.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
router.param('id', (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) return res.status(400).json({ error: 'Invalid reservation ID' });
  next();
});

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

function withParties(r) {
  const p = r.toJSON ? r.toJSON() : r;
  const publicReservation = { ...p };
  delete publicReservation.active_key;
  return { ...publicReservation, id: p.id || String(p._id) };
}

async function loadParties(reservations) {
  const ids = [
    ...new Set(reservations.flatMap((r) => [r.buyer_org_id, r.supplier_org_id]).filter(Boolean).map(String)),
  ];
  if (!ids.length) return {};
  const docs = await User.find({ _id: { $in: ids } }).lean();
  return Object.fromEntries(docs.map((u) => [String(u._id), u]));
}

async function loadPartNames(reservations) {
  const ids = [...new Set(reservations.map((r) => String(r.part_id)).filter(Boolean))];
  if (!ids.length) return {};
  const docs = await Part.find({ _id: { $in: ids } })
    .select('name part_no brand condition photo qty qty_unknown status last_verified_at owner_id')
    .lean();
  const users = await loadPartOwners(docs);
  return Object.fromEntries(
    docs.map((p) => {
      const ownerDoc = users[String(p.owner_id)];
      const owner = ownerDoc ? publicUserFull(ownerDoc) : null;
      const location = owner ? [owner.city, owner.area].filter(Boolean).join(', ') || null : null;
      return [
        String(p._id),
        {
          ...p,
          id: String(p._id),
          freshness: freshnessOf(p).label,
          location,
          owner,
        },
      ];
    })
  );
}

async function loadPartOwners(parts) {
  const ids = [...new Set(parts.map((p) => String(p.owner_id)).filter(Boolean))];
  if (!ids.length) return {};
  const docs = await User.find({ _id: { $in: ids } }).lean();
  return Object.fromEntries(docs.map((u) => [String(u._id), u]));
}


async function loadRequests(reservations) {
  const ids = [
    ...new Set(
      reservations
        .map((r) => r.request_id)
        .filter((id) =>
          id &&
          id !== 'null' &&
          id !== 'undefined' &&
          mongoose.isValidObjectId(id)
        )
        .map((id) => String(id))
    ),
  ];

  if (!ids.length) return {};

  const docs = await Request.find({ _id: { $in: ids } })
    .select(
      'org_id name part_no brand quantity urgency specifications condition_preference description photo city area deadline_hours status created_at'
    )
    .lean();

  return Object.fromEntries(
    docs.map((d) => [String(d._id), d])
  );
}


async function loadOffers(reservations) {
  const ids = [...new Set(reservations.map((r) => r.offer_id && String(r.offer_id)).filter(Boolean))];
  if (!ids.length) return {};
  const docs = await Offer.find({ _id: { $in: ids } }).lean();
  return Object.fromEntries(docs.map((o) => [String(o._id), { ...o, id: String(o._id) }]));
}

// GET /api/reservations/mine — reservations where this org is the buyer or supplier.
router.get('/mine', requireUser, async (req, res) => {
  try {const user = req.user._id;
console.log('[reservations/mine] user:', user);
console.log('[reservations/mine] user type:', typeof user);
console.log('[reservations/mine] status:', req.query.status);
    
    const statusFilter = req.query.status;
    const filter = { $or: [{ buyer_org_id: user }, { supplier_org_id: user }] };
    if (statusFilter) filter.status = statusFilter;
    const limit = Math.min(parseInt(req.query.limit, 10) || 100, 500);
    const skip = Math.max(parseInt(req.query.skip, 10) || 0, 0);
    const reservations = await Reservation.find(filter).sort({ created_at: -1 }).skip(skip).limit(limit);
    const [users, partNames, requests, offers] = await Promise.all([
      loadParties(reservations),
      loadPartNames(reservations),
      loadRequests(reservations),
      loadOffers(reservations),
    ]);
    const items = reservations.map((r) => {
      const part = partNames[String(r.part_id)];
      const request = requests[String(r.request_id)];
      const offer = r.offer_id ? offers[String(r.offer_id)] : null;
      const buyerId = r.buyer_org_id;
      const supplierId = r.supplier_org_id;
      const partPhoto = (part && part.photo) || (offer && offer.photo) || '';
      return {
        ...withParties(r),
        role: String(buyerId) === String(user) ? 'buyer' : 'supplier',
        part_name: (part && part.name) || (offer && offer.part_name) || '',
        part_no: (part && part.part_no) || (offer && offer.part_no) || '',
        part_brand: (part && part.brand) || (offer && offer.brand) || '',
        part_condition: (offer && offer.condition) || (part && part.condition) || '',
        part_photo: partPhoto,
        part_location: part ? part.location || null : null,
        part_owner: part ? part.owner || null : null,
        part: part
          ? {
              id: part.id,
              name: part.name,
              part_no: part.part_no || '',
              brand: part.brand || '',
              condition: part.condition || '',
              photo: part.photo || undefined,
              qty: part.qty,
              qty_unknown: !!part.qty_unknown,
              status: part.status,
              freshness: part.freshness,
              location: part.location || null,
            }
          : null,
        offer: offer
          ? {
              id: offer.id,
              part_name: offer.part_name || '',
              part_no: offer.part_no || '',
              oem_no: offer.oem_no || '',
              brand: offer.brand || '',
              quantity: offer.quantity,
              unit_price: offer.unit_price,
              condition: offer.condition || '',
              specifications: offer.specifications || '',
              warranty: offer.warranty || '',
              delivery_mode: offer.delivery_mode || 'pickup',
              est_delivery_days: offer.est_delivery_days,
              availability: offer.availability || '',
              description: offer.description || '',
              photo: offer.photo || undefined,
              status: offer.status,
              created_at: offer.created_at,
            }
          : null,
        total_price: r.reserved_qty != null && r.agreed_price != null ? r.reserved_qty * r.agreed_price : r.agreed_price != null ? r.agreed_price : null,
        request: request
          ? {
              id: String(request._id),
              name: request.name,
              part_no: request.part_no || '',
              brand: request.brand || '',
              quantity: request.quantity,
              urgency: request.urgency || 'normal',
              specifications: request.specifications || '',
              condition_preference: request.condition_preference || 'any',
              description: request.description || '',
              photo: request.photo || '',
              city: request.city || '',
              area: request.area || '',
              deadline_hours: request.deadline_hours,
              status: request.status,
              created_at: request.created_at,
            }
          : null,
        buyer: buyerId ? publicUserFull(users[String(buyerId)]) : null,
        supplier: supplierId ? publicUserFull(users[String(supplierId)]) : null,
        holder: supplierId ? publicUserFull(users[String(supplierId)]) : null,
      };
    });
    res.json({ reservations: items });
  } catch (err) {
    console.error('[reservations/mine]', err);
    res.status(500).json({ error: 'Could not load reservations.' });
  }
});

router.post('/:id/approve', requireUser, async (req, res) => {
  try {
    const user = req.user._id;
    const reservation = await Reservation.findById(req.params.id);
    if (!reservation) return res.status(404).json({ error: 'Reservation not found' });
    if (String(reservation.supplier_org_id) !== String(user)) {
      return res.status(403).json({ error: 'Only the supplier can approve this reservation' });
    }
    if (reservation.status !== 'pending') {
      return res.status(409).json({ error: `Reservation is already ${reservation.status}` });
    }
    const now = new Date();
    if (reservation.expires_at <= now) {
      await Reservation.updateOne(
        { _id: reservation._id, status: 'pending' },
        { $set: { status: 'expired', updated_at: now }, $unset: { active_key: 1 } }
      );
      return res.status(409).json({ error: 'Reservation request has expired' });
    }

    const part = await Part.findById(reservation.part_id);
    if (
      !part ||
      String(part.owner_id) !== String(user) ||
      part.is_public === false ||
      part.status !== 'available'
    ) {
      return res.status(409).json({ error: 'The listing is no longer available' });
    }
    const claimed = await claimPartStock(Part, part, reservation.reserved_qty);
    if (!claimed) return res.status(409).json({ error: 'There is not enough available stock' });
    if (claimed.qty != null && !claimed.qty_unknown && claimed.qty <= 0) {
      await Part.updateOne(
        { _id: claimed._id, qty: { $lte: 0 }, status: 'available' },
        { $set: { status: 'reserved' } }
      );
    }

    const approved = await Reservation.findOneAndUpdate(
      {
        _id: reservation._id,
        supplier_org_id: user,
        status: 'pending',
        expires_at: { $gt: now },
      },
      {
        $set: {
          status: 'active',
          code: crypto.randomBytes(3).toString('hex').toUpperCase(),
          updated_at: now,
          expires_at: new Date(now.getTime() + 2 * 60 * 60 * 1000),
        },
      },
      { new: true }
    );
    if (!approved) {
      await releasePartStock(Part, Reservation, part._id, reservation.reserved_qty);
      return res.status(409).json({ error: 'Reservation request was already updated' });
    }

    await notify(approved.buyer_org_id, 'reservation_approved', {
      actorOrgId: user,
      title: 'Reservation approved',
      message: `${part.name} × ${approved.reserved_qty} was approved. Your handover code is ${approved.code}.`,
      reservationId: approved._id,
      dedupeKey: `reservation-approved:${approved._id}`,
    });
    res.json({ ok: true, reservation: withParties(approved) });
  } catch (err) {
    console.error('[reservations/approve]', err);
    res.status(500).json({ error: 'Could not approve reservation.' });
  }
});

router.post('/:id/reject', requireUser, async (req, res) => {
  try {
    const user = req.user._id;
    const pending = await Reservation.findById(req.params.id);
    if (!pending) return res.status(404).json({ error: 'Reservation not found' });
    if (String(pending.supplier_org_id) !== String(user)) {
      return res.status(403).json({ error: 'Only the supplier can reject this reservation' });
    }
    if (pending.status !== 'pending') {
      return res.status(409).json({ error: `Reservation is already ${pending.status}` });
    }
    const now = new Date();
    if (pending.expires_at <= now) {
      await Reservation.updateOne(
        { _id: pending._id, status: 'pending' },
        { $set: { status: 'expired', updated_at: now }, $unset: { active_key: 1 } }
      );
      return res.status(409).json({ error: 'Reservation request has expired' });
    }
    const rejected = await Reservation.findOneAndUpdate(
      { _id: req.params.id, supplier_org_id: user, status: 'pending' },
      { $set: { status: 'rejected', updated_at: now }, $unset: { active_key: 1 } },
      { new: true }
    );
    if (!rejected) {
      return res.status(409).json({ error: 'Reservation was already updated' });
    }

    await notify(rejected.buyer_org_id, 'reservation_rejected', {
      actorOrgId: user,
      title: 'Reservation request declined',
      message: 'The supplier declined your reservation request.',
      reservationId: rejected._id,
      dedupeKey: `reservation-rejected:${rejected._id}`,
    });
    res.json({ ok: true, reservation: withParties(rejected) });
  } catch (err) {
    console.error('[reservations/reject]', err);
    res.status(500).json({ error: 'Could not reject reservation.' });
  }
});

// POST /api/reservations/:id/cancel — a buyer can cancel a pending request; either party can cancel an approved hold.
router.post('/:id/cancel', requireUser, async (req, res) => {
  try {
    const user = req.user._id;
    const r = await Reservation.findById(req.params.id);
    if (!r) return res.status(404).json({ error: 'Reservation not found' });
    const isParty =
      String(r.buyer_org_id) === String(user) ||
      String(r.supplier_org_id) === String(user);
    if (!isParty) {
      return res.status(403).json({ error: 'Only the parties to this reservation can cancel it' });
    }
    if (r.status === 'pending') {
      if (String(r.buyer_org_id) !== String(user)) {
        return res.status(403).json({ error: 'Only the buyer can cancel a pending reservation request' });
      }
      const cancelled = await Reservation.findOneAndUpdate(
        { _id: r._id, buyer_org_id: user, status: 'pending' },
        { $set: { status: 'cancelled', updated_at: new Date() }, $unset: { active_key: 1 } },
        { new: true }
      );
      if (!cancelled) return res.status(409).json({ error: 'Reservation was already updated' });
      await notify(r.supplier_org_id, 'reservation_cancelled', {
        actorOrgId: user,
        title: 'Reservation request cancelled',
        message: 'The buyer cancelled their pending reservation request.',
        reservationId: r._id,
        dedupeKey: `reservation-cancelled:${r._id}`,
      });
      return res.json({ ok: true, reservation: withParties(cancelled) });
    }
    if (r.status !== 'active') return res.status(409).json({ error: `Reservation is already ${r.status}` });

    const now = new Date();
    // Atomically transition active -> cancelled so concurrent cancels cannot double-restore stock.
    const cancelled = await Reservation.findOneAndUpdate(
      {
        _id: r._id,
        status: 'active',
        $or: [{ buyer_org_id: user }, { supplier_org_id: user }],
      },
      { $set: { status: 'cancelled', updated_at: now }, $unset: { active_key: 1 } },
      { new: true }
    );
    if (!cancelled) return res.status(409).json({ error: 'Reservation was already updated' });

    const request = r.request_id ? await Request.findById(r.request_id) : null;
    const part = await Part.findById(r.part_id);

    if (part) {
      // Deal reservations (offer_id) and direct bookings both decremented part.qty when reserved.
      if (r.reserved_qty != null && r.reserved_qty > 0 && !part.qty_unknown && part.qty != null &&
        (r.offer_id || !request)) {
        await releasePartStock(Part, Reservation, part._id, r.reserved_qty);
      } else if (part.status === 'reserved') {
        await releasePartStock(Part, Reservation, part._id, 0);
      }
    }

    if (request && request.status === 'reserved') {
      await Request.updateOne(
        { _id: request._id, status: 'reserved' },
        { $set: { status: 'pending', reserved_part_id: null, reserved_at: null } }
      );
    }

    if (r.offer_id) {
      await Offer.updateOne(
        { _id: r.offer_id, status: 'reserved' },
        { $set: { status: 'expired', updated_at: now } }
      );
    }

    const otherParty = String(r.buyer_org_id) === String(user) ? r.supplier_org_id : r.buyer_org_id;
    const requestName = request ? request.name : 'a request';
    if (otherParty) {
      await notify(otherParty, 'reservation_cancelled', {
        actorOrgId: user,
        title: `Reservation for "${requestName}" was cancelled`,
        message: part ? `${part.name} stock was released back to inventory.` : 'The hold was released.',
        requestId: r.request_id,
        offerId: r.offer_id,
        reservationId: r._id,
        dedupeKey: `reservation-cancelled:${r._id}`,
      });
    }

    res.json({ ok: true, reservation: withParties(cancelled) });
  } catch (err) {
    console.error('[reservations/cancel]', err);
    res.status(500).json({ error: 'Could not cancel the reservation.' });
  }
});

module.exports = { router };
