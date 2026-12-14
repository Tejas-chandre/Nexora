const express = require('express');
const router = express.Router();
const { auth, requireAdmin } = require('../middleware/auth');
const User = require('../models/User');
const Part = require('../models/Part');
const Request = require('../models/Request');

router.get('/', auth, requireAdmin, async (req, res) => {
  try {
    const [
      totalOrganizations,
      totalParts,
      availableParts,
      pendingRequests,
      reservedRequests,
      pickedUpRequests,
      closedRequests,
      verifiedOrgs,
      unverifiedOrgs,
    ] = await Promise.all([
      User.countDocuments({ role: 'user' }),
      Part.countDocuments({}),
      Part.countDocuments({ status: 'available' }),
      Request.countDocuments({ status: 'pending' }),
      Request.countDocuments({ status: 'reserved' }),
      Request.countDocuments({ status: 'picked_up' }),
      Request.countDocuments({ status: 'closed' }),
      User.countDocuments({ role: 'user', email_verified: true }),
      User.countDocuments({ role: 'user', email_verified: false }),
    ]);

    const openRequests = pendingRequests + reservedRequests;

    // Parts by condition
    const partsByCondition = await Part.aggregate([
      { $group: { _id: '$condition', count: { $sum: 1 } } },
    ]);

    // Requests by urgency
    const requestsByUrgency = await Request.aggregate([
      { $match: { status: { $in: ['pending', 'reserved'] } } },
      { $group: { _id: '$urgency', count: { $sum: 1 } } },
    ]);

    // Organizations by type
    const orgsByType = await User.aggregate([
      { $match: { role: 'user' } },
      { $group: { _id: '$org_type', count: { $sum: 1 } } },
    ]);

    // Recent activity
    const recentRequests = await Request.find({})
      .sort({ created_at: -1 })
      .limit(5)
      .populate('org_id', 'org_name org_type email')
      .lean();

    const recentParts = await Part.find({})
      .sort({ created_at: -1 })
      .limit(5)
      .populate('owner_id', 'org_name org_type email')
      .lean();

    res.json({
      stats: {
        totalOrganizations,
        totalParts,
        availableParts,
        openRequests,
        pendingRequests,
        reservedRequests,
        pickedUpRequests,
        closedRequests,
        verifiedOrganizations: verifiedOrgs,
        unverifiedOrganizations: unverifiedOrgs,
      },
      partsByCondition: partsByCondition.map((p) => ({ condition: p._id, count: p.count })),
      requestsByUrgency: requestsByUrgency.map((r) => ({ urgency: r._id, count: r.count })),
      orgsByType: orgsByType.map((o) => ({ type: o._id, count: o.count })),
      recentActivity: {
        requests: recentRequests.map((r) => ({
          id: r.id,
          name: r.name,
          orgName: r.org_id?.org_name || 'Unknown',
          orgType: r.org_id?.org_type || 'unknown',
          urgency: r.urgency,
          status: r.status,
          createdAt: r.created_at,
        })),
        parts: recentParts.map((p) => ({
          id: p.id,
          name: p.name,
          partNo: p.part_no,
          orgName: p.owner_id?.org_name || 'Unknown',
          orgType: p.owner_id?.org_type || 'unknown',
          condition: p.condition,
          status: p.status,
          createdAt: p.created_at,
        })),
      },
    });
  } catch (err) {
    console.error('[admin/dashboard]', err);
    res.status(500).json({ message: 'Could not load dashboard data.' });
  }
});

module.exports = router;