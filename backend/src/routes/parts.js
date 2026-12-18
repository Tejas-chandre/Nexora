const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const Part = require('../models/Part');
const User = require('../models/User');
const Reservation = require('../models/Reservation');
const SearchLog = require('../models/SearchLog');
const { requireUser } = require('./auth');
const { haversineKm, scorePart, freshnessOf } = require('../utils');
const { notify } = require('../services/notify');

// Matches RESERVE_LOCK_MS in offers.js / requests.js: a direct booking holds the part for 2 hours.
const RESERVE_LOCK_MS = 2 * 60 * 60 * 1000;

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      cb(null, `part_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`);
    },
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

function safePhoto(req) {
  const p = req.body.photo;
  if (!p || typeof p !== 'string') return null;
  const clean = path.basename(p.replace(/^\/uploads\//, ''));
  if (!clean || !IMAGE_TYPES.some((t) => clean.toLowerCase().endsWith(path.extname(t)))) return null;
  return `/uploads/${clean}`;
}

function publicPart(part, ownerName) {
  const plain = part.toJSON ? part.toJSON() : part;
  const f = freshnessOf(plain);
  return {
    ...plain,
    id: plain._id != null ? String(plain._id) : undefined,
    owner_name: ownerName || 'Unknown',
    freshness: f.label,
    photo: plain.photo || undefined,
  };
}

const router = express.Router();

router.post('/', requireUser, photoUpload, async (req, res) => {
  const user = req.user;
  try {
    const b = req.body || {};
    if (!String(b.name || '').trim()) return res.status(400).json({ error: 'name required' });
    const qtyUnknown = b.qty_unknown === true || b.qty_unknown === 'true';
    const qty = qtyUnknown ? null : Math.max(0, parseInt(b.qty, 10) || 0);
    if (!qtyUnknown && qty === 0 && !b.qty) {
      return res.status(400).json({ error: 'qty must be at least 1 or mark qty_unknown' });
    }
    const part = await Part.create({
      owner_id: user._id,
      name: String(b.name).trim().slice(0, 120),
      part_no: String(b.part_no || '').trim().toUpperCase().slice(0, 60),
      brand: String(b.brand || '').trim().slice(0, 60),
      qty,
      qty_unknown: qtyUnknown,
      call_to_confirm: qtyUnknown,
      condition: ['new', 'used_good', 'used_fair', 'reconditioned'].includes(b.condition) ? b.condition : 'used_good',
      photo: req.file ? `/uploads/${req.file.filename}` : safePhoto(req),
      lat: user.lat,
      lng: user.lng,
      last_verified_at: new Date(),
      status: 'available',
      created_at: new Date(),
    });
    res.status(201).json({ ok: true, part: publicPart(part, user.org_name) });
  } catch (err) {
    console.error('[parts/create]', err);
    res.status(500).json({ error: 'Could not add the part.' });
  }
});

router.get('/', requireUser, async (req, res) => {
  const user = req.user;
  try {
    const filter = user.role === 'admin' ? {} : { owner_id: user._id };
    const parts = await Part.find(filter).sort({ created_at: -1 }).lean();
    const ownerIds = [...new Set(parts.map((p) => String(p.owner_id)))];
    const owners = await User.find({ _id: { $in: ownerIds } }).lean();
    const nameById = Object.fromEntries(owners.map((u) => [String(u._id), u.org_name]));
    res.json({ parts: parts.map((p) => publicPart(p, nameById[String(p.owner_id)])) });
  } catch (err) {
    console.error('[parts/list]', err);
    res.status(500).json({ error: 'Could not load inventory.' });
  }
});

router.get('/nearby', requireUser, async (req, res) => {
  const user = req.user;
  try {
    const SearchLog = require('../models/SearchLog');
    const query = String(req.query.q || '').trim().slice(0, 120);
    const qBrand = String(req.query.brand || '').trim().slice(0, 60);
    const radiusKm = Math.min(50, Number(req.query.radius_km) || 15);
    await SearchLog.create({ q: query, brand: qBrand, at: new Date() });

    const candidates = await Part.find({ status: { $ne: 'unavailable' } }).lean();
    // Discover must only surface inventory owned by real, valid accounts:
    // drop orphaned parts (owner deleted) and parts of suspended accounts.
    const candOwnerIds = [...new Set(candidates.map((p) => String(p.owner_id)))];
    const validOwners = await User.find({ _id: { $in: candOwnerIds }, suspended: { $ne: true } }).lean();
    const validOwnerIds = new Set(validOwners.map((u) => String(u._id)));
    const results = candidates
      .filter((p) => validOwnerIds.has(String(p.owner_id)))
      .map((p) => {
        let distanceKm = null;
        if (user.lat != null && p.lat != null) {
          distanceKm = Math.round(haversineKm(user.lat, user.lng, p.lat, p.lng) * 10) / 10;
        }
        const score = scorePart(p, query, qBrand, user.lat, user.lng, radiusKm);
        return { part: p, score, distanceKm };
      })
      .filter((r) => r.score >= 35 || (user.role === 'admin' && r.score >= 0))
      .filter((r) => (r.distanceKm == null ? true : r.distanceKm <= radiusKm * 1.5))
      .sort((a, b) => b.score - a.score || (a.distanceKm ?? 999) - (b.distanceKm ?? 999))
      .slice(0, 25);

    const ownerIds = [...new Set(results.map((r) => String(r.part.owner_id)))];
    const owners = await User.find({ _id: { $in: ownerIds } }).lean();
    const nameById = Object.fromEntries(owners.map((u) => [String(u._id), u.org_name]));

    res.json({
      results: results.map((r) => ({
        ...publicPart(r.part, nameById[String(r.part.owner_id)]),
        score: r.score,
        distance_km: r.distanceKm,
      })),
      logged: true,
    });
  } catch (err) {
    console.error('[parts/nearby]', err);
    res.status(500).json({ error: 'Search failed.' });
  }
});

router.get('/:id', requireUser, async (req, res) => {
  const user = req.user;
  try {
    const part = await Part.findById(req.params.id).lean();
    if (!part) return res.status(404).json({ error: 'Part not found' });
    const owner = await User.findById(part.owner_id).lean();
    res.json({
      part: {
        ...publicPart(part, owner ? owner.org_name : 'Unknown'),
        owner_location: owner ? [owner.city, owner.area].filter(Boolean).join(', ') || null : null,
      },
    });
  } catch (err) {
    console.error('[parts/get]', err);
    res.status(500).json({ error: 'Could not load the part.' });
  }
});

// POST /api/parts/:id/book — direct reservation of a listed part (no request needed).
// Mirrors the atomic claim/rollback pattern of offers.js POST /:id/reserve.
router.post('/:id/book', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const part = await Part.findById(req.params.id);
    if (!part) return res.status(404).json({ error: 'Part not found' });
    if (String(part.owner_id) === String(user._id)) {
      return res.status(403).json({ error: 'You cannot book your own inventory' });
    }
    if (part.status !== 'available') return res.status(409).json({ error: 'Part is not available for booking' });

    const n = Math.trunc(Number(req.body.qty));
    if (!Number.isFinite(n) || n < 1) return res.status(400).json({ error: 'Quantity must be a whole number greater than 0' });
    const trackedQty = !part.qty_unknown && part.qty != null;
    if (trackedQty && part.qty < n) {
      return res.status(409).json({ error: 'Not enough available stock', requested_qty: n, available_qty: part.qty });
    }

    const rawPrice = req.body.agreed_price;
    let agreedPrice = null;
    if (rawPrice !== '' && rawPrice != null) {
      agreedPrice = Number(rawPrice);
      if (!Number.isFinite(agreedPrice) || agreedPrice < 0) {
        return res.status(400).json({ error: 'Price must be a non-negative number' });
      }
    }
    const deliveryMode = req.body.delivery_mode === 'delivery' ? 'delivery' : 'pickup';
    const deliveryLocation = String(req.body.delivery_location || '').trim().slice(0, 300);
    if (deliveryMode === 'delivery' && !deliveryLocation) {
      return res.status(400).json({ error: 'Delivery location is required for delivery' });
    }
    const notes = String(req.body.notes || '').trim().slice(0, 500);

    // Duplicate guard: one active direct reservation per (part, buyer).
    const dup = await Reservation.findOne({
      part_id: part._id,
      buyer_org_id: user._id,
      offer_id: null,
      status: 'active',
    }).lean();
    if (dup) return res.status(409).json({ error: 'You already have an active booking for this part' });

    const now = new Date();
    let claimed;
    if (!trackedQty) {
      claimed = await Part.findOneAndUpdate(
        { _id: part._id, status: 'available' },
        { $set: { status: 'reserved' } },
        { new: true }
      );
    } else {
      claimed = await Part.findOneAndUpdate(
        { _id: part._id, status: 'available', qty: { $gte: n } },
        { $inc: { qty: -n } },
        { new: true }
      );
      if (claimed && claimed.qty <= 0) {
        await Part.updateOne({ _id: part._id, qty: { $lte: 0 }, status: 'available' }, { $set: { status: 'reserved' } });
        claimed.status = 'reserved';
      }
    }
    if (!claimed) {
      return res.status(409).json({ error: 'Stock was just claimed or is insufficient' });
    }

    let reservation;
    try {
      reservation = await Reservation.create({
        request_id: null,
        part_id: part._id,
        holder_org_id: part.owner_id,
        code: crypto.randomBytes(3).toString('hex').toUpperCase(),
        status: 'active',
        buyer_org_id: user._id,
        supplier_org_id: part.owner_id,
        offer_id: null,
        reserved_qty: n,
        agreed_price: agreedPrice,
        delivery_mode: deliveryMode,
        delivery_location: deliveryMode === 'delivery' ? deliveryLocation : '',
        notes,
        created_at: now,
        updated_at: now,
        expires_at: new Date(now.getTime() + RESERVE_LOCK_MS),
      });
    } catch (createErr) {
      if (!trackedQty) {
        await Part.updateOne({ _id: part._id, status: 'reserved' }, { $set: { status: 'available' } });
      } else {
        await Part.updateOne({ _id: part._id }, { $inc: { qty: n } });
        await Part.updateOne({ _id: part._id, status: 'reserved', qty: { $gt: 0 } }, { $set: { status: 'available' } });
      }
      throw createErr;
    }

    const owner = await User.findById(part.owner_id).lean();
    const supplierName = owner ? owner.org_name : 'the supplier';
    const partLabel = `${part.name}${part.part_no ? ` (${part.part_no})` : ''}`;
    await notify(part.owner_id, 'reservation_created', {
      actorOrgId: user._id,
      title: `New booking for ${part.name}`.slice(0, 140),
      message: `${user.org_name || 'A buyer'} reserved ${partLabel} × ${n}${agreedPrice != null ? ` at ₹${agreedPrice}/unit` : ''}. Code ${reservation.code}`.slice(0, 500),
      reservationId: reservation._id,
      dedupeKey: `reservation-created:${reservation._id}:supplier`,
    });
    await notify(user._id, 'reservation_created', {
      actorOrgId: part.owner_id,
      title: `Booking confirmed for ${part.name}`.slice(0, 140),
      message: `${partLabel} × ${n} held at ${supplierName} — ${deliveryMode === 'delivery' ? 'delivery' : 'pickup'}. Code ${reservation.code}`.slice(0, 500),
      reservationId: reservation._id,
      dedupeKey: `reservation-created:${reservation._id}:buyer`,
    });

    const publicParty = (u) =>
      u ? {
        id: String(u._id),
        org_name: u.org_name,
        org_type: u.org_type,
        city: u.city,
        area: u.area,
        phone: u.contact_phone || u.phone,
      } : null;
    res.status(201).json({
      ok: true,
      reservation: {
        ...reservation.toJSON(),
        supplier: publicParty(owner),
        buyer: publicParty(user),
      },
      expires_in_minutes: 120,
    });
  } catch (err) {
    console.error('[parts/book]', err);
    res.status(500).json({ error: 'Could not book the part.' });
  }
});

router.post('/:id/verify', requireUser, async (req, res) => {
  const user = req.user;
  try {
    const part = await Part.findById(req.params.id);
    if (!part) return res.status(404).json({ error: 'Part not found' });
    if (String(part.owner_id) !== String(user._id) && user.role !== 'admin') {
      return res.status(403).json({ error: 'Not your listing' });
    }
    part.last_verified_at = new Date();
    if (user.role === 'admin' && req.body.status && ['available', 'unavailable'].includes(req.body.status)) {
      part.status = req.body.status;
    }
    await part.save();
    const owner = await User.findById(part.owner_id).lean();
    res.json({ ok: true, part: publicPart(part.toJSON(), owner ? owner.org_name : 'Unknown') });
  } catch (err) {
    console.error('[parts/verify]', err);
    res.status(500).json({ error: 'Could not verify the part.' });
  }
});

router.patch('/:id', requireUser, photoUpload, async (req, res) => {
  const user = req.user;
  try {
    const part = await Part.findById(req.params.id);
    if (!part || String(part.owner_id) !== String(user._id)) {
      return res.status(403).json({ error: 'Not your listing' });
    }
    const b = req.body || {};
    if (b.name != null) part.name = String(b.name).trim().slice(0, 120);
    if (b.part_no != null) part.part_no = String(b.part_no).trim().toUpperCase().slice(0, 60);
    if (b.brand != null) part.brand = String(b.brand).trim().slice(0, 60);
    if (b.qty != null && b.qty !== '') part.qty = Math.max(0, parseInt(b.qty, 10) || 0);
    if (b.qty_unknown != null) {
      part.qty_unknown = b.qty_unknown === true || b.qty_unknown === 'true';
      part.call_to_confirm = part.qty_unknown;
    }
    if (b.condition != null && ['new', 'used_good', 'used_fair', 'reconditioned'].includes(b.condition)) {
      part.condition = b.condition;
    }
    if (b.status != null && ['available', 'reserved', 'unavailable'].includes(b.status)) {
      part.status = b.status;
    }
    if (req.file) {
      const prev = part.photo;
      part.photo = `/uploads/${req.file.filename}`;
      if (prev && prev !== part.photo) {
        try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(prev))); } catch { /* file already gone */ }
      }
    } else if (b.photo !== undefined) {
      if (b.photo === '' || b.photo === null || b.photo === 'remove') {
        if (part.photo) {
          try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(part.photo))); } catch { /* file already gone */ }
          part.set('photo', undefined, { strict: false });
        }
      } else {
        const safe = safePhoto(req);
        if (safe !== null && safe !== part.photo) {
          const prev = part.photo;
          part.photo = safe;
          if (prev) {
            try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(prev))); } catch { /* file already gone */ }
          }
        }
      }
    }
    part.last_verified_at = new Date();
    await part.save();
    res.json({ ok: true, part: publicPart(part.toJSON(), user.org_name) });
  } catch (err) {
    console.error('[parts/patch]', err);
    res.status(500).json({ error: 'Could not update the part.' });
  }
});

router.delete('/:id', requireUser, async (req, res) => {
  const user = req.user;
  try {
    const part = await Part.findById(req.params.id);
    if (!part || String(part.owner_id) !== String(user._id)) {
      return res.status(403).json({ error: 'Not your listing' });
    }
    const Reservation = require('../models/Reservation');
    const active = await Reservation.findOne({ part_id: part._id, status: 'active' }).lean();
    if (active) return res.status(409).json({ error: 'This part has an active reservation. Cancel it before deleting.' });
    await part.deleteOne();
    if (part.photo) {
      try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(part.photo))); } catch { /* file already gone */ }
    }
    res.json({ ok: true, deleted: part._id });
  } catch (err) {
    console.error('[parts/delete]', err);
    res.status(500).json({ error: 'Could not delete the part.' });
  }
});

module.exports = { router, requireUser };
