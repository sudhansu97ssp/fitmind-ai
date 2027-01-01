# FitMind AI — Project Status

> **Last Updated:** 2027-01-01  
> **Current Phase:** Milestone 2 Complete (Verified Locally) — Both Dev Servers Ready  
> **Repository:** https://github.com/sudhansu97ssp/fitmind-ai (Private)  
> **Policy:** No feature is marked `Complete` merely because its UI exists. A module is `Complete` only when its Mongoose schema, backend API, validation/auth/ownership checks, frontend integration, loading/empty/error states, and automated tests all pass.

---

## Overall Summary

| Track | Status | Notes |
| --- | --- | --- |
| Repository & GitHub | Complete | `sudhansu97ssp/fitmind-ai` (private), `main` synced |
| M1 Foundation, Auth, Users & Profile | Complete (core) | Google OAuth callback & live Resend email pending credentials |
| M2 Health Calculations, Weight & Dashboard | **Complete** | Unit + integration tested; progress photos honestly return `503` until storage configured |
| M3–M9 Modules | Not Started | Planned incrementally per roadmap |
| Render Deployment | Config Ready | `render.yaml` & `.github/workflows/ci.yml` committed; not yet deployed live |

---

## 1. Completed Modules

| Milestone | Module | Verification |
| --- | --- | --- |
| M1 | Monorepo, NestJS Core, `AuditLogs`, `Auth`, `Users`, `HealthProfile` & Onboarding, MUI Emerald/Teal PWA Shell | `build` + Jest/Supertest + RTL passing |
| M2 | Deterministic `HealthCalculationService` (BMI + reference range + limitations, Mifflin-St Jeor BMR, TDEE, safe calorie floors, macro split, age/pregnancy/low-BMI/medical safety flags, versioned snapshot history) | 6 unit tests + integration tests passing |
| M2 | `WeightLogs` & `BodyMeasurements` (CRUD, profile weight sync, 7-day rolling average, weekly/monthly averages, plateau analysis, conservative progress scenarios, user isolation) | Jest + Supertest passing |
| M2 | GDPR export & account deletion cascade updated for M2 collections | Verified (`version: 2` export includes weight logs, body measurements & calculation history) |
| M2 | UI: `WeightTrackerPage` (Recharts rolling trend + target line, averages, scenarios, measurements, honest storage gate), `HealthProfilePage` deterministic metrics card, enhanced live `DashboardPage` | `vite build` + PWA + `typecheck` passing |

---

## 2. Pending Modules (Milestones M3–M9)

| Milestone | Modules | Status |
| --- | --- | --- |
| M1/M2 (External Config) | Live Google OAuth callback, live Resend email delivery, private object storage for progress photos | Pending Credentials |
| M3 | `FoodItems` (IFCT 2017/USDA), Food Tracker, custom foods/favorites/frequent, AI Diet Planner (Indian/Odisha/veg/vegan/egg/non-veg/budget) | Not Started |
| M4 | AI Health Coach & `DailyHealthOrchestrator` | Not Started |
| M5 | Voice-based health logging & AI Food Photo Recognition | Not Started |
| M6 | Unified `HealthTimeline` (`HealthEvents` + `OutboxEvents`) & Notification Engine (FCM + Render Cron Jobs) | Not Started |
| M7 | Activity (manual + wearable adapter), Workouts, Sleep, Habits, Journal, Health Documents, Grocery Planner | Not Started |
| M8 | Analytics, Reports (PDF/CSV), full Admin Console, SaaS readiness | Not Started |
| M9 | Security audit, Playwright E2E suite, `docs/*`, Render production launch | Not Started |

---

## 3. API Implementation Status

| Prefix | Status | Notes |
| --- | --- | --- |
| `GET /api/health`, `GET /api/ready` | **Complete** | Tested with Supertest |
| `/api/v1/auth` | **Complete (core)** | Google OAuth `/google` returns honest `503` until configured |
| `/api/v1/users` | **Complete** | Export/delete cascades `users`, `health_profiles`, `weight_logs`, `body_measurements`, `health_calculation_snapshots` |
| `/api/v1/health` | **Complete** | `/profile`, `/onboarding`, `/calculations`, `/calculations/recalculate`, `/calculations/history` |
| `/api/v1/weight` | **Complete (core)** | `/logs`, `/summary`, `/measurements`; `/photos` returns honest `503 STORAGE_NOT_CONFIGURED` |
| Remaining 18 prefixes | Not Started | Planned M3–M8 |

---

## 4. Database Implementation Status (MongoDB / Mongoose)

| Collection | Status | Indexes Verified |
| --- | --- | --- |
| `users` | **Complete** | Unique `email`, partial unique `googleSub`, `status+role`, `refreshSessions.tokenHash` |
| `health_profiles` | **Complete** | Unique `userId` |
| `health_calculation_snapshots` | **Complete** | `userId+calculatedAt` |
| `weight_logs` | **Complete** | `userId+loggedAt`, `userId+dateLocal` |
| `body_measurements` | **Complete** | `userId+recordedAt` |
| `audit_logs` | **Complete** | `createdAt`, `actorUserId+createdAt` |
| Remaining 23+ collections | Not Started | Planned M3–M8 |

---

## 5. Test Results (Latest Run — 2027-01-01)

| Suite | Command | Result |
| --- | --- | --- |
| Shared build & full typecheck | `npm run build:shared && npm run typecheck` | **PASS** (exit 0) |
| API production build | `npm run build:api` | **PASS** (exit 0) |
| Web production build (PWA) | `npm run build:web` | **PASS** (exit 0, `sw.js` + `manifest.webmanifest`) |
| API Unit & Integration (Jest + Supertest + `mongodb-memory-server`) | `npm run test:api` | **PASS** — **3/3 suites, 13/13 tests passed** |
| Web UI (Jest + React Testing Library) | `npm run test:web` | **PASS** — **2/2 suites, 3/3 tests passed** |
| Playwright E2E | — | Not Started (M9) |

---

## 6. External Integrations

| Service | Purpose | Status | Notes |
| --- | --- | --- | --- |
| GitHub (`sudhansu97ssp/fitmind-ai`) | Source control & CI | Connected (Private) | `main` up to date |
| MongoDB Atlas | Production Replica Set DB | Pending Configuration | Local dev server uses `dev-inmemory.ts` (`mongodb-memory-server`) until `MONGODB_URI` is set |
| Google Gemini API | AI modules (M3–M7) | Pending Configuration | Needs `GEMINI_API_KEY` |
| Email Provider (Resend) | Email verify & password reset | Pending Key | Returns `console_not_sent` honestly |
| Google OAuth 2.0 | Social login | Pending Configuration | Hidden on login until configured |
| Private Object Storage / Cloudinary | Progress photos, food photos, PDFs | Pending Configuration | `/api/v1/weight/photos` returns `503 STORAGE_NOT_CONFIGURED` |
| Firebase Cloud Messaging | Web Push (M6) | Pending Configuration | Needs Firebase creds |
| Render | Hosting (Static + Web + Crons) | Blueprint Ready | `render.yaml` committed |

---

## 7. Known Issues & Notes

1. **Bundle size warning (Vite):** Bundle grew to ~1.37 MB (406 kB gzip) after adding Recharts — route-level `React.lazy` code splitting recommended before M3.
2. **Recharts v2 deprecation:** Upgrade to Recharts v3 when convenient.
3. **Ephemeral local dev DB:** Without `apps/api/.env` `MONGODB_URI`, the local dev runner uses `mongodb-memory-server` (data resets on API restart). Guarded to throw immediately if `NODE_ENV=production`.

---

## 8. Deployment Status

| Environment | Frontend | API | Database | Status |
| --- | --- | --- | --- | --- |
| Local | `http://localhost:5173` | `http://localhost:4000` (Swagger `/api/docs`) | Ephemeral `mongodb-memory-server` | Running for local preview |
| Production (Render) | Static Site (blueprint ready) | Web Service (blueprint ready) | MongoDB Atlas | Not Deployed |
