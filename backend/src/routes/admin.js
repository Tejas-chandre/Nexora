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
        approvalStatus: u.approvalStatus || 'pending',
        approvalNote: u.approvalNote || null,
        parts: countById[String(u._id)] || 0,
      })),
    });
  } catch (err) {
    console.error('[admin/users]', err);
    res.status(500).json({ error: 'Could not load users.' });
  }
});

router.post('/users/:id/approve', requireUser, requireAdmin, async (req, res) => {
  try {
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.role === 'admin') return res.status(400).json({ error: 'Cannot approve an admin account' });
    target.approvalStatus = 'approved';
    target.approvalNote = null;
    target.approved_at = new Date();
    await target.save();
    res.json({ ok: true, user: { id: String(target._id), approvalStatus: 'approved' } });
  } catch (err) {
    console.error('[admin/approve]', err);
    res.status(500).json({ error: 'Could not approve the organisation.' });
  }
});

router.post('/users/:id/reject', requireUser, requireAdmin, async (req, res) => {
  try {
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.role === 'admin') return res.status(400).json({ error: 'Cannot reject an admin account' });
    target.approvalStatus = 'rejected';
    target.approvalNote = String(req.body.note || '').trim().slice(0, 300) || null;
    await target.save();
    res.json({ ok: true, user: { id: String(target._id), approvalStatus: 'rejected' } });
  } catch (err) {
    console.error('[admin/reject]', err);
    res.status(500).json({ error: 'Could not reject the organisation.' });
  }
});

module.exports = { router };
