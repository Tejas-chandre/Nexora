/**
 * Catalog + marketplace API service.
 *
 * Wraps the CURRENT backend routes (Express, port 5051, proxied by Vite).
 * These endpoints exist today and the redesigned frontend integrates with
 * them directly. Where a concept belongs to the future auth/org backend,
 * it lives in authApi.js instead.
 */

import { http } from './api';

const json = (params) => {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') usp.set(k, String(v));
  }
  const s = usp.toString();
  return s ? `?${s}` : '';
};

/* ── Health ────────────────────────────────────────────────────────────── */

export const getHealth = () => http.get('/api/health');

/* ── Parts / inventory (current backend: /api/parts) ───────────────────── */

/** GET /api/parts — parts owned by the signed-in organisation. */
export const getMyParts = () => http.get('/api/parts');

/** GET /api/parts/nearby?q&brand&radius_km — scored discovery search. */
export const searchNearbyParts = ({ q, brand, radiusKm }) =>
  http.get(`/api/parts/nearby${json({ q, brand, radius_km: radiusKm })}`);

/** GET /api/parts/:id — part detail. */
export const getPart = (id) => http.get(`/api/parts/${id}`);

/**
 * POST /api/parts — add a part (multipart with optional photo).
 * fields: name, part_no, brand, qty | qty_unknown, condition
 */
export const addPart = (form) => http.postForm('/api/parts', form);

/** PATCH /api/parts/:id — edit listing fields. */
export const updatePart = (id, body) => http.patch(`/api/parts/${id}`, body);

/** POST /api/parts/:id/verify — re-verify stock freshness. */
export const verifyPart = (id, body = {}) => http.post(`/api/parts/${id}/verify`, body);

/* ── Requests / marketplace (current backend: /api/requests) ───────────── */

/** GET /api/requests/mine — requests created by my organisation. */
export const getMyRequests = () => http.get('/api/requests/mine');

/** POST /api/requests — create an emergency request (multipart, optional photo). */
export const createRequest = (form) => http.postForm('/api/requests', form);

/** GET /api/requests/broadcasts?radius_km — open requests from nearby orgs. */
export const getBroadcasts = (radiusKm) =>
  http.get(`/api/requests/broadcasts${json({ radius_km: radiusKm })}`);

/** GET /api/requests/:id — request detail with contact reveal + reservation. */
export const getRequest = (id) => http.get(`/api/requests/${id}`);

/** POST /api/requests/:id/reserve — holder claims with one of their parts. */
export const reservePartForRequest = (id, partId) =>
  http.post(`/api/requests/${id}/reserve`, { part_id: partId });

/** POST /api/requests/:id/pickup — mark picked up (holder or admin). */
export const markPickedUp = (id) => http.post(`/api/requests/${id}/pickup`, {});

/** POST /api/requests/:id/close — requester closes the request. */
export const closeRequest = (id) => http.post(`/api/requests/${id}/close`, {});

/** POST /api/requests/:id/rate — rate the holder (requester). */
export const rateRequest = (id, { stars, comment }) =>
  http.post(`/api/requests/${id}/rate`, { stars, comment });

/** GET /api/requests/ratings?org_id — ratings feed. */
export const getRatings = (orgId) =>
  http.get(`/api/requests/ratings${json({ org_id: orgId })}`);

/* ── Admin (current backend: /api/admin) ───────────────────────────────── */

/** GET /api/admin/summary — cluster analytics (admin token required). */
export const getAdminSummary = () => http.get('/api/admin/summary');

/** GET /api/admin/users — organisation registry (admin token required). */
export const getAdminUsers = () => http.get('/api/admin/users');

/** POST /api/admin/users/:id/approve — approve a pending organisation. */
export const adminApprove = (userId) => http.post(`/api/admin/users/${userId}/approve`, {});

/** POST /api/admin/users/:id/reject — reject a pending organisation. */
export const adminReject = (userId, note = '') =>
  http.post(`/api/admin/users/${userId}/reject`, { note });
