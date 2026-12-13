# Industrial Spare Parts Platform — Frontend (redesign)

Development title: **Industrial Spare Parts Platform** (temporary; a final brand name is a later decision).

A complete frontend redesign for the Junction 2027 hackathon project: a hyper-local
spare-part network where factories, spare-parts dealers, and repair & maintenance
workshops list, discover, reserve and hand over industrial spares.

## Stack

- React 19 + Vite 6 (port 5174)
- React Router 7
- Three.js 0.169 + @react-three/fiber + @react-three/drei (3D landing hero)
- lucide-react (icons), qrcode (handover codes)
- IBM Plex Sans / Mono + Rajdhani via @fontsource (self-hosted, offline-safe)
- Plain CSS design system (`src/styles/`) — no CSS framework

## Run

```bash
cd frontend
npm install
npm run dev        # http://localhost:5174
npm run build      # production build to dist/
```

The Vite dev server proxies `/api` and `/uploads` to `http://localhost:5051`
(the Express backend) — unchanged from the original configuration.

Run the existing backend alongside (`cd backend && npm run dev`) to see live data
in Inventory, Discovery, Broadcasts, Offers and the Admin console.

## What is live vs pending

### Live now (current Express backend on :5051)

| Area | Endpoint |
|---|---|
| Inventory list / add / edit / re-verify | `/api/parts` CRUD |
| Scored discovery search | `/api/parts/nearby` |
| Part detail | `/api/parts/:id` |
| Emergency request creation | `/api/requests` |
| My requests | `/api/requests/mine` |
| Broadcasts feed (buyer + supplier views) | `/api/requests/broadcasts` |
| Reserve with 2-h lock + handover code | `/api/requests/:id/reserve` |
| Pickup / close / rating | `/api/requests/:id/pickup`, `/close`, `/rate` |
| Admin analytics + org registry | `/api/admin/summary`, `/api/admin/users` |

### Pending (auth/org backend phase — UI built, integration isolated)

All flows in `src/services/authApi.js` currently throw a clear
`NotImplementedAuthError` — **no fake success responses, no demo accounts, no
hardcoded OTPs anywhere in this frontend.**

- Email + password registration → `POST /api/auth/register` (future)
- Six-digit email OTP verification → `POST /api/auth/verify/request|confirm` (future)
- Login (JWT) → `POST /api/auth/login` (future)
- Password reset → `POST /api/auth/password/forgot|reset` (future)
- Organisation onboarding persistence → `POST /api/orgs` (future)
- Admin approval queue (approve/reject organisations) — needs new endpoints
- Notifications feed — needs `/api/notifications` (future)

Each pending function documents its exact contract. When the backend lands,
replace the `pending()` throw inside `authApi.js` — no page components need to change.

### Design preview mode

Because sign-in needs the pending backend, app pages are reachable for layout
review via a clearly-labelled **design preview** (banner shown, "Exit preview"
button, no fabricated data — pages show honest empty states and real API errors).
Open it from any auth page's pending-backend alert, or set
`localStorage.setItem('ispp.designPreview', '1')` and reload.

## Structure

```
src/
├── main.jsx               entry
├── App.jsx                routes + guards
├── styles/                design system (tokens → base → components)
├── services/              api.js (HTTP), authApi.js (pending backend), catalogApi.js (live)
├── context/               AuthContext, PreviewContext
├── hooks/                 useApiRequest, useReducedMotion
├── components/
│   ├── routing/           ProtectedRoute, AdminRoute
│   └── ui/                Alert, Badge, EmptyState, Field, OtpInput, PhotoInput,
│                          Spinner, Stars
├── layouts/               PublicLayout, AppLayout (sidebar/drawer/bottombar),
│                          AuthLayout, Navbar, Footer
├── three/                 AssemblyScene (landing hero), AuthVisualScene,
│                          gearGeometry (shared procedural geometry)
└── pages/                 Landing + 21 app/auth pages
```

## Accessibility & performance

- Keyboard-visible focus rings, ARIA labels on icon-only controls and radio groups
- `prefers-reduced-motion` respected in CSS transitions and the 3D scene
  (static single frame, `frameloop='demand'`)
- 3D hero pauses rendering when scrolled off-screen (IntersectionObserver)
- Mobile: reduced component count, no shadows, dpr capped at 1.5
- Tables collapse to labelled cards below 720 px; forms single-column below 640 px
- No horizontal overflow: fluid full-width containers, `overflow-wrap: anywhere`
  on user content, `clamp()` typography
