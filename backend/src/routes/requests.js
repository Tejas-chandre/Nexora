const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const path = require('path');
const Request = require('../models/Request');
const Reservation = require('../models/Reservation');
const Rating = require('../models/Rating');
const Part = require('../models/Part');
const User = require('../models/User');
const { requireUser } = require('./auth');
const { norm, haversineKm } = require('../utils');

const router = express.Router();
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, '..', '..', 'uploads')),
    filename: (req, file, cb) => cb(null, `req_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.jpg`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!IMAGE_TYPES.includes(file.mimetype)) return cb(new Error('Only image files allowed'));
    cb(null, true);
  },
});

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
  return {
    ...plain,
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
    res.json({ requests: list.map((r) => ({ ...publicReq(r), mine: true, org: publicUser(users[String(r.org_id)]) })) });
  } catch (err) {
    console.error('[requests/mine]', err);
    res.status(500).json({ error: 'Could not load your requests.' });
  }
});

router.post('/', requireUser, upload.single('photo'), async (req, res) => {
  try {
    const b = req.body || {};
    if (!String(b.name || '').trim()) return res.status(400).json({ error: 'name required' });
    const now = new Date();
    const r = await Request.create({
      org_id: req.user._id,
      photo: req.file ? `/uploads/${req.file.filename}` : null,
      name: String(b.name).trim().slice(0, 120),
      part_no: String(b.part_no || '').trim().toUpperCase().slice(0, 60),
      brand: String(b.brand || '').trim().slice(0, 60),
      urgency: ['critical', 'high', 'normal'].includes(b.urgency) ? b.urgency : 'normal',
      description: String(b.description || '').trim().slice(0, 500),
      deadline_hours: Math.min(72, Math.max(1, parseInt(b.deadline_hours, 10) || 4)),
      status: 'pending',
      created_at: now,
      found_at: null,
    });
    res.status(201).json({ ok: true, request: { ...publicReq(r), org: publicUser(req.user) } });
  } catch (err) {
    console.error('[requests/create]', err);
    res.status(500).json({ error: 'Could not create the request.' });
  }
});

router.get('/broadcasts', requireUser, async (req, res) => {
  try {
    const user = req.user;
    const radiusKm = Math.min(50, Number(req.query.radius_km) || 20);
    const open = await Request.find({ status: 'pending', org_id: { $ne: user._id } }).lean();
    const myParts = await Part.find({ owner_id: user._id, status: 'available' }).lean();
    const myNorm = myParts.map((p) => ({ pno: norm(p.part_no), pnm: norm(p.name) }));
    const orgIds = [...new Set(open.map((r) => String(r.org_id)))];
    const users = await usersByIds(orgIds);
    const feeds = open
      .map((r) => {
        const owner = users[String(r.org_id)];
        let distanceKm = null;
        if (user.lat != null && owner && owner.lat != null) {
          distanceKm = Math.round(haversineKm(user.lat, user.lng, owner.lat, owner.lng) * 10) / 10;
        }
        let matchCount = 0;
        if (myNorm.length) {
          const rn = norm(r.name);
          const rpn = norm(r.part_no);
          for (const m of myNorm) {
            const hit =
              (rpn && m.pno && (m.pno.includes(rpn) || rpn.includes(m.pno))) ||
              (rn && m.pnm && (m.pnm.includes(rn) || rn.includes(m.pnm))) ||
              (rn && m.pnm && m.pnm.split(' ').filter((w) => w.length > 3).some((w) => rn.includes(w)));
            if (hit) matchCount++;
          }
        }
        const inRadius = distanceKm == null || distanceKm <= radiusKm;
        return { ...publicReq(r), org: publicUser(owner), distance_km: distanceKm, in_radius: inRadius, matching_parts: matchCount };
      })
      .filter((f) => f.in_radius)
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
    const isHolder = active && String(active.holder_org_id) === String(req.user._id);
    const party = req.user.role === 'admin' || String(r.org_id) === String(req.user._id) || isHolder;
    const users = await usersByIds([String(r.org_id), active ? String(active.holder_org_id) : null]);
    let out = {
      ...publicReq(r),
      org: publicUser(users[String(r.org_id)]),
      reservation:
        party && active
          ? { ...active, holder: publicUserFull(users[String(active.holder_org_id)]), seeker: publicUserFull(users[String(r.org_id)]) }
          : null,
    };
    if (party) {
      out.full_org = publicUserFull(users[String(r.org_id)]);
      out.holder = active ? publicUserFull(users[String(active.holder_org_id)]) : null;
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
    const existing = await activeReservationForPart(part._id);
    if (existing) return res.status(409).json({ error: 'This part was just reserved by someone else' });
    const openReqForPart = await Request.findOne({
      reserved_part_id: part._id,
      status: { $nin: ['closed', 'picked_up'] },
    });
    if (openReqForPart) return res.status(409).json({ error: 'Part is already reserved for another request' });

    const now = new Date();
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    const reservation = await Reservation.create({
      request_id: request._id,
      part_id: part._id,
      holder_org_id: user._id,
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
    part.status = 'reserved';
    await part.save();

    res.status(201).json({
      ok: true,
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
    const reservation = await Reservation.findOne({ request_id: request._id, status: 'active' });
    if (req.user.role !== 'admin' && (!reservation || String(reservation.holder_org_id) !== String(req.user._id))) {
      return res.status(403).json({ error: 'Only the holding org or admin can mark pickup' });
    }
    if (reservation) {
      reservation.status = 'picked_up';
      await reservation.save();
    }
    request.status = 'picked_up';
    request.picked_up_at = new Date();
    await request.save();
    if (request.reserved_part_id) {
      await Part.updateOne({ _id: request.reserved_part_id }, { status: 'unavailable' });
    }
    const fresh = await Request.findById(request._id).lean();
    const org = await User.findById(fresh.org_id).lean();
    res.json({ ok: true, request: { ...publicReq(fresh), org: publicUser(org) } });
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
