function haversineKm(aLat, aLng, bLat, bLng) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function norm(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function daysSince(iso) {
  if (!iso) return Infinity;
  return (Date.now() - new Date(iso).getTime()) / 86400000;
}

function freshnessOf(part) {
  const d = daysSince(part.last_verified_at);
  if (d <= 30) return { points: 10, label: 'verified recently' };
  if (d <= 90) return { points: 5, label: 'verified' };
  if (Number.isFinite(d)) return { points: 0, label: 'outdated' };
  return { points: 0, label: 'never verified' };
}

function partNoScore(query, partNo) {
  const q = norm(query);
  const p = norm(partNo);
  if (!q) return 0;
  if (p && p === q) return 50;
  if (p && (p.includes(q) || q.includes(p))) return 35;
  return 0;
}

function scorePart(part, query, qBrand, userLat, userLng, radiusKm) {
  const qn = norm(query);
  let score = 0;
  if (qn) {
    const nameHit = norm(part.name).includes(qn) ? 15 : 0;
    score = Math.max(partNoScore(query, part.part_no), nameHit);
  } else {
    score = 20;
  }
  if (qBrand && norm(part.brand) === norm(qBrand)) score += 20;
  else if (qBrand && norm(part.brand) && norm(part.brand).includes(norm(qBrand))) score += 10;
  score += freshnessOf(part).points;
  if (userLat != null && part.lat != null) {
    const d = haversineKm(userLat, userLng, part.lat, part.lng);
    const distFactor = Math.max(0, 1 - d / Math.max(radiusKm, 1));
    score += 20 * distFactor;
  } else {
    score += 10;
  }
  return Math.round(score);
}

module.exports = { haversineKm, norm, partNoScore, scorePart, freshnessOf, daysSince };
