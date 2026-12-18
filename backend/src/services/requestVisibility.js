const { haversineKm } = require('../utils');

function isRequestOpen(request, now = new Date()) {
  if (!request || request.status !== 'pending') return false;
  const hours = request.deadline_hours || 0;
  if (!hours) return true;
  const createdAt = new Date(request.created_at || now).getTime();
  return createdAt + hours * 60 * 60 * 1000 > now.getTime();
}

function requestDistanceKm(request, user, owner) {
  const requestLat = request.lat != null ? request.lat : owner && owner.lat;
  const requestLng = request.lng != null ? request.lng : owner && owner.lng;
  if (user.lat == null || user.lng == null || requestLat == null || requestLng == null) return null;
  return haversineKm(user.lat, user.lng, requestLat, requestLng);
}

function isRequestVisibleToOrg(request, user, owner, radiusKm = 20, now = new Date()) {
  if (!isRequestOpen(request, now) || String(request.org_id) === String(user._id)) return false;
  const distance = requestDistanceKm(request, user, owner);
  return distance == null || distance <= radiusKm;
}

module.exports = { isRequestOpen, requestDistanceKm, isRequestVisibleToOrg };
