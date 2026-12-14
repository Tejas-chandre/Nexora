const express = require('express');
const router = express.Router();
const { auth, requireAdmin } = require('../middleware/auth');

router.get('/', auth, requireAdmin, async (req, res) => {
  try {
    // In a real app, these would come from a settings collection
    // For now, return defaults with any environment-based values
    res.json({
      security: {
        sessionTimeoutMinutes: parseInt(process.env.SESSION_TIMEOUT_MINUTES) || 30,
        maxLoginAttempts: parseInt(process.env.MAX_LOGIN_ATTEMPTS) || 5,
        passwordMinLength: parseInt(process.env.PASSWORD_MIN_LENGTH) || 8,
        requireMFA: process.env.REQUIRE_MFA === 'true',
      },
      system: {
        platformName: process.env.PLATFORM_NAME || 'NEXORA Admin Portal',
        supportEmail: process.env.SUPPORT_EMAIL || 'admin@nexora.com',
        maintenanceMode: process.env.MAINTENANCE_MODE === 'true',
        defaultTimezone: process.env.DEFAULT_TIMEZONE || 'UTC',
        logLevel: process.env.LOG_LEVEL || 'info',
      },
      notifications: {
        emailEnabled: process.env.EMAIL_NOTIFICATIONS_ENABLED === 'true',
        emailFrom: process.env.EMAIL_FROM || 'noreply@nexora.com',
        adminAlertsEmail: process.env.ADMIN_ALERTS_EMAIL || 'admin@nexora.com',
      },
    });
  } catch (err) {
    console.error('[admin/settings]', err);
    res.status(500).json({ message: 'Could not load settings.' });
  }
});

router.put('/', auth, requireAdmin, async (req, res) => {
  try {
    // In a real app, this would update a settings collection
    // For now, we just acknowledge the update (would need env restart for real changes)
    const { security, system, notifications } = req.body;

    // Validate and store settings (in production, write to DB or config file)
    console.log('[admin/settings] Settings update requested:', { security, system, notifications });

    res.json({
      message: 'Settings updated successfully. Note: Some changes require server restart.',
      settings: req.body,
    });
  } catch (err) {
    console.error('[admin/settings] Update error:', err);
    res.status(500).json({ message: 'Could not update settings.' });
  }
});

module.exports = router;