/**
 * Auth routes — NEXORA email+password authentication.
 *
 * Contract (matches frontend/src/services/authApi.js):
 *   POST /api/auth/register          {email, password, orgName, category, contactName, contactPhone}
 *   POST /api/auth/verify/request    {email}
 *   POST /api/auth/verify/confirm    {email, code}          → {token, user}
 *   POST /api/auth/login             {email, password}      → {token, user}
 *   GET  /api/auth/me                                        → {user}
 *   POST /api/auth/logout
 *   POST /api/auth/password/forgot   {email}
 *   POST /api/auth/password/reset    {token, password}
 *   POST /api/auth/onboarding        {orgName, city, state, pincode, locationSource, lat?, lng?, locationType?}
 */

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const { sendMail, otpEmail, resetEmail } = require('../services/mailer');
const {
  LocationError,
  geoPoint,
  geocodeManualAddress,
  reverseGeocodeCoordinates,
} = require('../services/location');

const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is required');
}
const JWT_TTL = process.env.JWT_TTL || '7d';
const OTP_TTL_MS = 10 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;
const SALT_ROUNDS = 10;
const MAX_ATTEMPTS = 5;

// email → { hash, expires, attempts }
const otps = new Map();

const normEmail = (e) => String(e || '').trim().toLowerCase();

function signToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role }, JWT_SECRET, { expiresIn: JWT_TTL });
}

function publicUser(u) {
  return {
    id: String(u._id),
    email: u.email,
    role: u.role,
    org_type: u.org_type,
    org_name: u.org_name,
    contact_name: u.contact_name,
    contact_phone: u.contact_phone,
    city: u.city,
    area: u.area,
    address: u.address,
    unit_number: u.unit_number,
    locality: u.locality,
    district: u.district,
    state: u.state,
    pincode: u.pincode,
    country: u.country,
    profileLocation: u.profileLocation
      ? {
          city: u.profileLocation.city,
          state: u.profileLocation.state,
          pincode: u.profileLocation.pincode,
          area: u.profileLocation.area,
          address: u.profileLocation.address,
          locality: u.profileLocation.locality,
          district: u.profileLocation.district,
          source: u.profileLocation.source,
          updatedAt: u.profileLocation.updatedAt,
        }
      : null,
    businessLocation: u.businessLocation
      ? {
          city: u.businessLocation.city,
          state: u.businessLocation.state,
          pincode: u.businessLocation.pincode,
          area: u.businessLocation.area,
          address: u.businessLocation.address,
          locality: u.businessLocation.locality,
          district: u.businessLocation.district,
          unitNumber: u.businessLocation.unitNumber,
          country: u.businessLocation.country,
          mapsUrl: u.businessLocation.mapsUrl,
          source: u.businessLocation.source,
          updatedAt: u.businessLocation.updatedAt,
        }
      : null,
    maps_url: u.maps_url,
    onboarded: u.onboarded,
    email_verified: u.email_verified,
    suspended: !!u.suspended,
  };
}

function authenticatedUser(u) {
  const user = publicUser(u);
  if (user.profileLocation && u.profileLocation.point?.coordinates) {
    user.profileLocation.latitude = u.profileLocation.point.coordinates[1];
    user.profileLocation.longitude = u.profileLocation.point.coordinates[0];
  }
  return user;
}

function requireUser(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Sign in required.' });
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Session expired. Sign in again.' });
  }
  User.findById(payload.sub)
    .then((user) => {
      if (!user) return res.status(401).json({ error: 'Account no longer exists.' });
      if (user.suspended) {
        return res.status(403).json({ error: 'Account suspended. Contact support.' });
      }
      req.user = user;
      next();
    })
    .catch(() => res.status(401).json({ error: 'Session expired. Sign in again.' }));
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator access required.' });
  }
  next();
}

/* ── Register ─────────────────────────────────────────────────────────── */

router.post('/register', async (req, res) => {
  try {
    const { email, password, orgName, category, contactName, contactPhone } = req.body || {};
    const mail = normEmail(email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (!password || String(password).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    if (!orgName || !String(orgName).trim()) {
      return res.status(400).json({ error: 'Organisation name is required.' });
    }
    const orgType = ['factory', 'dealer', 'repair_shop'].includes(category) ? category : null;
    if (!orgType) return res.status(400).json({ error: 'Choose an organisation type.' });

    const existing = await User.findOne({ email: mail });
    if (existing) {
      if (!existing.email_verified) {
        // unclaimed address — restart verification
        const code = String(Math.floor(100000 + Math.random() * 900000));
        const mailResult = await sendMail({ to: mail, ...otpEmail(code) });
        otps.set(mail, { hash: code, expires: Date.now() + OTP_TTL_MS, attempts: 0 });
        if (!mailResult.delivered) {
          return res.json({ verificationRequired: true, devOtp: code });
        }
        return res.json({ verificationRequired: true });
      }
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const password_hash = await bcrypt.hash(String(password), SALT_ROUNDS);
    await User.create({
      email: mail,
      password_hash,
      org_name: String(orgName).trim(),
      org_type: orgType,
      contact_name: String(contactName || '').trim(),
      contact_phone: String(contactPhone || '').trim(),
      role: 'user',
    });

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const mailResult = await sendMail({ to: mail, ...otpEmail(code) });
    otps.set(mail, { hash: code, expires: Date.now() + OTP_TTL_MS, attempts: 0 });

    // In development mode (no SMTP), include the OTP in response
    if (!mailResult.delivered) {
      res.json({ verificationRequired: true, devOtp: code });
    } else {
      res.json({ verificationRequired: true });
    }
  } catch (err) {
    console.error('[auth/register]', err);
    res.status(500).json({ error: 'Registration failed. Try again.' });
  }
});

/* ── Email OTP verify ─────────────────────────────────────────────────── */

router.post('/verify/request', async (req, res) => {
  try {
    const mail = normEmail(req.body?.email);
    const user = await User.findOne({ email: mail });
    if (!user) return res.status(404).json({ error: 'No account with that email.' });
    if (user.email_verified) return res.json({ ok: true, already_verified: true });

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const mailResult = await sendMail({ to: mail, ...otpEmail(code) });
    otps.set(mail, { hash: code, expires: Date.now() + OTP_TTL_MS, attempts: 0 });

    // In development mode (no SMTP), include the OTP in response for display on verification page
    if (!mailResult.delivered) {
      res.json({ ok: true, devOtp: code });
    } else {
      res.json({ ok: true });
    }
  } catch (err) {
    console.error('[auth/verify/request]', err);
    res.status(500).json({ error: 'Could not send the code. Try again.' });
  }
});

router.post('/verify/confirm', async (req, res) => {
  try {
    const mail = normEmail(req.body?.email);
    const code = String(req.body?.code || '').trim();
    const rec = otps.get(mail);
    if (!rec) return res.status(400).json({ error: 'Request a new code.' });
    if (Date.now() > rec.expires) {
      otps.delete(mail);
      return res.status(400).json({ error: 'Code expired. Request a new one.' });
    }
    if (rec.attempts >= MAX_ATTEMPTS) {
      otps.delete(mail);
      return res.status(429).json({ error: 'Too many attempts. Request a new code.' });
    }
    if (code !== rec.hash) {
      rec.attempts += 1;
      return res.status(400).json({ error: 'That code is not right.' });
    }
    otps.delete(mail);

    const user = await User.findOne({ email: mail });
    if (!user) return res.status(404).json({ error: 'No account with that email.' });
    user.email_verified = true;
    await user.save();

    res.json({ token: signToken(user), user: authenticatedUser(user) });
  } catch (err) {
    console.error('[auth/verify/confirm]', err);
    res.status(500).json({ error: 'Verification failed. Try again.' });
  }
});

/* ── Login / me / logout ──────────────────────────────────────────────── */

router.post('/login', async (req, res) => {
  try {
    const mail = normEmail(req.body?.email);
    const password = String(req.body?.password || '');
    const user = await User.findOne({ email: mail });
    if (!user || !user.password_hash) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Email or password is incorrect.' });

    if (user.suspended) {
      return res
        .status(403)
        .json({ error: 'Account suspended. Contact support.', suspended: true });
    }

    if (!user.email_verified) {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      await sendMail({ to: mail, ...otpEmail(code) });
      otps.set(mail, { hash: code, expires: Date.now() + OTP_TTL_MS, attempts: 0 });
      return res
        .status(403)
        .json({ error: 'Verify your email to continue.', needsVerification: true, email: mail });
    }

    if (user.role !== 'admin') {
      if (!user.onboarded) {
        return res.json({ token: signToken(user), user: authenticatedUser(user), next: 'onboarding' });
      }
    }

    res.json({ token: signToken(user), user: authenticatedUser(user) });
  } catch (err) {
    console.error('[auth/login]', err);
    res.status(500).json({ error: 'Sign in failed. Try again.' });
  }
});

router.get('/me', requireUser, (req, res) => {
  res.json({ user: authenticatedUser(req.user) });
});

router.post('/logout', (req, res) => {
  // JWT is stateless — the client discards it. Endpoint kept for contract parity.
  res.json({ ok: true });
});

/* ── Password forgot / reset ──────────────────────────────────────────── */

router.post('/password/forgot', async (req, res) => {
  try {
    const mail = normEmail(req.body?.email);
    const user = await User.findOne({ email: mail });
    // Always answer ok — never reveal whether the address exists.
    if (user) {
      const token = crypto.randomBytes(24).toString('hex');
      user.reset_token = token;
      user.reset_token_expires = new Date(Date.now() + RESET_TTL_MS);
      await user.save();
      await sendMail({ to: mail, ...resetEmail(token) });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[auth/password/forgot]', err);
    res.status(500).json({ error: 'Could not send the reset email. Try again.' });
  }
});

router.post('/password/reset', async (req, res) => {
  try {
    const token = String(req.body?.token || '');
    const password = String(req.body?.password || '');
    if (!token) return res.status(400).json({ error: 'Reset link is invalid.' });
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    const user = await User.findOne({ reset_token: token });
    if (!user || !user.reset_token_expires || user.reset_token_expires.getTime() < Date.now()) {
      return res.status(400).json({ error: 'Reset link expired. Request a new one.' });
    }
    user.password_hash = await bcrypt.hash(password, SALT_ROUNDS);
    user.reset_token = null;
    user.reset_token_expires = null;
    await user.save();
    res.json({ ok: true });
  } catch (err) {
    console.error('[auth/password/reset]', err);
    res.status(500).json({ error: 'Reset failed. Try again.' });
  }
});

router.post('/location/reverse', requireUser, async (req, res) => {
  try {
    const point = geoPoint(req.body?.latitude, req.body?.longitude);
    const [longitude, latitude] = point.coordinates;
    const location = await reverseGeocodeCoordinates(latitude, longitude);
    res.json({ location });
  } catch (err) {
    console.error('[auth/location/reverse]', err);
    const status = err instanceof LocationError ? err.status : 500;
    res.status(status).json({
      error: err instanceof LocationError ? err.message : 'Could not look up this location.',
    });
  }
});

/* ── Onboarding ───────────────────────────────────────────────────────── */

router.post('/onboarding', requireUser, async (req, res) => {
  try {
    const {
      orgName,
      city,
      area,
      address,
      unitNumber,
      locality,
      district,
      state,
      pincode,
      country,
      lat,
      lng,
      mapsUrl,
      locationSource = 'manual',
      locationType,
    } = req.body || {};
    const u = req.user;
    if (!['profile', 'business', undefined].includes(locationType)) {
      return res.status(400).json({ error: 'locationType must be profile or business.' });
    }
    if (!['gps', 'manual'].includes(locationSource)) {
      return res.status(400).json({ error: 'locationSource must be gps or manual.' });
    }
    const cityValue = String(city || '').trim();
    const stateValue = String(state || '').trim();
    const pincodeValue = String(pincode || '').trim();
    const hasValidPincode = /^[1-9]\d{5}$/.test(pincodeValue);
    if (
      cityValue.length > 100 ||
      stateValue.length > 100 ||
      (pincodeValue && !hasValidPincode) ||
      (locationSource === 'manual' &&
        (!cityValue || !stateValue || !hasValidPincode))
    ) {
      return res.status(400).json({ error: 'Enter a city, state, and valid 6-digit PIN code.' });
    }
    let point;
    if (locationSource === 'gps') {
      point = geoPoint(lat, lng);
    } else {
      point = await geocodeManualAddress({
        city: cityValue,
        state: stateValue,
        pincode: pincodeValue,
        country: country || 'India',
        address,
        locality: area || locality,
      });
    }

    if (orgName && String(orgName).trim()) u.org_name = String(orgName).trim();
    const updateProfile = !locationType || locationType === 'profile';
    const updateBusiness = !locationType || locationType === 'business';
    if (updateBusiness) {
      u.city = cityValue;
      if (area !== undefined) u.area = String(area || '').trim();
      if (address !== undefined) u.address = String(address || '').trim();
      if (unitNumber !== undefined) u.unit_number = String(unitNumber || '').trim();
      if (locality !== undefined) u.locality = String(locality || '').trim();
      if (district !== undefined) u.district = String(district || '').trim();
      u.state = stateValue;
      u.pincode = pincodeValue;
      if (country && String(country).trim()) u.country = String(country).trim();
      if (mapsUrl !== undefined) u.maps_url = String(mapsUrl || '').trim();
    }
    const now = new Date();
    const locationValue = {
      city: cityValue,
      state: stateValue,
      pincode: pincodeValue,
      area: String(area || locality || '').trim(),
      address: String(address || '').trim(),
      locality: String(locality || '').trim(),
      district: String(district || '').trim(),
      unitNumber: String(unitNumber || '').trim(),
      country: String(country || 'India').trim(),
      mapsUrl: String(mapsUrl || '').trim(),
      point,
      source: locationSource,
      updatedAt: now,
    };
    if (updateProfile) {
      u.profileLocation = locationValue;
      const { coordinates } = point;
      u.lat = coordinates[1];
      u.lng = coordinates[0];
    }
    if (updateBusiness) {
      u.businessLocation = locationValue;
    }
    u.onboarded = true;
    await u.save();
    res.json({ ok: true, user: authenticatedUser(u) });
  } catch (err) {
    console.error('[auth/onboarding]', err);
    const status = err instanceof LocationError ? err.status : 500;
    res.status(status).json({
      error: err instanceof LocationError ? err.message : 'Could not save organisation details.',
    });
  }
});

module.exports = { router, requireUser, requireAdmin, publicUser, authenticatedUser };
