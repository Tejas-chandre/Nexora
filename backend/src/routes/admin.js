const express = require('express');
const User = require('../models/User');
const Part = require('../models/Part');
const Request = require('../models/Request');
const SearchLog = require('../models/SearchLog');
const { requireUser, requireAdmin } = require('./auth');
const { daysSince } = require('../utils');

const router = express.Router();

router.get('/summary', requireUser, requireAdmin, async (req, res) => {
  try {
    const openRequests = await Request.countDocuments({ status: { $in: ['pending', 'reserved'] } });
    const found = await Request.find({ found_at: { $ne: null } }, { created_at: 1, found_at: 1 }).lean();
    const avgMs = found.length
      ? found.reduce((sum, r) => sum + (new Date(r.found_at) - new Date(r.created_at)), 0) / found.length
      : 0;

    const searches = await SearchLog.find({ q: { $ne: null, $ne: '' } }, { q: 1 }).lean();
    const termCount = {};
    for (const s of searches) {
      const q = (s.q || '').trim();
      if (q) termCount[q] = (termCount[q] || 0) + 1;
    }
    const topTerms = Object.entries(termCount)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([term, count]) => ({ term, count }));

    const byOrg = await Part.aggregate([
      { $match: { status: 'available' } },
      { $group: { _id: '$owner_id', available_parts: { $sum: 1 } } },
      { $sort: { available_parts: -1 } },
    ]);
    const orgIds = byOrg.map((o) => o._id);
    const owners = orgIds.length ? await User.find({ _id: { $in: orgIds } }).lean() : [];
    const nameById = Object.fromEntries(owners.map((u) => [String(u._id), u.org_name]));
    const orgsByInventory = byOrg.map((o) => ({
      org_id: String(o._id),
      org_name: nameById[String(o._id)] || 'Unknown',
      available_parts: o.available_parts,
    }));

    const stale = await Part.find({ status: 'available' }, { last_verified_at: 1 }).lean();
    const unverified = stale.filter((p) => daysSince(p.last_verified_at) > 30).length;

    const [usersCount, availableParts, pending, reserved, pickedUp, closed] = await Promise.all([
      User.countDocuments({}),
      Part.countDocuments({ status: 'available' }),
      Request.countDocuments({ status: 'pending' }),
      Request.countDocuments({ status: 'reserved' }),
      Request.countDocuments({ status: 'picked_up' }),
      Request.countDocuments({ status: 'closed' }),
    ]);

    res.json({
      users: usersCount,
      available_parts: availableParts,
      open_requests: openRequests,
      pending,
      reserved,
      picked_up: pickedUp,
      closed,
      avg_time_to_found_min: Math.round(avgMs / 60000),
      unverified_parts_30d: unverified,
      top_searched_terms: topTerms,
      orgs_by_inventory: orgsByInventory,
    });
  } catch (err) {
    console.error('[admin/summary]', err);
    res.status(500).json({ error: 'Could not load summary.' });
  }
});

router.get('/users', requireUser, requireAdmin, async (req, res) => {
  try {
    const users = await User.find({}).sort({ created_at: -1 }).lean();
    const partsByOwner = await Part.aggregate([{ $group: { _id: '$owner_id', count: { $sum: 1 } } }]);
    const countById = Object.fromEntries(partsByOwner.map((p) => [String(p._id), p.count]));
    res.json({
      users: users.map((u) => ({
        id: String(u._id),
        email: u.email,
        phone: u.phone,
        org_name: u.org_name,
        org_type: u.org_type,
        city: u.city,
        area: u.area,
        role: u.role,
        email_verified: u.email_verified,
        onboarded: u.onboarded,
        suspended: !!u.suspended,
        parts: countById[String(u._id)] || 0,
      })),
    });
  } catch (err) {
    console.error('[admin/users]', err);
    res.status(500).json({ error: 'Could not load users.' });
  }
});


router.post('/users/:id/suspend', requireUser, requireAdmin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'Organisation not found.' });
    user.suspended = true;
    await user.save();
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/suspend]', err);
    res.status(500).json({ error: 'Could not suspend organisation.' });
  }
});

router.post('/users/:id/reactivate', requireUser, requireAdmin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'Organisation not found.' });
    user.suspended = false;
    await user.save();
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/reactivate]', err);
    res.status(500).json({ error: 'Could not reactivate organisation.' });
  }
});

module.exports = { router };
