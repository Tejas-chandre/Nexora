const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { JWT_SECRET, signToken, auth, requireAdmin } = require('../middleware/auth');

// First-admin provisioning - only works if no admin exists
router.post('/provision', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const mail = String(email || '').trim().toLowerCase();

    // Check if any admin already exists
    const existingAdmin = await User.findOne({ role: 'admin' });
    if (existingAdmin) {
      return res.status(403).json({ message: 'Admin already exists. Use login instead.' });
    }

    if (!mail || !password || password.length < 8) {
      return res.status(400).json({ message: 'Email and password (min 8 chars) required' });
    }

    const password_hash = await bcrypt.hash(password, 12);

    const user = await User.create({
      email: mail,
      password_hash,
      role: 'admin',
      org_name: 'NEXORA Admin',
      org_type: 'admin',
      email_verified: true,
      onboarded: true,
    });

    const token = signToken(user);
    res.status(201).json({
      token,
      user: {
        id: String(user._id),
        email: user.email,
        name: user.org_name || 'Admin User',
        role: user.role,
      },
    });
  } catch (err) {
    console.error('[admin/auth/provision]', err);
    res.status(500).json({ message: 'Provisioning failed. Try again.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const mail = String(email || '').trim().toLowerCase();

    const user = await User.findOne({ email: mail, role: 'admin' });
    if (!user || !user.password_hash) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const token = signToken(user);
    res.json({
      token,
      user: {
        id: String(user._id),
        email: user.email,
        name: user.org_name || 'Admin User',
        role: user.role,
      },
    });
  } catch (err) {
    console.error('[admin/auth/login]', err);
    res.status(500).json({ message: 'Sign in failed. Try again.' });
  }
});

/* ── Administrator management ───────────────────────────────────────────── */

// GET /api/auth/admins - List all administrators
router.get('/admins', auth, requireAdmin, async (req, res) => {
  try {
    const admins = await User.find({ role: 'admin' })
      .select('-password_hash -reset_token -reset_token_expires')
      .populate('created_by', 'email org_name')
      .sort({ created_at: -1 })
      .lean();

    res.json({
      administrators: admins.map((a) => ({
        id: String(a._id),
        name: a.org_name || a.contact_name || 'Admin User',
        email: a.email,
        role: a.role,
        email_verified: a.email_verified,
        created_by: a.created_by ? { id: String(a.created_by._id), name: a.created_by.org_name || a.created_by.email, email: a.created_by.email } : null,
        created_at: a.created_at,
      })),
    });
  } catch (err) {
    console.error('[admin/auth/admins/get]', err);
    res.status(500).json({ message: 'Could not load administrators.' });
  }
});

// POST /api/auth/admins - Create a new administrator
router.post('/admins', auth, requireAdmin, async (req, res) => {
  try {
    const { name, email, password, confirmPassword } = req.body || {};
    const mail = String(email || '').trim().toLowerCase();
    const fullName = String(name || '').trim();

    // Validation
    if (!fullName) {
      return res.status(400).json({ message: 'Full name is required.' });
    }
    if (!mail) {
      return res.status(400).json({ message: 'Email address is required.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      return res.status(400).json({ message: 'Enter a valid email address.' });
    }
    if (!password || String(password).length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters.' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ message: 'Passwords do not match.' });
    }

    // Check for duplicate email
    const existing = await User.findOne({ email: mail });
    if (existing) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    // Hash password
    const password_hash = await bcrypt.hash(String(password), 12);

    // Create admin user
    const user = await User.create({
      email: mail,
      password_hash,
      role: 'admin',
      org_name: fullName,
      org_type: 'admin',
      contact_name: fullName,
      email_verified: true,
      onboarded: true,
      created_by: req.user.sub,
    });

    // Return without password hash
    res.status(201).json({
      administrator: {
        id: String(user._id),
        name: user.org_name,
        email: user.email,
        role: user.role,
        email_verified: user.email_verified,
        created_at: user.created_at,
      },
    });
  } catch (err) {
    console.error('[admin/auth/admins/post]', err);
    if (err.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }
    res.status(500).json({ message: 'Failed to create administrator.' });
  }
});

module.exports = router;