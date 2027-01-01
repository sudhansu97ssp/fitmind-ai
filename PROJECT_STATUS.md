# FitMind AI — Project Status

> **Last Updated:** 2027-01-01  
> **Current Phase:** Pre-Milestone 1 (Architecture Planning & Repo Bootstrap)  
> **Policy:** No feature is marked `Complete` merely because its UI exists. A module is `Complete` only when its database schema, backend API, validation/auth, UI integration, error/empty states, and automated tests all pass.

---

## Overall Summary

| Track | Status | Notes |
| --- | --- | --- |
| Repository & GitHub | Complete | Created private repo `sudhansu97ssp/fitmind-ai` and pushed baseline docs on `main` |
| Master Specification | **Blocked / Missing** | FitMind AI master specification document has not yet been provided |
| Architecture Approval | **Pending Review** | Draft 10-point plan committed in `ARCHITECTURE_PLAN.md`; awaiting spec & sign-off |
| Application Code | Not Started | Intentionally held until architecture approval |
| Automated Tests | Not Started | Planned in Milestone 1+ |
| Render Deployment | Not Started | Planned via `render.yaml` Blueprint |

---

## 1. Completed Modules

_None yet._ Only repository bootstrap documentation (`README.md`, `.gitignore`, `ARCHITECTURE_PLAN.md`, `PROJECT_STATUS.md`) has been created.

---

## 2. Pending Modules

| Milestone | Module | Status | Acceptance Criteria |
| --- | --- | --- | --- |
| M1 | Monorepo Foundation & CI | Not Started | Workspaces, TypeScript strict, ESLint/Prettier, GitHub Actions, health endpoints, Render Blueprint skeleton |
| M1 | Design System & SaaS Shell | Not Started | Tokens, dark/light theme, core UI primitives, responsive app shell (sidebar/topbar/command bar) |
| M2 | Auth, RBAC & Onboarding | Not Started | Argon2id signup/login, rotating refresh cookies, logout/reuse detection, Google OAuth, profile & goal onboarding |
| M3 | Core Fitness & Workout Engine | Not Started | Exercise catalog, workout plans, active session logger, PRs, history & analytics queries |
| M3 | Nutrition & Hydration Tracking | Not Started | Food/meal logging, daily macro targets, water tracking, trend rollups |
| M3 | Mind, Mood, Sleep & Habits | Not Started | Check-ins, mood/stress/energy, sleep logs, habit streaks, journal entries |
| M4 | Gemini AI Coaching & Generation | Not Started | `@google/genai` adapter, structured workout/meal plan generation, streaming AI Coach chat, quotas, guardrails, telemetry |
| M5 | SaaS Billing, Quotas & Admin | Not Started | Plan entitlements, usage meters, Stripe webhook readiness (if required by spec), admin console & audit logs |
| M6 | QA, Hardening & Production Launch | Not Started | Unit/integration/E2E tests, load & security checks, Render deploy verified end-to-end |

---

## 3. API Implementation Status

| Domain | Planned Endpoints | Status | Tests |
| --- | --- | --- | --- |
| Health | `GET /health/live`, `GET /health/ready` | Not Started | — |
| Auth | `/api/v1/auth/*` (register, login, refresh, logout, OAuth, me, password reset) | Not Started | — |
| Users & Onboarding | `/api/v1/users/me`, `/api/v1/onboarding` | Not Started | — |
| Dashboard | `GET /api/v1/dashboard/summary` | Not Started | — |
| Workouts & Exercises | `/api/v1/exercises/*`, `/api/v1/workout-plans/*`, `/api/v1/workouts/*` | Not Started | — |
| Nutrition & Hydration | `/api/v1/nutrition/*`, `/api/v1/hydration/*` | Not Started | — |
| Wellness & Habits | `/api/v1/check-ins/*`, `/api/v1/sleep/*`, `/api/v1/habits/*`, `/api/v1/journal/*` | Not Started | — |
| Progress & Metrics | `/api/v1/measurements/*`, `/api/v1/analytics/*` | Not Started | — |
| Gemini AI | `/api/v1/ai/chat`, `/api/v1/ai/plans/generate`, `/api/v1/ai/meals/analyze`, `/api/v1/ai/insights`, `/api/v1/ai/usage` | Not Started | — |
| Billing & Admin | `/api/v1/billing/*`, `/api/v1/admin/*` | Not Started | — |

---

## 4. Database Implementation Status

| Component | Status | Notes |
| --- | --- | --- |
| Prisma Schema | Not Started | Draft ERD defined in `ARCHITECTURE_PLAN.md` |
| Initial Migration | Not Started | Awaits M1 approval |
| Seed Data | Not Started | Exercise catalog, baseline wellness tags, demo SaaS plans |
| Indexes & Constraints | Not Started | Composite `(user_id, logged_at)` indexes planned |

---

## 5. Test Results

| Suite | Status | Coverage / Notes |
| --- | --- | --- |
| Unit Tests (`vitest`) | Not Run | No source files yet |
| API Integration Tests (`supertest` + test DB) | Not Run | No API routes yet |
| E2E Tests (`playwright`) | Not Run | No UI pages yet |
| Lint / Typecheck / Build | Not Run | No packages configured yet |

---

## 6. External Integrations

| Service | Purpose | Status | Notes |
| --- | --- | --- | --- |
| GitHub (`sudhansu97ssp/fitmind-ai`) | Source control & CI | Connected (Private) | Created and pushed `main`; GitHub Actions CI pending M1 |
| Google Gemini API (`@google/genai`) | AI Coach, plan generation, meal parsing, weekly insights | Not Configured | Requires `GEMINI_API_KEY` |
| Render | Hosting (Static Site + Web Service + Managed Postgres) | Not Configured | Blueprint planned in `render.yaml` |
| Google OAuth 2.0 | Social sign-in | Not Configured | Optional/pending spec confirmation |
| Email Provider (Resend / Postmark) | Verification, password reset, digests | Not Configured | Pending spec confirmation |
| Stripe (Billing) | SaaS subscriptions & webhooks | Not Configured | Pending spec confirmation |
| Object Storage (S3/R2) | Avatars / progress photos | Not Configured | Pending spec confirmation |

---

## 7. Known Issues & Blockers

1. **BLOCKER — Missing Master Specification:** The FitMind AI master specification document was not present in `d:\App` or in any existing `sudhansu97ssp` GitHub repository. All product-specific details in `ARCHITECTURE_PLAN.md` are marked `[DRAFT — PENDING SPEC]` and must be reconciled once the specification is supplied.
2. **Environment Tooling Note:** Local environment has `git`, Node `v24.21.0`, and npm `11.19.0`. `pnpm` and a usable `python` binary are not installed; plan uses npm workspaces + Node/TypeScript end-to-end.

---

## 8. Deployment Status

| Environment | Frontend URL | API URL | Database | Status |
| --- | --- | --- | --- | --- |
| Local | — | — | — | Not Started |
| Staging / PR Preview | — | — | — | Not Configured |
| Production (Render) | — | — | — | Not Deployed |
