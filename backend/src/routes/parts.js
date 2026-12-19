const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const Part = require('../models/Part');
const User = require('../models/User');
const Reservation = require('../models/Reservation');
const PurchaseOrder = require('../models/PurchaseOrder');
const SearchLog = require('../models/SearchLog');
const { requireUser } = require('./auth');
const { scorePart, freshnessOf } = require('../utils');
const { notify } = require('../services/notify');
const {
  coordinatesFromPoint,
  compareNearest,
  distanceKmFromPoint,
  geoPoint,
  nextRadiusWithResults,
  SEARCH_RADII_KM,
  withoutExactCoordinates,
} = require('../services/location');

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

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function publicPart(part, ownerName) {
  const plain = part.toJSON ? part.toJSON() : part;
  const publicFields = withoutExactCoordinates(plain);
  const f = freshnessOf(plain);
  return {
    ...publicFields,
    id: publicFields._id != null ? String(publicFields._id) : undefined,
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
    if (b.qty_unknown != null && !['true', 'false', true, false].includes(b.qty_unknown)) {
      return res.status(400).json({ error: 'qty_unknown must be true or false' });
    }
    const qtyUnknown = b.qty_unknown === true || b.qty_unknown === 'true';
    const qty = qtyUnknown ? null : Number(b.qty);
    if (!qtyUnknown && (!Number.isInteger(qty) || qty < 1)) {
      return res.status(400).json({ error: 'qty must be at least 1 or mark qty_unknown' });
    }
    const rawPrice = b.price == null || b.price === '' ? null : Number(b.price);
    if (rawPrice != null && (!Number.isFinite(rawPrice) || rawPrice < 0)) {
      return res.status(400).json({ error: 'price must be a non-negative number' });
    }
    if (b.is_public != null && !['true', 'false', true, false].includes(b.is_public)) {
      return res.status(400).json({ error: 'is_public must be true or false' });
    }
    const part = await Part.create({
      owner_id: user._id,
      name: String(b.name).trim().slice(0, 120),
      part_no: String(b.part_no || '').trim().toUpperCase().slice(0, 60),
      brand: String(b.brand || '').trim().slice(0, 60),
      compatibility: String(b.compatibility || '').trim().slice(0, 240),
      description: String(b.description || '').trim().slice(0, 1000),
      category: String(b.category || '').trim().slice(0, 80),
      price: rawPrice,
      is_public: b.is_public == null ? true : b.is_public === true || b.is_public === 'true',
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
    const query = String(req.query.q || '').trim().slice(0, 120);
    const qBrand = String(req.query.brand || '').trim().slice(0, 60);
    const category = String(req.query.category || '').trim().slice(0, 80).toLowerCase();
    const rawRadius = req.query.radius_km == null || req.query.radius_km === ''
      ? 25
      : Number(req.query.radius_km);
    if (!SEARCH_RADII_KM.includes(rawRadius)) {
      return res.status(400).json({ error: `radius_km must be one of ${SEARCH_RADII_KM.join(', ')}.` });
    }
    const radiusKm = rawRadius;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(50, Math.max(1, parseInt(req.query.page_size, 10) || 12));
    const sort = ['nearest', 'relevance', 'recent', 'price_asc', 'price_desc', 'name_asc'].includes(req.query.sort)
      ? req.query.sort
      : 'nearest';

    let searchPoint = coordinatesFromPoint(user.profileLocation?.point);
    if (!searchPoint && Number.isFinite(user.lat) && Number.isFinite(user.lng)) {
      searchPoint = { latitude: user.lat, longitude: user.lng };
    }
    if (!searchPoint) {
      return res.status(409).json({
        error: 'Save your profile location before searching nearby parts.',
        code: 'PROFILE_LOCATION_REQUIRED',
      });
    }
    const buyerPoint = geoPoint(searchPoint.latitude, searchPoint.longitude);
    await SearchLog.create({ q: query, brand: qBrand, at: new Date() });

    const inventoryFilter = {
      status: 'available',
      is_public: { $ne: false },
      owner_id: { $ne: user._id },
      $or: [{ qty_unknown: true }, { qty: { $gt: 0 } }, { qty: null }],
    };
    if (query) {
      const queryRegex = new RegExp(escapeRegex(query), 'i');
      inventoryFilter.$and = [{
        $or: ['name', 'part_no', 'category', 'compatibility', 'brand', 'description']
          .map((field) => ({ [field]: queryRegex })),
      }];
    }
    if (qBrand) inventoryFilter.brand = new RegExp(escapeRegex(qBrand), 'i');
    if (category) inventoryFilter.category = new RegExp(`^${escapeRegex(category)}$`, 'i');

    const candidates = await Part.find(inventoryFilter).lean();
    const candidateOwnerIds = [...new Set(candidates.map((part) => String(part.owner_id)))];
    const ownerFilter = { _id: { $in: candidateOwnerIds }, suspended: { $ne: true } };
    const [nearbyOwners, legacyOwners] = candidateOwnerIds.length
      ? await Promise.all([
          User.find({
            ...ownerFilter,
            'businessLocation.point': {
              $nearSphere: {
                $geometry: buyerPoint,
                $maxDistance: 100000,
              },
            },
          }).select('_id org_name org_type city area state businessLocation').lean(),
          User.find({
            ...ownerFilter,
            'businessLocation.point': { $exists: false },
            lat: { $type: 'number' },
            lng: { $type: 'number' },
          }).select('_id org_name org_type city area state lat lng businessLocation').lean(),
        ])
      : [[], []];

    const sellersById = new Map();
    for (const seller of nearbyOwners) sellersById.set(String(seller._id), seller);
    for (const seller of legacyOwners) sellersById.set(String(seller._id), seller);

    const candidatesBySeller = new Map();
    for (const part of candidates) {
      const ownerId = String(part.owner_id);
      if (!sellersById.has(ownerId)) continue;
      const ownerParts = candidatesBySeller.get(ownerId) || [];
      ownerParts.push(part);
      candidatesBySeller.set(ownerId, ownerParts);
    }

    const ranked = [];
    for (const [ownerId, parts] of candidatesBySeller) {
      const seller = sellersById.get(ownerId);
      const sellerPoint = seller.businessLocation?.point ||
        (Number.isFinite(seller.lat) && Number.isFinite(seller.lng)
          ? { type: 'Point', coordinates: [seller.lng, seller.lat] }
          : null);
      const exactDistance = distanceKmFromPoint(
        searchPoint.latitude,
        searchPoint.longitude,
        sellerPoint
      );
      if (exactDistance == null || exactDistance > 100) continue;

      for (const part of parts) {
        const score = scorePart(part, query, qBrand, searchPoint.latitude, searchPoint.longitude, radiusKm);
        ranked.push({ part, seller, score, exactDistance });
      }
    }

    const categories = [...new Set(candidates
      .filter((part) => sellersById.has(String(part.owner_id)))
      .map((part) => String(part.category || '').trim())
      .filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));

    const filtered = ranked.filter((result) => result.exactDistance <= radiusKm);
    filtered.sort((a, b) => {
      if (sort === 'nearest') return compareNearest(a, b);
      if (sort === 'price_asc') return (a.part.price ?? Number.MAX_VALUE) - (b.part.price ?? Number.MAX_VALUE);
      if (sort === 'price_desc') return (b.part.price ?? -1) - (a.part.price ?? -1);
      if (sort === 'name_asc') return String(a.part.name).localeCompare(String(b.part.name));
      if (sort === 'recent') return new Date(b.part.created_at) - new Date(a.part.created_at);
      return b.score - a.score || a.exactDistance - b.exactDistance;
    });

    const total = filtered.length;
    const results = filtered.slice((page - 1) * pageSize, page * pageSize);

    res.json({
      results: results.map((r) => ({
        ...publicPart(r.part, r.seller.org_name),
        seller: r.seller
          ? {
              id: String(r.seller._id),
              org_name: r.seller.org_name,
              org_type: r.seller.org_type,
              city: r.seller.businessLocation?.city || r.seller.city || '',
              state: r.seller.businessLocation?.state || r.seller.state || '',
            }
          : null,
        score: r.score,
        distance_km: Math.round(r.exactDistance * 10) / 10,
      })),
      categories,
      page,
      page_size: pageSize,
      total,
      pages: Math.ceil(total / pageSize),
      expand_radius_km: nextRadiusWithResults(ranked.map((result) => ({
        distanceKm: result.exactDistance,
      })), radiusKm),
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
    const ownerAccess = String(part.owner_id) === String(user._id) || user.role === 'admin';
    if (!ownerAccess && (part.is_public === false || part.status !== 'available')) {
      return res.status(404).json({ error: 'Part not found' });
    }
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

// POST /api/parts/:id/book — create a seller-approval reservation request.
router.post('/:id/book', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const part = await Part.findById(req.params.id);
    if (!part) return res.status(404).json({ error: 'Part not found' });
    if (String(part.owner_id) === String(user._id)) {
      return res.status(403).json({ error: 'You cannot book your own inventory' });
    }
    if (part.is_public === false) return res.status(404).json({ error: 'Part not found' });
    if (part.status !== 'available') return res.status(409).json({ error: 'Part is not available for booking' });

    const n = Number(req.body.qty);
    if (!Number.isInteger(n) || n < 1) return res.status(400).json({ error: 'Quantity must be a whole number greater than 0' });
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
      status: { $in: ['pending', 'active'] },
    }).lean();
    if (dup) return res.status(409).json({ error: 'You already have an active booking for this part' });

    const now = new Date();
    let reservation;
    try {
      reservation = await Reservation.create({
        request_id: null,
        part_id: part._id,
        holder_org_id: part.owner_id,
        code: '',
        status: 'pending',
        buyer_org_id: user._id,
        supplier_org_id: part.owner_id,
        offer_id: null,
        active_key: `${part._id}:${user._id}`,
        reserved_qty: n,
        agreed_price: agreedPrice == null ? part.price : agreedPrice,
        delivery_mode: deliveryMode,
        delivery_location: deliveryMode === 'delivery' ? deliveryLocation : '',
        notes,
        created_at: now,
        updated_at: now,
        expires_at: new Date(now.getTime() + 48 * 60 * 60 * 1000),
      });
    } catch (createErr) {
      if (createErr.code === 11000) {
        return res.status(409).json({ error: 'You already have an active booking for this part' });
      }
      throw createErr;
    }

    const owner = await User.findById(part.owner_id).lean();
    const partLabel = `${part.name}${part.part_no ? ` (${part.part_no})` : ''}`;
    await notify(part.owner_id, 'reservation_created', {
      actorOrgId: user._id,
      title: `Reservation request for ${part.name}`.slice(0, 140),
      message: `${user.org_name || 'A buyer'} requested ${partLabel} × ${n}${reservation.agreed_price != null ? ` at ₹${reservation.agreed_price}/unit` : ''}. Approve or reject it in Reservations.`.slice(0, 500),
      reservationId: reservation._id,
      dedupeKey: `reservation-created:${reservation._id}:supplier`,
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
    const publicReservation = reservation.toJSON();
    delete publicReservation.active_key;
    res.status(201).json({
      ok: true,
      reservation: {
        ...publicReservation,
        supplier: publicParty(owner),
        buyer: publicParty(user),
      },
      expires_in_hours: 48,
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
    if (b.qty != null && b.qty !== '' && (!Number.isInteger(Number(b.qty)) || Number(b.qty) < 0)) {
      return res.status(400).json({ error: 'qty must be a non-negative whole number' });
    }
    if (b.qty_unknown != null && !['true', 'false', true, false].includes(b.qty_unknown)) {
      return res.status(400).json({ error: 'qty_unknown must be true or false' });
    }
    const nextQtyUnknown = b.qty_unknown == null
      ? part.qty_unknown
      : b.qty_unknown === true || b.qty_unknown === 'true';
    if (!nextQtyUnknown && (part.qty_unknown || part.qty == null) && (b.qty == null || b.qty === '')) {
      return res.status(400).json({ error: 'Set a quantity before marking stock as known' });
    }
    const quantityChanged =
      (b.qty != null && b.qty !== '' && Number(b.qty) !== part.qty) ||
      nextQtyUnknown !== part.qty_unknown;
    if (quantityChanged) {
      const [activeReservation, confirmedOrder] = await Promise.all([
        Reservation.findOne({ part_id: part._id, status: 'active' }).lean(),
        PurchaseOrder.findOne({ part_id: part._id, status: 'confirmed' }).lean(),
      ]);
      if (activeReservation || confirmedOrder) {
        return res.status(409).json({ error: 'Quantity cannot be changed while approved reservations or orders are active.' });
      }
    }

    if (b.name != null) part.name = String(b.name).trim().slice(0, 120);
    if (b.part_no != null) part.part_no = String(b.part_no).trim().toUpperCase().slice(0, 60);
    if (b.brand != null) part.brand = String(b.brand).trim().slice(0, 60);
    if (b.compatibility != null) part.compatibility = String(b.compatibility).trim().slice(0, 240);
    if (b.description != null) part.description = String(b.description).trim().slice(0, 1000);
    if (b.category != null) part.category = String(b.category).trim().slice(0, 80);
    if (b.qty != null && b.qty !== '') {
      const quantity = Number(b.qty);
      part.qty = quantity;
    }
    if (b.qty_unknown != null) {
      part.qty_unknown = b.qty_unknown === true || b.qty_unknown === 'true';
      part.call_to_confirm = part.qty_unknown;
      if (part.qty_unknown) part.qty = null;
    }
    if (b.price != null) {
      const price = b.price === '' ? null : Number(b.price);
      if (price != null && (!Number.isFinite(price) || price < 0)) {
        return res.status(400).json({ error: 'price must be a non-negative number' });
      }
      part.price = price;
    }
    if (b.is_public != null) {
      if (!['true', 'false', true, false].includes(b.is_public)) {
        return res.status(400).json({ error: 'is_public must be true or false' });
      }
      part.is_public = b.is_public === true || b.is_public === 'true';
    }
    if (b.condition != null && ['new', 'used_good', 'used_fair', 'reconditioned'].includes(b.condition)) {
      part.condition = b.condition;
    }
    if (b.status != null && ['available', 'reserved', 'unavailable'].includes(b.status)) {
      part.status = b.status;
    }
    if (!part.qty_unknown && part.qty === 0) part.status = 'unavailable';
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
    const [activeReservation, activeOrder] = await Promise.all([
      Reservation.findOne({ part_id: part._id, status: { $in: ['pending', 'active'] } }).lean(),
      PurchaseOrder.findOne({ part_id: part._id, status: { $in: ['pending', 'confirmed'] } }).lean(),
    ]);
    if (activeReservation || activeOrder) {
      return res.status(409).json({ error: 'This listing has a pending or approved marketplace request. Resolve it before deleting.' });
    }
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
