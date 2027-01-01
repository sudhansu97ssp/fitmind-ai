# FitMind AI — Project Status

> **Last Updated:** 2027-01-01  
> **Current Phase:** Milestone 3 Complete (Verified Locally, Live Gemini Confirmed)  
> **Repository:** https://github.com/sudhansu97ssp/fitmind-ai (Private)  
> **Policy:** No feature is marked `Complete` merely because its UI exists. A module is `Complete` only when its Mongoose schema, backend API, validation/auth/ownership checks, frontend integration, loading/empty/error states, and automated tests all pass.

---

## Overall Summary

| Track | Status | Notes |
| --- | --- | --- |
| Repository & GitHub | Complete | `sudhansu97ssp/fitmind-ai` (private), `main` synced |
| M1 Foundation, Auth, Users & Profile | Complete (core) | Google OAuth callback & live Resend email pending credentials |
| M2 Health Calculations, Weight & Dashboard | Complete | Unit + integration tested; progress photos honestly return `503` until storage configured |
| M3 Food DB, Water Tracker & AI Diet Planner | **Complete** | IFCT/Odisha seed + Gemini `gemini-3.5-flash-lite` verified live + Jest/Supertest passing |
| M4–M9 Modules | Not Started | Planned incrementally per roadmap |
| Render Deployment | Config Ready | `render.yaml` & `.github/workflows/ci.yml` committed; not yet deployed live |

---

## 1. Completed Modules

| Milestone | Module | Verification |
| --- | --- | --- |
| M1 | Monorepo, NestJS Core, `AuditLogs`, `Auth`, `Users`, `HealthProfile` & Onboarding, MUI Emerald/Teal PWA Shell | Builds + Jest/Supertest + RTL passing |
| M2 | Deterministic `HealthCalculationService`, `WeightLogs`, `BodyMeasurements`, plateau/trend analysis, conservative scenarios, Recharts UI | 6 unit tests + integration tests passing |
| M3 | `GeminiAiProvider` (`@google/genai`, structured JSON + Zod validation + bounded retry + token/cost logging to `ai_usage_logs`) | **Live Gemini smoke test OK** (`gemini-3.5-flash-lite`) + mocked unit/error tests |
| M3 | `FoodItems` (33 curated Odisha/Pan-India/IFCT/USDA entries, idempotent seed, barcode lookup ready, custom foods, favorites, frequent) & `FoodLogs` (CRUD + daily macro/calorie totals) | Jest + Supertest + isolation tests passing |
| M3 | `WaterLogs` & `WaterGoal` (quick-add, custom ml, configurable target, 14-day history) | Jest + Supertest passing |
| M3 | AI Diet Planner (`MealPlans`, daily/weekly, Odisha/Indian/budget/high-protein, meal regeneration, grocery list, planned-vs-actual diff, consent-gated, `ai_estimated` disclaimer) | Jest + Supertest (consent 403, invalid AI 502, valid plan 201) |
| M3 | UI: `FoodTrackerPage`, `WaterTrackerPage`, `DietPlannerPage`, Dashboard live calories/protein/water strip | `vite build` + PWA + `typecheck` passing |
| M3 | GDPR export & account deletion cascade updated (`version: 3`) | Verified (`food_logs`, `water_logs`, `meal_plans` included/deleted) |

---

## 2. Pending Modules (Milestones M4–M9)

| Milestone | Modules | Status |
| --- | --- | --- |
| M1/M2 (External Config) | Live Google OAuth callback, live Resend email delivery, private object storage | Pending Credentials |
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
| `/api/v1/auth` | **Complete (core)** | Google OAuth pending creds |
| `/api/v1/users` | **Complete** | Export v3 & cascading delete across M1–M3 |
| `/api/v1/health` | **Complete** | Profile, onboarding, calculations & snapshot history |
| `/api/v1/weight` | **Complete (core)** | Logs, summary, measurements; `/photos` returns `503` until storage configured |
| `/api/v1/food` | **Complete** | Search, barcode lookup, custom, favorites, frequent, logs & daily totals |
| `/api/v1/water` | **Complete** | Summary, logs, delete, goal |
| `/api/v1/diet` | **Complete** | AI status, generate daily/weekly, regenerate meal, compare, delete |
| Remaining 15 prefixes | Not Started | Planned M4–M8 |

---

## 4. Database Implementation Status (MongoDB / Mongoose)

| Collection | Status | Indexes Verified |
| --- | --- | --- |
| `users` | **Complete** | Unique `email`, partial unique `googleSub`, `status+role`, `refreshSessions.tokenHash` |
| `health_profiles` | **Complete** | Unique `userId` |
| `health_calculation_snapshots` | **Complete** | `userId+calculatedAt` |
| `weight_logs` | **Complete** | `userId+loggedAt`, `userId+dateLocal` |
| `body_measurements` | **Complete** | `userId+recordedAt` |
| `food_items` | **Complete** | Text `(name, aliases)`, `isSystem+region`, partial unique `barcode` |
| `food_logs` | **Complete** | `userId+dateLocal`, `userId+loggedAt` |
| `food_favorites` | **Complete** | Unique `userId+foodItemId` |
| `water_logs`, `water_goals` | **Complete** | `userId+dateLocal`, unique `userId` |
| `meal_plans` | **Complete** | `userId+createdAt` |
| `ai_usage_logs` | **Complete** | `userId+createdAt` |
| `audit_logs` | **Complete** | `createdAt`, `actorUserId+createdAt` |

---

## 5. Test Results (Latest Run — 2027-01-01)

| Suite | Result |
| --- | --- |
| `build:shared` & `typecheck` (API + Web) | **PASS** (exit 0) |
| `build:api` (`nest build`) | **PASS** (exit 0) |
| `build:web` (`vite build` + PWA) | **PASS** (exit 0, `sw.js` + `manifest.webmanifest`) |
| `test:api` (Jest + Supertest + `mongodb-memory-server`) | **PASS** — **4/4 suites, 16/16 tests passed** |
| `test:web` (Jest + React Testing Library) | **PASS** — **2/2 suites, 3/3 tests passed** |
| Live Gemini smoke test (`gemini-3.5-flash-lite`) | **PASS** — replied `OK` |

---

## 6. External Integrations

| Service | Purpose | Status | Notes |
| --- | --- | --- | --- |
| GitHub (`sudhansu97ssp/fitmind-ai`) | Source control & CI | Connected (Private) | `main` up to date |
| Google Gemini API | AI Diet Planner & upcoming M4–M7 | **Configured & Live Verified** | `GEMINI_API_KEY` stored only in gitignored `apps/api/.env`; model `gemini-3.5-flash-lite` |
| MongoDB Atlas | Production Replica Set DB | Pending Configuration | Local dev server uses `mongodb-memory-server` until `MONGODB_URI` is set |
| Email Provider (Resend) | Verify & reset emails | Pending Key | Honestly reports `console_not_sent` |
| Google OAuth 2.0 | Social login | Pending Configuration | Hidden until configured |
| Private Object Storage / Cloudinary | Photos & PDFs | Pending Configuration | Returns `503 STORAGE_NOT_CONFIGURED` |
| Firebase Cloud Messaging | Web Push (M6) | Pending Configuration | Pending Firebase project |
| Render | Hosting | Blueprint Ready | `render.yaml` committed |

---

## 7. Known Issues & Notes

1. **Gemini model availability:** Legacy `gemini-2.5-flash` returned HTTP 404 for this key; default models updated to **`gemini-3.5-flash-lite`** (verified `OK`). `gemini-3.5-flash` had a transient HTTP 503 during probing.
2. **Rotate Gemini API key:** Because the key was pasted in chat during dev, rotate it in Google AI Studio before production deployment.
3. **Vite bundle size:** ~1.40 MB (413 kB gzip) — route-level `React.lazy` splitting recommended next.
4. **Local ephemeral MongoDB:** Add `MONGODB_URI` in `apps/api/.env` for persistent Atlas storage.

---

## 8. Deployment Status

| Environment | Frontend | API | Database | Status |
| --- | --- | --- | --- | --- |
| Local | `http://localhost:5173` | `http://localhost:4000` | Ephemeral `mongodb-memory-server` | Restarting with M3 |
| Production (Render) | Static Site (blueprint ready) | Web Service (blueprint ready) | MongoDB Atlas | Not Deployed |
