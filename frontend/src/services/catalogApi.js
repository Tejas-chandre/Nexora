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

/** GET /api/parts/nearby — authenticated, paginated radius search from saved profile location. */
export const searchNearbyParts = ({ q, brand, radiusKm, category, sort, page, pageSize }) =>
  http.get(`/api/parts/nearby${json({
    q,
    brand,
    radius_km: radiusKm,
    category,
    sort,
    page,
    page_size: pageSize,
  })}`);

/** GET /api/parts/:id — part detail. */
export const getPart = (id) => http.get(`/api/parts/${id}`);

/**
 * POST /api/parts — add a part (multipart with optional photo).
 * fields: name, part_no, brand, qty | qty_unknown, condition
 */
export const addPart = (form) => http.postForm('/api/parts', form);

/** PATCH /api/parts/:id — edit listing fields (JSON). */
export const updatePart = (id, body) => http.patch(`/api/parts/${id}`, body);

/** PATCH /api/parts/:id — edit listing fields with a photo (multipart form). */
export const updatePartForm = (id, form) => http.patchForm(`/api/parts/${id}`, form);

/** POST /api/parts/:id/verify — re-verify stock freshness. */
export const verifyPart = (id, body = {}) => http.post(`/api/parts/${id}/verify`, body);

/**
 * POST /api/parts/:id/book — request a seller-approved reservation.
 * body: { qty, agreed_price?, delivery_mode?, delivery_location?, notes? }
 */
export const bookPart = (id, body) => http.post(`/api/parts/${id}/book`, body);

/** DELETE /api/parts/:id — delete one of your own listings. */
export const deletePart = (id) => http.del(`/api/parts/${id}`);

/* ── Requests / marketplace (current backend: /api/requests) ───────────── */

/** GET /api/requests/mine — requests created by my organisation. */
export const getMyRequests = () => http.get('/api/requests/mine');

/** POST /api/requests — create an emergency request (multipart, optional photo). */
export const createRequest = (form) => http.postForm('/api/requests', form);

/**
 * GET /api/requests/broadcasts — open requests from other orgs.
 * Accepts an options object: { radius_km, q, part_no, brand, category, urgency, location }
 * (all optional). Backward-compatible: also accepts a bare radius number.
 */
export const getBroadcasts = (opts) => {
  const params = typeof opts === 'number' ? { radius_km: opts } : opts || {};
  return http.get(`/api/requests/broadcasts${json(params)}`);
};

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

/** POST /api/admin/users/:id/suspend — suspend an organisation for security. */
export const adminSuspend = (userId) => http.post(`/api/admin/users/${userId}/suspend`, {});

/** POST /api/admin/users/:id/reactivate — reactivate a suspended organisation. */
export const adminReactivate = (userId) =>
  http.post(`/api/admin/users/${userId}/reactivate`, {});

/* ── Offers (current backend: /api/offers) ─────────────────────────────── */

/** GET /api/offers/incoming — offers on my open requests. */
export const getIncomingOffers = (requestId) =>
  http.get(`/api/offers/incoming${json({ request_id: requestId })}`, { cache: 'no-store' });

/** GET /api/offers/mine — offers I submitted as a supplier. */
export const getMyOffers = () => http.get('/api/offers/mine', { cache: 'no-store' });

/** POST /api/offers — submit an offer on someone else's request (JSON body). */
export const submitOffer = (body) => http.post('/api/offers', body);

/**
 * POST /api/offers — submit an offer with an optional product photo (multipart form).
 * fields: request_id, part_id, quantity, unit_price, condition, oem_no, brand,
 * specifications, warranty, delivery_mode, est_delivery_days, description, photo
 */
export const submitOfferForm = (form) => http.postForm('/api/offers', form);

/** POST /api/offers/:id/accept — accept an offer (requester only, distinct from reserve). */
export const acceptOffer = (id, body = {}) => http.post(`/api/offers/${id}/accept`, body);

/** POST /api/offers/:id/reserve — reserve an accepted offer (requester only). */
export const reserveOffer = (id) => http.post(`/api/offers/${id}/reserve`, {});

/** POST /api/offers/:id/reject — reject an offer with optional reason (requester only). */
export const rejectOffer = (id, reason) =>
  http.post(`/api/offers/${id}/reject`, reason ? { reason } : {});

/** POST /api/offers/:id/negotiate — submit a counteroffer (requester or supplier). */
export const negotiateOffer = (id, body) => http.post(`/api/offers/${id}/negotiate`, body);

/** POST /api/offers/:id/negotiate/respond — supplier accepts, rejects, or counters a negotiation. */
export const respondNegotiation = (id, body) => http.post(`/api/offers/${id}/negotiate/respond`, body);

/** POST /api/offers/:id/withdraw — withdraw my offer (supplier only). */
export const withdrawOffer = (id) => http.post(`/api/offers/${id}/withdraw`, {});

/* ── Notifications (current backend: /api/notifications) ─────────────── */

/** GET /api/notifications — my notification list (?limit, ?skip, ?unread). */
export const getNotifications = ({ limit = 50, skip = 0, unread = false } = {}) =>
  http.get(`/api/notifications${json({ limit, skip, unread: unread ? 'true' : undefined })}`);

/** GET /api/notifications/unread-count — unread badge count. */
export const getUnreadCount = () => http.get('/api/notifications/unread-count');

/** POST /api/notifications/read-all — mark all as read. */
export const markAllNotificationsRead = () => http.post('/api/notifications/read-all', {});

/** POST /api/notifications/:id/read — mark one notification as read. */
export const markNotificationRead = (id) => http.post(`/api/notifications/${id}/read`, {});

/* ── Reservations (current backend: /api/reservations) ────────────────── */

/** GET /api/reservations/mine — reservations I'm party to (?status). */
export const getMyReservations = (status) =>
  http.get(`/api/reservations/mine${json({ status })}`, { cache: 'no-store' });

/** POST /api/reservations/:id/cancel — cancel an active deal reservation. */
export const cancelReservation = (id) => http.post(`/api/reservations/${id}/cancel`, {});
export const approveReservation = (id) => http.post(`/api/reservations/${id}/approve`, {});
export const rejectReservation = (id) => http.post(`/api/reservations/${id}/reject`, {});

/* ── Purchase requests (current backend: /api/orders) ─────────────────── */

/** GET /api/orders/mine — purchase orders involving the signed-in user. */
export const getMyOrders = () => http.get('/api/orders/mine');

/** GET /api/orders/incoming — purchase requests for my listings. */
export const getIncomingOrders = (status) =>
  http.get(`/api/orders/incoming${json({ status })}`);

/** POST /api/orders — create a purchase request with payment pending. */
export const createPurchaseOrder = (body) => http.post('/api/orders', body);

/** POST /api/orders/:id/confirm — seller accepts and atomically claims stock. */
export const confirmPurchaseOrder = (id) => http.post(`/api/orders/${id}/confirm`, {});

/** POST /api/orders/:id/reject — seller declines a pending request. */
export const rejectPurchaseOrder = (id) => http.post(`/api/orders/${id}/reject`, {});

/** POST /api/orders/:id/cancel — buyer cancels a pending/confirmed request. */
export const cancelPurchaseOrder = (id) => http.post(`/api/orders/${id}/cancel`, {});

/* ── Transactions (current backend: /api/transactions) ────────────────── */

/** GET /api/transactions — my completed transactions as buyer (?q, ?from, ?to, ?limit, ?skip). */
export const getMyTransactions = ({ q, from, to, limit = 20, skip = 0 } = {}) =>
  http.get(`/api/transactions${json({ q, from, to, limit, skip })}`);

/** GET /api/transactions/supplier — my completed transactions as supplier. */
export const getSupplierTransactions = ({ q, from, to, limit = 20, skip = 0 } = {}) =>
  http.get(`/api/transactions/supplier${json({ q, from, to, limit, skip })}`);
