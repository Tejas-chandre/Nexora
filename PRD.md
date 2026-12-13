# PRD — The Missing Spare Part
**Hyper-local spare-part discovery for industrial clusters (MIDC / MIHAN, Nagpur)**

## 1. Problem
A factory's production line stops because of one missing spare part. The part often exists 2 km away in another factory's stores room, a dealer's shelf, or a repair shop's bin — but nobody knows. Today the search is a phone tree: call known suppliers, ask friends, check online marketplaces. Each call costs hours. In a cluster like MIDC/MIHAN, factories sit within a few kilometres of each other, but their spare inventories are invisible to each other.

**Root causes:** invisible inventory, no standard part naming, no urgency signal, no trust/handover mechanism, no local "who has what" index.

## 2. Product
A mobile-first web app where factories, dealers and repair shops in one cluster can:
1. List spare parts they have (photo-first, tolerate messy data).
2. Broadcast when they need a part.
3. Find matches nearby (distance + fuzzy part-number matching).
4. Reserve a part with a 2-hour first-come-first-served lock.
5. Track the handover to completion (pickup + rating).

**Model:** Search + Broadcast hybrid with timed escalation (T+0 show matches & broadcast, T+15 min reminder, T+30 min escalate to wider radius, T+60 min expand search).

## 3. Personas
- **Needy factory** (buyer side): stores manager, line down, needs part in 30–60 min. Willing to pay for speed.
- **Holder factory / dealer / repair shop**: has the part, earns by selling or trading; wants low effort, trust, and a way to move dead stock.
- **Cluster admin**: sees cluster-wide stats, nudges unverified listings, measures impact.

## 4. Success metric
Request-to-part-in-hand: **from 2 days → 45 minutes.** Secondary: % of open requests matched within 30 min; repeat usage by holder orgs.

## 5. Functional requirements
1. **Login (OTP):** mobile OTP login, 5-min expiry, max 3 attempts. Onboarding: org name, type (factory / dealer / repair shop), city + area, location.
2. **Add Spare Part:** photo-first form (photo, name, part no., brand, quantity or "qty unknown — call me", condition, location). Photos: image-only, 5 MB max, auto-renamed.
3. **Need a Part:** photo + part name + part no./brand + urgency (critical/high/normal) + description + deadline.
4. **Nearby Parts list:** searchable list of parts in radius, sorted by score: exact part_no match (50) + brand match (20) + distance inverse (20) + freshness (10). Fuzzy: `6305` finds `6305-2RS`.
5. **Reserve:** first-come-first-served; 2-hour lock on the part for the holder org; handover code shown to reserver; contact details of both parties revealed only after reserve.
6. **Status tracking:** Pending → Found → Reserved → Picked Up → Closed (with 1–5 star rating at pickup).
7. **Broadcast / alerts:** open requests from other orgs in the cluster surface to users whose inventory matches, so a holder can proactively claim it.
8. **Admin dashboard:** users, parts, open requests, avg time-to-found, top searched part numbers, orgs by inventory.
9. **Rate limiting:** 20 requests / min per user/IP on API.
10. **Security:** OTP expiry + attempt cap, HTTPS in production, secrets in `.env`, server-side input validation, image-only upload restrictions, contact details hidden until reserve, parameterized/escaped data access, CORS restricted to app origins, OWASP Top-10 mitigations.

## 6. Data model
- **users/orgs:** phone, org_name, org_type, city, area, lat, lng, role (user/admin).
- **inventory_items:** owner, name, part_no, brand, photo, qty | qty_unknown, condition, lat/lng, last_verified_at, status.
- **requests:** org, photo, name, part_no, brand, urgency, description, deadline, status, created_at, found_at.
- **reservations:** request, part, holder_org, code, created_at, expires_at (created+2h), status.
- **ratings:** request, rater, stars, comment.

## 7. Matching & scoring
Score = part_no (exact 50 / contained 35 / 0) + brand match (20) + freshness (last_verified ≤30d: 10, ≤90d: 5) + distance (20 × (1 − d/radius)). Show matches with score ≥ 35. Log all searches for top-terms analytics.

## 8. Non-functional
- Mobile-first UI (usable at 360 px width), 3G-friendly (< 2 s initial load, no heavy map SDKs — Haversine only).
- API < 500 ms p95 on local cluster data.
- MVP storage: JSON file database (swap to SQLite/Postgres later). No paid map APIs.

## 9. In scope (MVP)
Single cluster (MIDC/MIHAN), mobile-first web, OTP login, photo-first forms, 2 h reserve lock, status tracking, ratings, admin dashboard, broadcast alerts, basic security. Languages: English + Marathi/Hindi labels where cheap.

## 10. Out of scope
Payments, delivery/logistics, AI forecasting, ERP integration, multi-tenant beyond one cluster, full chat.

## 11. Risks
- Cold start: seed demo data (3–4 orgs, 15 parts, open requests) so the demo always has matches.
- Stale data: freshness tags + "re-verify" action; admin nudges.
- Trust: org-level identity, ratings, 2 h lock to prevent double-booking.
- Data entry friction: photo-first, minimal required fields, "qty unknown" option.

## 12. Build timeline (5 days)
Day 1: setup, login, onboarding, demo data. Day 2: add part + nearby search. Day 3: need-a-part + broadcast + reserve + status. Day 4: admin, ratings, handover code, security hardening. Day 5: security test, polish, labels, deploy, demo script.
