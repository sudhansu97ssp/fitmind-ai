# FitMind AI — Project Status

> **Last Updated:** 2027-01-01  
> **Current Phase:** Milestone 1 Complete (Verified Locally) — Ready for Milestone 2  
> **Repository:** https://github.com/sudhansu97ssp/fitmind-ai (Private)  
> **Policy:** No feature is marked `Complete` merely because its UI exists. A module is `Complete` only when its Mongoose schema, backend API, validation/auth/ownership checks, frontend integration, loading/empty/error states, and automated tests all pass.

---

## Overall Summary

| Track | Status | Notes |
| --- | --- | --- |
| Repository & GitHub | Complete | `sudhansu97ssp/fitmind-ai` (private), `main` synced |
| Master Specification | Reconciled | NestJS + MongoDB Atlas/Mongoose + React 19/MUI/PWA + Gemini + Render |
| M1 Foundation & Auth | **Complete (core)** | Verified builds + Jest/RTL tests; Google OAuth callback & live Resend email require credentials |
| M2–M9 Modules | Not Started | Planned incrementally per roadmap |
| Render Deployment | Config Ready | `render.yaml` & `.github/workflows/ci.yml` committed; not yet deployed live |

---

## 1. Completed Modules

| Milestone | Module | Verification |
| --- | --- | --- |
| M1 | Monorepo Foundation (`@fitmind/shared`, `@fitmind/api`, `@fitmind/web`) | `build:shared`, `typecheck`, `build:api`, `build:web` (PWA generated) all exit 0 |
| M1 | NestJS Core Infrastructure (`env.config`, `CorrelationIdMiddleware`, `ResponseEnvelopeInterceptor`, `AllExceptionsFilter`, `ZodValidationPipe`, Helmet, CORS, Throttler, Swagger, `/api/health`, `/api/ready`) | Verified via Jest + Supertest |
| M1 | `AuditLogs` collection & `AuditService` (with sensitive field redaction) | Active across auth/user/profile mutations |
| M1 | `Auth` (register, login, logout, rotating refresh token cookie w/ reuse-detection family revocation, active sessions list/revoke, email verify token, forgot/reset password, suspension enforcement) | Verified via Jest + Supertest (`mongodb-memory-server`) |
| M1 | `Users` (`GET/PATCH /me`, granular `consents`, GDPR JSON export, cascading account deletion) | Verified via Jest + Supertest (including user isolation & consent gating) |
| M1 | `HealthProfile` & Onboarding Wizard (incl. Odisha/Indian cuisines, allergies, sleep/workout schedules, separately-consented `pregnancyOrNursing`) | Verified end-to-end (Mongoose + API + React Hook Form/Zod UI) |
| M1 | MUI Emerald/Teal SaaS Design System & PWA Shell (Dark/Light toggle, responsive drawer, Landing, Auth suite, Onboarding, Dashboard, Health Profile, Settings, honest M2–M8 roadmap routes, Admin shell stub) | `vite build` + PWA `sw.js` + Jest/RTL (3/3 passed) |

---

## 2. Pending Modules (Milestones M2–M9)

| Milestone | Modules | Status |
| --- | --- | --- |
| M1 (External Config) | Live Google OAuth callback token exchange & live Resend email delivery | Pending Credentials |
| M2 | `HealthCalculationService` (BMI/BMR/TDEE/macros/safety), Weight Tracker, Body Measurements, Plateau analysis, Progress photos, Dashboard metrics | Not Started |
| M3 | `FoodItems` (IFCT 2017/USDA), Food Tracker, custom foods/favorites/frequent, AI Diet Planner (Indian/Odisha/veg/vegan/egg/non-veg/budget) | Not Started |
| M4 | AI Health Coach & `DailyHealthOrchestrator` (cached/fingerprint/safety/completions) | Not Started |
| M5 | Voice-based health logging & AI Food Photo Recognition | Not Started |
| M6 | Unified `HealthTimeline` (`HealthEvents` + `OutboxEvents` + reconciliation) & Notification Engine (FCM Web Push + Render Cron Jobs) | Not Started |
| M7 | Activity (manual + wearable adapter), Workouts, Sleep, Habits, Health Journal, Health Documents, Grocery Planner | Not Started |
| M8 | Analytics, Reports (PDF/CSV), full Admin Console, SaaS readiness | Not Started |
| M9 | Security audit, Playwright E2E suite, `docs/*`, live Render deployment | Not Started |

---

## 3. API Implementation Status

| Prefix | Status | Notes |
| --- | --- | --- |
| `GET /api/health`, `GET /api/ready` | **Complete** | Tested with Supertest |
| `/api/v1/auth` | **Complete (core)** | Google OAuth `/google` returns honest `503 OAUTH_NOT_CONFIGURED` until creds + callback exchange are configured |
| `/api/v1/users` | **Complete** | `/me`, `/me/consents`, `/me/export`, `DELETE /me` tested |
| `/api/v1/health` (profile & onboarding) | **Partial (M1)** | `/profile` (`GET/PUT/PATCH`) & `/onboarding` complete; `/calculations` planned in M2 |
| `/api/v1/weight` … `/api/v1/admin` (remaining 19 prefixes) | Not Started | Planned M2–M8 |

---

## 4. Database Implementation Status (MongoDB / Mongoose)

| Collection | Status | Indexes Verified |
| --- | --- | --- |
| `users` | **Complete** | Unique `email`, partial unique `googleSub` (`$type: 'string'`), `status+role`, `refreshSessions.tokenHash` |
| `health_profiles` | **Complete** | Unique `userId` |
| `audit_logs` | **Complete** | `createdAt`, `actorUserId+createdAt` |
| Remaining 26 collections | Not Started | Designed in `ARCHITECTURE_PLAN.md` (M2–M8) |

---

## 5. Test Results (Latest Run — 2027-01-01)

| Suite | Command | Result |
| --- | --- | --- |
| Shared build | `npm run build:shared` | **PASS** (exit 0) |
| API Typecheck & Build | `npm run typecheck -w @fitmind/api && npm run build:api` | **PASS** (exit 0) |
| Web Typecheck & Build (PWA) | `npm run typecheck -w @fitmind/web && npm run build:web` | **PASS** (exit 0, `sw.js` + `manifest.webmanifest` generated) |
| API Integration (Jest + Supertest + `mongodb-memory-server`) | `npm run test:api` | **PASS** (1 suite, **4/4 tests passed**) |
| Web Unit/UI (Jest + React Testing Library) | `npm run test:web` | **PASS** (2 suites, **3/3 tests passed**) |
| Playwright E2E | — | Not Started (planned M9 / post-atlas) |

### Bugs Found & Fixed During Testing
1. **MongoDB `sparse` unique index bug on `googleSub`:** Explicit `null` collided across email/password registrations causing `409 Conflict` for the 2nd user. Fixed with `default: undefined` + partial unique index (`partialFilterExpression: { googleSub: { $type: 'string' } }`).
2. **Test env initialization order:** Lazily imported `AppModule` inside `beforeAll()` after `mongodb-memory-server` sets `process.env.MONGODB_URI`.
3. **Missing `@testing-library/dom` peer dep:** Added explicitly to `@fitmind/web` `devDependencies`.

---

## 6. External Integrations

| Service | Purpose | Status | Notes |
| --- | --- | --- | --- |
| GitHub (`sudhansu97ssp/fitmind-ai`) | Source control & CI | Connected (Private) | `.github/workflows/ci.yml` added |
| MongoDB Atlas | Production Replica Set DB | Pending Configuration | Needs `MONGODB_URI` (local tests use `mongodb-memory-server`) |
| Google Gemini API | AI modules (M3–M7) | Pending Configuration | Needs `GEMINI_API_KEY` |
| Email Provider (Resend) | Email verify & password reset | Abstracted / Pending Key | Currently `console_not_sent` (never fakes delivery) |
| Google OAuth 2.0 | Social login | Pending Configuration | Hidden on Login UI until configured |
| Firebase Cloud Messaging | Web Push (M6) | Pending Configuration | Needs Firebase project + VAPID key |
| Private Object Storage / Cloudinary | Photos & PDFs (M2/M5/M7) | Pending Configuration | Needs provider choice & creds |
| Render | Hosting (Static + Web + Crons) | Blueprint Ready | `render.yaml` committed; not yet deployed |

---

## 7. Known Issues & Notes

1. **Bundle size warning (Vite):** Initial single JS bundle is ~897 kB (279 kB gzip) due to MUI + React Router + TanStack Query. Route-level `React.lazy` code splitting should be added as M2–M4 pages land.
2. **Recharts deprecation warning:** Installed `recharts@2.15.4` (upgrade candidate to v3 before heavy charting in M2).
3. **`npm` install-scripts warning:** `esbuild`, `@scarf/scarf`, and `mongodb-memory-server` install scripts were skipped by npm 11 `allowScripts`; API tests still ran and downloaded/launched MongoDB cleanly.
4. **Live Google OAuth callback:** `/api/v1/auth/google` redirect endpoint is scaffolded (honest `503` if unconfigured); full OAuth callback token exchange completes once Google creds are supplied.

---

## 8. Deployment Status

| Environment | Frontend | API | Database | Status |
| --- | --- | --- | --- | --- |
| Local | Vite dev `:5173` (build verified) | NestJS `:4000` (build verified) | `mongodb-memory-server` (tests pass) | Verified locally |
| Production (Render) | Static Site (blueprint ready) | Web Service (blueprint ready) | MongoDB Atlas | Not Deployed |
