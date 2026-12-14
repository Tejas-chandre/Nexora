const express = require('express');
const router = express.Router();
const { auth, requireAdmin } = require('../middleware/auth');
const User = require('../models/User');
const Part = require('../models/Part');
const Request = require('../models/Request');

router.get('/', auth, requireAdmin, async (req, res) => {
  try {
    // Organization registrations (new users)
    const newUsers = await User.find({ role: 'user' })
      .sort({ created_at: -1 })
      .limit(20)
      .lean();

    // New parts listed (potential product listing applications)
    const newParts = await Part.find({})
      .sort({ created_at: -1 })
      .limit(20)
      .populate('owner_id', 'org_name org_type email')
      .lean();

    // Pending verifications (unverified users)
    const unverifiedUsers = await User.find({ role: 'user', email_verified: false })
      .sort({ created_at: -1 })
      .lean();

    // Build applications list from real data
    const applications = [];

    // Supplier Registration applications (new user registrations)
    for (const user of newUsers.slice(0, 10)) {
      applications.push({
        id: `user-${user._id}`,
        org: user.org_name || 'Unnamed Organization',
        type: 'Supplier Registration',
        submitted: user.created_at,
        status: user.email_verified ? 'Approved' : 'Pending',
        applicants: 1,
        source: 'user',
        sourceId: String(user._id),
      });
    }

    // Product Listing applications (new parts)
    for (const part of newParts.slice(0, 10)) {
      applications.push({
        id: `part-${part._id}`,
        org: part.owner_id?.org_name || 'Unknown Organization',
        type: 'Product Listing',
        submitted: part.created_at,
        status: part.status === 'available' ? 'Active' : part.status,
        applicants: 1,
        source: 'part',
        sourceId: String(part._id),
        partName: part.name,
        partNo: part.part_no,
      });
    }

    // Verification Documents (unverified users)
    for (const user of unverifiedUsers) {
      // Only add if not already in new users list
      if (!applications.some(a => a.source === 'user' && a.sourceId === String(user._id))) {
        applications.push({
          id: `verify-${user._id}`,
          org: user.org_name || 'Unnamed Organization',
          type: 'Verification Documents',
          submitted: user.created_at,
          status: 'Pending',
          applicants: 1,
          source: 'verification',
          sourceId: String(user._id),
        });
      }
    }

    // Sort by submitted date descending
    applications.sort((a, b) => new Date(b.submitted) - new Date(a.submitted));

    // Stats
    const totalApplications = await User.countDocuments({ role: 'user' });
    const thisMonthStart = new Date();
    thisMonthStart.setDate(1);
    thisMonthStart.setHours(0, 0, 0, 0);
    const thisMonth = await User.countDocuments({ role: 'user', created_at: { $gte: thisMonthStart } });
    const activeOrganizations = await User.countDocuments({ role: 'user', email_verified: true });
    const completed = await User.countDocuments({ role: 'user', email_verified: true });

    res.json({
      applications,
      stats: {
        totalApplications,
        thisMonth,
        activeOrganizations,
        completed,
      },
    });
  } catch (err) {
    console.error('[admin/applications]', err);
    res.status(500).json({ message: 'Could not load applications.' });
  }
});

module.exports = router;