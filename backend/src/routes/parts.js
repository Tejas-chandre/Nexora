const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const Part = require('../models/Part');
const User = require('../models/User');
const SearchLog = require('../models/SearchLog');
const { requireUser } = require('./auth');
const { haversineKm, scorePart, freshnessOf } = require('../utils');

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
    if (!IMAGE_TYPES.includes(file.mimetype)) return cb(new Error('Only image files allowed'));
    cb(null, true);
  },
});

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
    owner_name: ownerName || 'Unknown',
    freshness: f.label,
    photo: plain.photo || undefined,
  };
}

const router = express.Router();

router.post('/', upload.single('photo'), async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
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

router.get('/', async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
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

router.get('/nearby', async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  try {
    const SearchLog = require('../models/SearchLog');
    const query = String(req.query.q || '').trim().slice(0, 120);
    const qBrand = String(req.query.brand || '').trim().slice(0, 60);
    const radiusKm = Math.min(50, Number(req.query.radius_km) || 15);
    await SearchLog.create({ q: query, brand: qBrand, at: new Date() });

    const candidates = await Part.find({ status: { $ne: 'unavailable' } }).lean();
    const results = candidates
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

router.get('/:id', async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  try {
    const part = await Part.findById(req.params.id).lean();
    if (!part) return res.status(404).json({ error: 'Part not found' });
    const owner = await User.findById(part.owner_id).lean();
    res.json({ part: publicPart(part, owner ? owner.org_name : 'Unknown') });
  } catch (err) {
    console.error('[parts/get]', err);
    res.status(500).json({ error: 'Could not load the part.' });
  }
});

router.post('/:id/verify', async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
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

router.patch('/:id', async (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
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
    part.last_verified_at = new Date();
    await part.save();
    res.json({ ok: true, part: publicPart(part.toJSON(), user.org_name) });
  } catch (err) {
    console.error('[parts/patch]', err);
    res.status(500).json({ error: 'Could not update the part.' });
  }
});

module.exports = { router, requireUser };
