# FitMind AI — Project Status

> **Last Updated:** 2027-01-01  
> **Current Phase:** M0 — Master Specification Reconciled (Awaiting Architecture Approval)  
> **Repository:** https://github.com/sudhansu97ssp/fitmind-ai (Private)  
> **Policy:** No feature is marked `Complete` merely because its UI exists. A module is `Complete` only when its Mongoose schema, backend API, validation/auth/ownership checks, frontend integration, loading/empty/error states, and automated tests all pass.

---

## Overall Summary

| Track | Status | Notes |
| --- | --- | --- |
| Repository & GitHub | Complete | `sudhansu97ssp/fitmind-ai` created (private) and synced on `main` |
| Master Specification | Received & Reconciled | Full NestJS + MongoDB Atlas + MUI + Gemini + Render spec applied |
| Architecture Approval | **Pending Sign-off** | Reconciled plan in `ARCHITECTURE_PLAN.md`; awaiting approval to start M1 |
| Application Code | Not Started | Held until architecture approval per instructions |
| Automated Tests | Not Started | Jest, React Testing Library, and Playwright planned from M1 |
| Render Deployment | Not Started | `render.yaml` blueprint planned for M1/M9 |

---

## 1. Completed Modules

_None yet._ Only repository bootstrap and architecture documentation (`README.md`, `.gitignore`, `ARCHITECTURE_PLAN.md`, `PROJECT_STATUS.md`) are committed.

---

## 2. Pending Modules (Milestones M1–M9)

| Milestone | Modules | Status |
| --- | --- | --- |
| M1 | Monorepo foundation, NestJS + Mongoose + Atlas, Auth (JWT/refresh rotation/verify/reset/OAuth/sessions), Users/Consents, MUI Emerald/Teal theme + PWA shell, `/api/health`, `/api/ready`, `render.yaml` | Not Started |
| M2 | `HealthCalculationService` (BMI/BMR/TDEE/macros/safety), Health Profile, Weight Tracker, Body Measurements, Plateau analysis, Progress photos, Dashboard | Not Started |
| M3 | `FoodItems` (IFCT 2017/USDA), Food Tracker, custom foods/favorites/frequent, AI Diet Planner (Indian/Odisha/veg/vegan/egg/non-veg/budget) | Not Started |
| M4 | AI Health Coach (conversations, history, feedback, quotas) & `DailyHealthOrchestrator` (cached/fingerprint/safety/completions) | Not Started |
| M5 | Voice-based health logging (STT → intent → confirmation) & AI Food Photo Recognition (multimodal → editable confirm → image delete) | Not Started |
| M6 | Unified `HealthTimeline` (`HealthEvents` + `OutboxEvents` + reconciliation) & Notification Engine (FCM Web Push, quiet hours, tz, Render Cron Jobs) | Not Started |
| M7 | Activity (manual + Health Connect/wearable adapter), Workouts, Sleep, Habits & streaks, Health Journal, Health Documents (private PDF + AI lab extraction), Grocery Planner | Not Started |
| M8 | Daily/Weekly/Monthly Analytics, Reports (PDF & CSV exports), Admin Console, SaaS readiness, GDPR export & account deletion | Not Started |
| M9 | Security/auth audit, full Jest + RTL + Playwright tests, `docs/*` runbooks, Render production deploy & smoke check | Not Started |

---

## 3. API Implementation Status (22 Route Groups + Health Probes)

| Prefix | Status | Tests |
| --- | --- | --- |
| `GET /api/health`, `GET /api/ready` | Not Started | — |
| `/api/v1/auth` | Not Started | — |
| `/api/v1/users` | Not Started | — |
| `/api/v1/health` | Not Started | — |
| `/api/v1/weight` | Not Started | — |
| `/api/v1/diet` | Not Started | — |
| `/api/v1/food` | Not Started | — |
| `/api/v1/food-recognition` | Not Started | — |
| `/api/v1/voice` | Not Started | — |
| `/api/v1/water` | Not Started | — |
| `/api/v1/activity` | Not Started | — |
| `/api/v1/workouts` | Not Started | — |
| `/api/v1/sleep` | Not Started | — |
| `/api/v1/ai-coach` | Not Started | — |
| `/api/v1/orchestrator` | Not Started | — |
| `/api/v1/timeline` | Not Started | — |
| `/api/v1/notifications` | Not Started | — |
| `/api/v1/journal` | Not Started | — |
| `/api/v1/habits` | Not Started | — |
| `/api/v1/analytics` | Not Started | — |
| `/api/v1/reports` | Not Started | — |
| `/api/v1/documents` | Not Started | — |
| `/api/v1/admin` | Not Started | — |

---

## 4. Database Implementation Status (29 MongoDB Collections)

All 29 collections are **Designed** in `ARCHITECTURE_PLAN.md` and **Not Started** in code:

- `Users`, `HealthProfiles`, `WeightLogs`, `BodyMeasurements`, `MealPlans`, `FoodLogs`, `FoodItems`, `Recipes`, `WaterLogs`, `ActivityLogs`, `Workouts`, `SleepLogs`, `HealthJournals`, `Habits`, `HabitLogs`, `AIConversations`, `AIMessages`, `AIRecommendations`, `HealthEvents`, `Notifications`, `NotificationPreferences`, `NotificationSubscriptions`, `HealthDocuments`, `VoiceLogs`, `FoodRecognitionJobs`, `DailyHealthSummaries`, `WeeklyReports`, `OutboxEvents`, `AuditLogs`.

---

## 5. Test Results

| Suite | Tool | Status | Notes |
| --- | --- | --- | --- |
| Backend Unit & Integration | Jest (+ `mongodb-memory-server`) | Not Run | No app code yet |
| Frontend Component & Integration | React Testing Library + Jest | Not Run | No app code yet |
| End-to-End | Playwright | Not Run | No app code yet |
| Lint / Typecheck / Production Builds | ESLint / tsc / Vite / Nest | Not Run | No packages yet |

---

## 6. External Integrations

| Service | Purpose | Status | Notes |
| --- | --- | --- | --- |
| GitHub (`sudhansu97ssp/fitmind-ai`) | Source control & CI | Connected (Private) | `main` pushed; GitHub Actions pending M1 |
| MongoDB Atlas | Primary DB (Replica Set) | Pending Configuration | Requires `MONGODB_URI` |
| Google Gemini API | Coach, diet, orchestrator, vision, voice/doc extraction | Pending Configuration | Requires `GEMINI_API_KEY` |
| Firebase Cloud Messaging (FCM) | Web Push notifications | Pending Configuration | Requires Firebase project + VAPID key |
| Private Object Storage / Cloudinary | Progress photos, food photos, private medical PDFs | Pending Configuration | Provider choice pending confirmation |
| Email Provider (Resend / Postmark) | Email verification, password reset | Pending Configuration | Provider choice pending confirmation |
| Google OAuth 2.0 | Social sign-in | Pending Configuration | Requires OAuth client ID/secret |
| Trusted Food DB (IFCT 2017 / USDA FDC) | Grounded nutrition values | Pending Selection/Seed | Plan: local IFCT seed + optional USDA API |
| Render | Static Site + Web Service + Cron Jobs | Pending Deployment | Blueprint defined in `ARCHITECTURE_PLAN.md` |

---

## 7. Known Issues & Open Decisions

1. **Architecture Approval Gate:** Waiting on user approval of reconciled NestJS + MongoDB Atlas + MUI plan before starting M1.
2. **Storage Privacy Decision:** Confirm private S3/R2 bucket (recommended for medical PDFs) vs. authenticated Cloudinary signed URLs.
3. **Email Provider Decision:** Master spec requires email verification & password reset, but does not name a provider (recommend Resend).
4. **STT Provider Decision:** Confirm default voice transcription provider (recommend Gemini audio w/ Web Speech API fallback).
5. **Android Health Connect Constraint:** On-device Android SDK cannot be accessed directly from a web/PWA browser; will ship behind a `WearableAdapter` interface with manual import until a native companion bridge exists.
6. **Cookie Domain Topology:** Confirm custom sibling subdomains (`app.*` + `api.*`) on Render to avoid third-party cookie restrictions in Safari/ITP.
7. **Tooling Note:** Local environment has `git`, Node `v24.21.0`, npm `11.19.0`; `pnpm` and `python` are not installed. Uses npm workspaces end-to-end.

---

## 8. Deployment Status

| Environment | Frontend URL | API URL | Database | Cron Jobs | Status |
| --- | --- | --- | --- | --- | --- |
| Local | — | — | — | — | Not Started |
| Production (Render) | — | — | MongoDB Atlas | 4 planned | Not Deployed |
