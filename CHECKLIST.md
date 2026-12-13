# Implementation Checklist — The Missing Spare Part
PRD: `PRD.md`. Backend: `backend/` (Express, port 5051, JSON db). Web: `frontend/` (Vite+React, port 5174).

## Day 1 — Setup + Auth
- [x] PRD saved to file
- [x] Backend scaffold (Express, security middleware, JSON db, in-memory OTP with 5-min/3-attempt rules)
- [x] Seed script: 4 orgs (3 factories + 1 dealer + admin), 15 parts, 3 open requests, 1 rated pickup
- [x] OTP login + onboarding API
- [x] Web scaffold + login screen (OTP)

## Day 2 — Inventory + Search
- [x] Add part (image upload, auto-rename, 5 MB cap, image-only)
- [x] Nearby search: Haversine + fuzzy part_no scoring, freshness, distance sort
- [x] "My parts" + re-verify
- [x] Web: add-part screen, search screen, my-parts screen

## Day 3 — Requests + Reserve
- [x] Need-a-part (urgency, deadline)
- [x] Broadcast feed: open requests matching my inventory
- [x] Reserve: 2 h lock, first-come-first-served, handover code, contact reveal
- [x] Status flow: Pending → Found → Reserved → Picked Up → Closed
- [x] Web: request screen, broadcasts, detail view with reserve/status

## Day 4 — Admin + Ratings + Security
- [x] Admin dashboard (counts, top searched terms, avg time-to-found, tables)
- [x] Ratings on pickup
- [x] Rate limiting (20 req/min per IP), CORS restriction, input validation, safe photo names
- [x] QR handover code (frontend library)

## Day 5 — Test + Polish
- [x] End-to-end API test pass
- [x] Browser flow verification
- [ ] Marathi/Hindi label pass (low priority)
- [x] Demo notes
- [x] Landing page with 3D gear hero (three.js) + demo-info sections
- [x] Fixed login `[object Object]` bug (Send OTP button was passing the event object as the phone param)

## Demo accounts (OTP shows 123456)
- 9000000001 — Aakash Precision (factory, MIDC Phase 1)
- 9000000002 — Birla Tooling Works (factory, MIDC Phase 2)
- 9000000003 — City Auto Spares (dealer, MIHAN)
- 9000000004 — Nagpur Industrial Admin (admin)
