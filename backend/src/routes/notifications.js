const express = require('express');
const Notification = require('../models/Notification');
const { requireUser } = require('./auth');

const router = express.Router();

function publicNotif(n) {
  const p = n.toJSON ? n.toJSON() : n;
  const { recipient_org_id, _id, ...rest } = p;
  return { id: p.id || String(_id), ...rest };
}

// GET /api/notifications — list this org's notifications, newest first, paginated.
router.get('/', requireUser, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
    const skip = Math.max(parseInt(req.query.skip, 10) || 0, 0);
    const filter = { recipient_org_id: req.user._id };
    if (req.query.unread === 'true') filter.read = false;
    const [items, total] = await Promise.all([
      Notification.find(filter).sort({ created_at: -1 }).skip(skip).limit(limit).lean(),
      Notification.countDocuments(filter),
    ]);
    res.json({ notifications: items.map(publicNotif), total, limit, skip });
  } catch (err) {
    console.error('[notifications/list]', err);
    res.status(500).json({ error: 'Could not load notifications.' });
  }
});

// GET /api/notifications/unread-count — badge count.
router.get('/unread-count', requireUser, async (req, res) => {
  try {
    const count = await Notification.countDocuments({ recipient_org_id: req.user._id, read: false });
    res.json({ count });
  } catch (err) {
    console.error('[notifications/unread-count]', err);
    res.status(500).json({ error: 'Could not load unread count.' });
  }
});

// POST /api/notifications/read-all — mark this org's notifications read.
router.post('/read-all', requireUser, async (req, res) => {
  try {
    const result = await Notification.updateMany(
      { recipient_org_id: req.user._id, read: false },
      { $set: { read: true } }
    );
    res.json({ ok: true, marked: result.modifiedCount || result.nModified });
  } catch (err) {
    console.error('[notifications/read-all]', err);
    res.status(500).json({ error: 'Could not mark all as read.' });
  }
});

// POST /api/notifications/:id/read — mark a single notification read.
router.post('/:id/read', requireUser, async (req, res) => {
  try {
    const n = await Notification.findOne({ _id: req.params.id, recipient_org_id: req.user._id });
    if (!n) return res.status(404).json({ error: 'Notification not found' });
    n.read = true;
    await n.save();
    res.json({ ok: true, notification: publicNotif(n) });
  } catch (err) {
    console.error('[notifications/read]', err);
    res.status(500).json({ error: 'Could not mark as read.' });
  }
});

module.exports = { router };
