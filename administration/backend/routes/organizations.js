const express = require('express');
const router = express.Router();
const { auth, requireAdmin } = require('../middleware/auth');
const User = require('../models/User');
const Part = require('../models/Part');
const Request = require('../models/Request');

router.get('/', auth, requireAdmin, async (req, res) => {
  try {
    const users = await User.find({ role: 'user' }).sort({ created_at: -1 }).lean();

    const partsByOwner = await Part.aggregate([
      { $match: { status: 'available' } },
      { $group: { _id: '$owner_id', count: { $sum: 1 } } },
    ]);
    const countById = Object.fromEntries(partsByOwner.map((p) => [String(p._id), p.count]));

    // Admin count per organization (users with role='admin' for each org)
    const adminCounts = await User.aggregate([
      { $match: { role: 'admin' } },
      { $group: { _id: '$org_id', count: { $sum: 1 } } },
    ]);
    const adminCountByOrg = Object.fromEntries(adminCounts.map((a) => [String(a._id), a.count]));

    res.json({
      organizations: users.map((u) => ({
        id: String(u._id),
        org_name: u.org_name || 'Unnamed Organization',
        email: u.email,
        org_type: u.org_type,
        status: u.email_verified ? 'Active' : 'Pending',
        adminCount: adminCountByOrg[String(u._id)] || 1,
        availableParts: countById[String(u._id)] || 0,
        email_verified: u.email_verified,
        createdAt: u.created_at,
      })),
    });
  } catch (err) {
    console.error('[admin/organizations]', err);
    res.status(500).json({ message: 'Could not load organizations.' });
  }
});

module.exports = router;