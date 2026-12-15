const express = require('express');
const Reservation = require('../models/Reservation');
const Request = require('../models/Request');
const Part = require('../models/Part');
const User = require('../models/User');
const { requireUser } = require('./auth');
const { notify } = require('../services/notify');

const router = express.Router();

function publicUser(u) {
  if (!u) return null;
  const p = u.toJSON ? u.toJSON() : u;
  return { id: p.id || String(p._id), phone: p.phone, org_name: p.org_name, org_type: p.org_type, city: p.city, area: p.area };
}

function withParties(r) {
  const p = r.toJSON ? r.toJSON() : r;
  return p;
}

async function loadParties(reservations) {
  const ids = [
    ...new Set(reservations.flatMap((r) => [r.buyer_org_id, r.supplier_org_id, r.holder_org_id]).filter(Boolean).map(String)),
  ];
  if (!ids.length) return {};
  const docs = await User.find({ _id: { $in: ids } }).lean();
  return Object.fromEntries(docs.map((u) => [String(u._id), u]));
}

async function loadPartNames(reservations) {
  const ids = [...new Set(reservations.map((r) => String(r.part_id)).filter(Boolean))];
  if (!ids.length) return {};
  const docs = await Part.find({ _id: { $in: ids } }).select('name part_no').lean();
  return Object.fromEntries(docs.map((p) => [String(p._id), p]));
}

// GET /api/reservations/mine — reservations this org is party to (as buyer, supplier, or legacy holder).
router.get('/mine', requireUser, async (req, res) => {
  try {
    const user = req.user._id;
    const statusFilter = req.query.status;
    const filter = { $or: [{ buyer_org_id: user }, { supplier_org_id: user }, { holder_org_id: user }] };
    if (statusFilter) filter.status = statusFilter;
    const limit = Math.min(parseInt(req.query.limit, 10) || 100, 500);
    const skip = Math.max(parseInt(req.query.skip, 10) || 0, 0);
    const reservations = await Reservation.find(filter).sort({ created_at: -1 }).skip(skip).limit(limit);
    const users = await loadParties(reservations);
    const partNames = await loadPartNames(reservations);
    const items = reservations.map((r) => {
      const part = partNames[String(r.part_id)];
      return {
        ...withParties(r),
        role: String(r.buyer_org_id) === String(user) ? 'buyer' : 'supplier',
        part_name: part ? part.name : '',
        part_no: part ? part.part_no || '' : '',
        buyer: r.buyer_org_id ? publicUser(users[String(r.buyer_org_id)]) : null,
        supplier: r.supplier_org_id ? publicUser(users[String(r.supplier_org_id)]) : null,
        holder: r.holder_org_id ? publicUser(users[String(r.holder_org_id)]) : null,
      };
    });
    res.json({ reservations: items });
  } catch (err) {
    console.error('[reservations/mine]', err);
    res.status(500).json({ error: 'Could not load reservations.' });
  }
});

// POST /api/reservations/:id/cancel — buyer cancels an active deal reservation; stock is restored.
router.post('/:id/cancel', requireUser, async (req, res) => {
  try {
    const user = req.user._id;
    const r = await Reservation.findById(req.params.id);
    if (!r) return res.status(404).json({ error: 'Reservation not found' });
    if (String(r.buyer_org_id) !== String(user) && String(r.supplier_org_id) !== String(user)) {
      return res.status(403).json({ error: 'Only the parties to this reservation can cancel it' });
    }
    if (r.status !== 'active') return res.status(409).json({ error: `Reservation is already ${r.status}` });

    const now = new Date();
    const request = await Request.findById(r.request_id);
    const part = await Part.findById(r.part_id);

    // Restore stock atomically. Only revert if the part is still reserved (a later state may have completed it).
    if (part && part.status === 'reserved') {
      const restored = await Part.findOneAndUpdate(
        { _id: part._id, status: 'reserved' },
        part.qty_unknown ? { $set: { status: 'available' } } : { $set: { status: 'available' }, $inc: { qty: r.reserved_qty || 0 } },
        { new: true }
      );
      if (restored) part.status = 'available';
    }

    r.status = 'cancelled';
    r.updated_at = now;
    await r.save();

    if (request && request.status === 'reserved') {
      request.status = 'pending';
      request.reserved_at = null;
      await request.save();
    }

    const otherParty = String(r.buyer_org_id) === String(user) ? r.supplier_org_id : r.buyer_org_id;
    const requestName = request ? request.name : 'a request';
    await notify(otherParty, 'reservation_cancelled', {
      actorOrgId: user,
      title: `Reservation for "${requestName}" was cancelled`,
      message: part ? `${part.name} stock was released back to inventory.` : 'The hold was released.',
      requestId: r.request_id,
      offerId: r.offer_id,
      reservationId: r._id,
      dedupeKey: `reservation-cancelled:${r._id}`,
    });

    res.json({ ok: true, reservation: withParties(r) });
  } catch (err) {
    console.error('[reservations/cancel]', err);
    res.status(500).json({ error: 'Could not cancel the reservation.' });
  }
});

module.exports = { router };
