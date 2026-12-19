/**
 * Authentication API service — NEXORA backend contract.
 *
 * Endpoints (backend/src/routes/auth.js):
 *   POST /api/auth/register         { email, password, orgName, category, contactName?, contactPhone? }
 *   POST /api/auth/verify/request   { email }
 *   POST /api/auth/verify/confirm   { email, code }          → { token, user }
 *   POST /api/auth/login            { email, password }      → { token, user, next? }
 *   GET  /api/auth/me                                        → { user }
 *   POST /api/auth/logout
 *   POST /api/auth/password/forgot  { email }
 *   POST /api/auth/password/reset   { token, password }
 *   POST /api/auth/onboarding       { city, state, pincode, locationSource, lat?, lng?, locationType? } → { ok, user }
 */

import { http } from './api.js';

export { ApiError } from './api.js';

export async function registerAccount(data) {
  return http.post('/api/auth/register', data);
}

export async function requestVerificationOtp(email) {
  return http.post('/api/auth/verify/request', { email });
}

export async function confirmVerificationOtp(email, code) {
  return http.post('/api/auth/verify/confirm', { email, code });
}

export async function loginWithPassword(email, password) {
  return http.post('/api/auth/login', { email, password });
}

export async function fetchCurrentUser() {
  const data = await http.get('/api/auth/me');
  return data.user;
}

export async function logoutRequest() {
  return http.post('/api/auth/logout', {});
}

export async function requestPasswordReset(email) {
  return http.post('/api/auth/password/forgot', { email });
}

export async function resetPassword(token, password) {
  return http.post('/api/auth/password/reset', { token, password });
}

export async function submitOnboarding(data) {
  return http.post('/api/auth/onboarding', data);
}

export async function submitAddress(data) {
  return http.post('/api/auth/onboarding', data);
}

export async function reverseGeocodeLocation({ latitude, longitude }) {
  const data = await http.post('/api/auth/location/reverse', { latitude, longitude });
  return data.location;
}
