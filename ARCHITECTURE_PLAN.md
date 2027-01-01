# FitMind AI — Architecture & Implementation Plan

> [!IMPORTANT]
> **DRAFT — PENDING MASTER SPECIFICATION & APPROVAL**  
> The FitMind AI master specification document was not present in `d:\App` or on GitHub (`sudhansu97ssp`). No application code has been written yet. Every product-specific assumption below is marked `[DRAFT — PENDING SPEC]` and must be reconciled against the actual master specification before Milestone 1 starts.

---

## 1. Proposed Architecture

FitMind AI is structured as a **modular monolith** inside a TypeScript **npm workspaces** monorepo — maximizing velocity, strict end-to-end type safety, simple Render operations, and a clean extraction path for background workers or services as scale grows.

```mermaid
flowchart LR
    User["Browser / PWA Client"] --> Web["fitmind-web\n(React 19 + Vite + TS)\nRender Static Site / CDN"]
    Web -->|HTTPS REST + SSE| Api["fitmind-api\n(Node 24 + Express 5 + TS)\nRender Web Service"]
    Api --> DB["fitmind-db\n(PostgreSQL 16 + Prisma)\nRender Managed Postgres"]
    Api -.->|Phase 2 / Scale| Redis["fitmind-redis\n(Rate limits, cache, BullMQ)\nRender Key Value"]
    Api --> Gemini["Google Gemini API\n(@google/genai)\nStructured JSON + SSE"]
    Api -.->|Optional per spec| Ext["Stripe / OAuth / Email / S3-R2"]
    Redis -.-> Worker["fitmind-worker\n(Digests, reminders, jobs)"]
```

### Key Technology Decisions
| Layer | Choice | Rationale |
| --- | --- | --- |
| Monorepo | npm workspaces | Native to installed Node `v24.21.0` / npm `11.19.0`; zero extra toolchain needed |
| Frontend | React 19 + TypeScript + Vite + React Router v7 | Fast builds, crisp SPA UX for authenticated SaaS, zero-cost CDN hosting on Render |
| State / Data | TanStack Query v5 + Zustand (UI-only state) | Predictable server-cache invalidation, optimistic updates, minimal boilerplate |
| Styling & UI | Tailwind CSS v4 + Radix UI / shadcn-style primitives + Lucide + Framer Motion + Recharts | Production-grade accessible components, consistent token system, smooth SaaS micro-interactions |
| Validation & Contracts | Zod (`packages/shared`) | Single source of truth for request/response schemas, forms, and AI output validation |
| Backend API | Node 24 LTS + TypeScript + Express 5 | Mature middleware ecosystem, low cognitive load, clean error forwarding for async handlers |
| ORM & Database | Prisma ORM + PostgreSQL 16 | Strict typed queries, safe migrations, strong relational integrity for longitudinal fitness/wellness logs |
| AI SDK | Official `@google/genai` SDK | Structured outputs (`responseSchema`), streaming SSE, model routing (`flash` vs `pro`) |
| Logging & Observability | Pino structured JSON logs + request IDs + Sentry hook | Production traceability without leaking PII/tokens |
| Testing | Vitest (unit/API) + Supertest + Playwright (E2E) | Fast feedback loop and real end-to-end verification before marking any feature complete |

### SaaS Design System & Visual Identity `[PROPOSED]`
- **Aesthetic:** Precision Wellness SaaS (Linear / Stripe / Whoop sensibility) — calm, focused, high-density clarity without clutter, dark-first with a full light-mode parity toggle.
- **Typography:**
  - Display / Headings: `Plus Jakarta Sans` (600/700, tight tracking)
  - Body / UI: `Inter` (400/500/600)
  - Metrics / Timers / KPIs: `JetBrains Mono` or `Inter` with `font-variant-numeric: tabular-nums`
- **Color Palette (Semantic CSS Variables):**
  - **Dark Mode (Default):** Canvas `#090D16` · Surface `#111827` · Elevated `#182235` · Border `rgba(255,255,255,0.08)` · Text Primary `#F8FAFC` · Muted `#94A3B8`
  - **Light Mode:** Canvas `#F8FAFC` · Surface `#FFFFFF` · Elevated `#F1F5F9` · Border `#E2E8F0` · Text Primary `#0F172A` · Muted `#475569`
  - **Primary Brand (Vitality Emerald):** `#10B981` (hover `#059669`, subtle tint `rgba(16,185,129,0.14)`)
  - **AI / Mind Accent (Calm Indigo):** `#6366F1` (hover `#4F46E5`, subtle tint `rgba(99,102,241,0.14)`)
  - **Semantic Status:** Success `#22C55E` · Recovery/Warning `#F59E0B` · Alert/Danger `#EF4444` · Hydration/Info `#0EA5E9`
- **Design Consistency Rules:** 4px spacing grid, `12px` card radius / `8px` input radius, crisp 1px borders over heavy drop shadows, skeleton loaders for async queries, actionable empty states, responsive mobile bottom-nav / desktop collapsible sidebar, WCAG AA contrast across both themes.

---

## 2. Folder Structure

```text
fitmind-ai/
├── .github/
│   └── workflows/
│       └── ci.yml                  # Lint, typecheck, test, build gates
├── apps/
│   ├── web/                        # React 19 + Vite SaaS frontend
│   │   ├── public/
│   │   ├── src/
│   │   │   ├── app/                # Router, providers, layouts, guards
│   │   │   ├── components/         # App-specific shared widgets (MetricCard, TrendChart, AIStreamBubble)
│   │   │   ├── features/           # Domain-sliced modules (co-located API hooks, components, tests)
│   │   │   │   ├── auth/
│   │   │   │   ├── onboarding/
│   │   │   │   ├── dashboard/
│   │   │   │   ├── workouts/
│   │   │   │   ├── nutrition/
│   │   │   │   ├── wellness/       # Mood, stress, sleep, mindfulness, journal
│   │   │   │   ├── habits/
│   │   │   │   ├── analytics/
│   │   │   │   ├── ai-coach/
│   │   │   │   ├── billing/
│   │   │   │   ├── settings/
│   │   │   │   └── admin/
│   │   │   ├── lib/                # API client (refresh interceptor), theme, formatting
│   │   │   ├── styles/             # Tailwind v4 entry + design tokens
│   │   │   └── main.tsx
│   │   └── vite.config.ts
│   └── api/                        # Node 24 + Express 5 + Prisma backend
│       ├── prisma/
│       │   ├── schema.prisma
│       │   ├── migrations/
│       │   └── seed.ts
│       ├── src/
│       │   ├── config/             # Zod-validated env config
│       │   ├── lib/                # logger, prisma, errors, crypto, jwt, rateLimit
│       │   ├── middleware/         # auth, rbac, validate, errorHandler, requestId
│       │   ├── modules/            # Vertical domain slices (routes, controller, service, repo)
│       │   │   ├── auth/
│       │   │   ├── users/
│       │   │   ├── dashboard/
│       │   │   ├── workouts/
│       │   │   ├── nutrition/
│       │   │   ├── wellness/
│       │   │   ├── habits/
│       │   │   ├── analytics/
│       │   │   ├── ai/             # Gemini adapter, prompts, schemas, quotas, guardrails
│       │   │   ├── billing/
│       │   │   └── admin/
│       │   ├── app.ts
│       │   └── server.ts           # Graceful shutdown + health endpoints
│       └── tests/                  # Integration tests against test Postgres DB
├── packages/
│   ├── shared/                     # Zod schemas, DTO types, enums, constants, unit helpers
│   └── ui/                         # Design tokens, Tailwind preset, Radix-based primitives
├── render.yaml                     # Render Infrastructure-as-Code Blueprint
├── ARCHITECTURE_PLAN.md
├── PROJECT_STATUS.md
├── README.md
└── package.json                    # npm workspaces root scripts
```

---

## 3. Database Schemas and Relationships `[DRAFT — PENDING SPEC]`

PostgreSQL 16 via Prisma. All primary keys use UUIDv7/UUIDv4, timestamps are `TIMESTAMPTZ` in UTC, user-owned tables carry `user_id` with `ON DELETE CASCADE` (or soft-delete for audit/financial records), and composite indexes `(user_id, logged_at DESC)` support fast time-series queries.

```mermaid
erDiagram
    USERS ||--o| USER_PROFILES : has
    USERS ||--o{ REFRESH_TOKENS : owns
    USERS ||--o| SUBSCRIPTIONS : holds
    USERS ||--o{ WORKOUT_PLANS : owns
    USERS ||--o{ WORKOUT_SESSIONS : logs
    WORKOUT_PLANS ||--o{ WORKOUT_PLAN_DAYS : contains
    WORKOUT_PLAN_DAYS ||--o{ PLAN_EXERCISES : schedules
    EXERCISES ||--o{ PLAN_EXERCISES : referenced_by
    WORKOUT_SESSIONS ||--o{ WORKOUT_SETS : records
    EXERCISES ||--o{ WORKOUT_SETS : performed_in
    USERS ||--o{ MEAL_LOGS : logs
    USERS ||--o{ HYDRATION_LOGS : logs
    USERS ||--o{ WELLNESS_CHECKINS : logs
    USERS ||--o{ SLEEP_LOGS : logs
    USERS ||--o{ HABITS : tracks
    HABITS ||--o{ HABIT_LOGS : records
    USERS ||--o{ BODY_MEASUREMENTS : records
    USERS ||--o{ AI_CONVERSATIONS : starts
    AI_CONVERSATIONS ||--o{ AI_MESSAGES : contains
    USERS ||--o{ AI_INTERACTIONS : billed_for
    USERS ||--o{ AUDIT_LOGS : triggers
```

### Core Table Definitions
| Table | Key Columns | Indexes / Constraints |
| --- | --- | --- |
| `users` | `id`, `email` (unique), `password_hash` (nullable for OAuth), `oauth_provider`, `oauth_sub`, `role` (`USER\|COACH\|ADMIN`), `email_verified_at`, `created_at`, `deleted_at` | Unique `email`, partial unique `(oauth_provider, oauth_sub)` |
| `user_profiles` | `user_id` (PK/FK), `display_name`, `timezone`, `units` (`METRIC\|IMPERIAL`), `dob`, `height_cm`, `sex_optional`, `activity_level`, `primary_goal`, `dietary_prefs[]`, `equipment[]`, `injuries[]`, `daily_calorie_target`, `protein_g`, `carbs_g`, `fat_g`, `water_ml_target`, `onboarding_completed_at` | 1:1 with `users` |
| `refresh_tokens` | `id`, `user_id`, `family_id`, `token_hash` (unique SHA-256), `user_agent`, `ip_prefix`, `expires_at`, `revoked_at`, `replaced_by_id` | Index `(user_id, revoked_at)`, `(family_id)` |
| `subscriptions` | `id`, `user_id` (unique), `tier` (`FREE\|PRO\|ELITE`), `status`, `provider_customer_id`, `provider_sub_id`, `current_period_end`, `ai_monthly_quota` | Unique `provider_sub_id` |
| `exercises` | `id`, `slug` (unique), `name`, `muscle_group`, `secondary_muscles[]`, `equipment`, `difficulty`, `instructions`, `is_system`, `created_by_user_id` | Index `(muscle_group, equipment)` |
| `workout_plans` | `id`, `user_id`, `title`, `goal`, `weeks`, `days_per_week`, `source` (`USER\|AI\|TEMPLATE`), `is_active`, `ai_interaction_id` | Index `(user_id, is_active)` |
| `workout_plan_days` | `id`, `plan_id`, `day_number`, `title`, `focus` | Unique `(plan_id, day_number)` |
| `plan_exercises` | `id`, `plan_day_id`, `exercise_id`, `order_index`, `target_sets`, `target_reps`, `rest_sec`, `notes` | Index `(plan_day_id, order_index)` |
| `workout_sessions` | `id`, `user_id`, `plan_day_id` (nullable), `title`, `started_at`, `ended_at`, `duration_sec`, `rpe`, `calories_est`, `notes` | Index `(user_id, started_at DESC)` |
| `workout_sets` | `id`, `session_id`, `exercise_id`, `set_number`, `reps`, `weight_kg`, `distance_m`, `duration_sec`, `rpe`, `is_pr` | Index `(session_id)`, `(exercise_id)` |
| `meal_logs` | `id`, `user_id`, `meal_type` (`BREAKFAST\|LUNCH\|DINNER\|SNACK`), `name`, `calories`, `protein_g`, `carbs_g`, `fat_g`, `fiber_g`, `source` (`MANUAL\|AI`), `logged_at`, `notes` | Index `(user_id, logged_at DESC)` |
| `hydration_logs` | `id`, `user_id`, `amount_ml`, `logged_at` | Index `(user_id, logged_at DESC)` |
| `wellness_checkins` | `id`, `user_id`, `mood_score` (1–5), `energy_score` (1–5), `stress_score` (1–5), `soreness_score` (1–5), `tags[]`, `journal_note`, `logged_at` | Index `(user_id, logged_at DESC)` |
| `sleep_logs` | `id`, `user_id`, `sleep_start`, `sleep_end`, `duration_min`, `quality_score` (1–5), `notes` | Index `(user_id, sleep_start DESC)` |
| `habits` | `id`, `user_id`, `title`, `category` (`FITNESS\|NUTRITION\|MIND\|RECOVERY`), `frequency`, `target_per_period`, `archived_at` | Index `(user_id, archived_at)` |
| `habit_logs` | `id`, `habit_id`, `user_id`, `completed_on` (`DATE`), `value` | Unique `(habit_id, completed_on)` |
| `body_measurements` | `id`, `user_id`, `weight_kg`, `body_fat_pct`, `waist_cm`, `resting_hr`, `steps`, `recorded_at` | Index `(user_id, recorded_at DESC)` |
| `ai_conversations` | `id`, `user_id`, `title`, `context_mode` (`COACH\|NUTRITION\|MIND`), `created_at`, `updated_at` | Index `(user_id, updated_at DESC)` |
| `ai_messages` | `id`, `conversation_id`, `role` (`USER\|MODEL`), `content`, `structured_json`, `interaction_id`, `created_at` | Index `(conversation_id, created_at)` |
| `ai_interactions` | `id`, `user_id`, `feature`, `model`, `input_tokens`, `output_tokens`, `latency_ms`, `status` (`OK\|FALLBACK\|ERROR\|BLOCKED`), `prompt_version`, `created_at` | Index `(user_id, created_at DESC)` |
| `audit_logs` | `id`, `actor_user_id`, `action`, `resource_type`, `resource_id`, `metadata_json`, `ip_prefix`, `created_at` | Index `(created_at DESC)` |

---

## 4. API Endpoint Specifications `[DRAFT — PENDING SPEC]`

Base path: `/api/v1`. All JSON payloads use consistent envelopes:
- Success: `{ "data": ..., "meta": { "requestId": "...", "pagination"?: ... } }`
- Error: `{ "error": { "code": "...", "message": "...", "details"?: [...] }, "meta": { "requestId": "..." } }`

| Area | Method | Path | Auth | Summary |
| --- | --- | --- | --- | --- |
| Health | `GET` | `/health/live` | Public | Liveness probe (process up) |
| Health | `GET` | `/health/ready` | Public | Readiness probe (DB connectivity check) |
| Auth | `POST` | `/auth/register` | Public | Create user + issue access token + refresh cookie |
| Auth | `POST` | `/auth/login` | Public | Verify Argon2id password + rotate refresh session |
| Auth | `POST` | `/auth/refresh` | Cookie | Rotate refresh token; detect & revoke reused families |
| Auth | `POST` | `/auth/logout` | User | Revoke refresh session + clear cookie |
| Auth | `GET` | `/auth/me` | User | Current user, profile completion, plan tier & quotas |
| Auth | `POST` | `/auth/forgot-password` | Public | Send time-limited reset token (generic response) |
| Auth | `POST` | `/auth/reset-password` | Public | Consume single-use token + revoke all sessions |
| Auth | `GET` | `/auth/google` / `/callback` | Public | Google OAuth 2.0 PKCE flow |
| Profile | `GET` / `PATCH` | `/users/me/profile` | User | Read / update profile, units, targets, prefs |
| Profile | `POST` | `/onboarding/complete` | User | Save onboarding goals & compute initial targets |
| Profile | `GET` / `DELETE` | `/users/me/export` / `/users/me` | User | GDPR data export / account deletion |
| Dashboard | `GET` | `/dashboard/summary?date=` | User | Unified today snapshot (readiness, workouts, macros, water, habits, insight) |
| Exercises | `GET` / `POST` | `/exercises` | User | Search catalog / create custom exercise |
| Plans | `GET` / `POST` / `PATCH` / `DELETE` | `/workout-plans`, `/workout-plans/:id` | User | Manage workout plans & active plan |
| Workouts | `GET` / `POST` / `PATCH` / `DELETE` | `/workouts`, `/workouts/:id` | User | Log sessions, sets, RPE, automatic PR detection |
| Nutrition | `GET` / `POST` / `PATCH` / `DELETE` | `/nutrition/meals`, `/nutrition/meals/:id` | User | Log meals + daily macro aggregation |
| Hydration | `GET` / `POST` / `DELETE` | `/hydration`, `/hydration/:id` | User | Quick water logging + daily totals |
| Wellness | `GET` / `POST` / `PATCH` | `/wellness/check-ins` | User | Mood, energy, stress, soreness, journal entries |
| Sleep | `GET` / `POST` / `PATCH` | `/wellness/sleep` | User | Sleep duration & quality logs |
| Habits | `GET` / `POST` / `PATCH` / `DELETE` | `/habits`, `/habits/:id/toggle` | User | CRUD habits + idempotent daily completion & streak |
| Metrics | `GET` / `POST` | `/measurements` | User | Weight, body fat, waist, resting HR, steps |
| Analytics | `GET` | `/analytics/overview?range=7d\|30d\|90d` | User | Aggregated adherence, volume, macros, mood/sleep correlations |
| AI | `GET` / `POST` | `/ai/conversations`, `/ai/conversations/:id/messages` | User | Thread management + **SSE streaming** coach chat |
| AI | `POST` | `/ai/plans/generate` | User | Structured Gemini workout plan draft (validated by Zod) |
| AI | `POST` | `/ai/meals/analyze` | User | Parse natural-language meal text into macro estimates |
| AI | `POST` | `/ai/insights/weekly` | User | Synthesize personalized weekly review & adjustments |
| AI | `GET` | `/ai/usage` | User | Current period quota consumption & limits |
| Billing | `GET` / `POST` | `/billing/plans`, `/billing/checkout`, `/billing/portal`, `/billing/webhook` | User/Webhook | SaaS tier management (if included in spec) |
| Admin | `GET` / `PATCH` | `/admin/overview`, `/admin/users`, `/admin/ai-usage`, `/admin/audit-logs` | `ADMIN` | SaaS metrics, user controls, AI spend/error visibility |

---

## 5. Frontend Screen Inventory `[DRAFT — PENDING SPEC]`

| Route | Screen | Access | Primary Features |
| --- | --- | --- | --- |
| `/` | Marketing Landing Page | Public | Hero, interactive preview cards, feature bento, Gemini AI showcase, pricing tiers, FAQ, footer |
| `/login` | Sign In | Public | Email/password + Google OAuth, inline validation, error states |
| `/register` | Sign Up | Public | Account creation, password strength meter, terms/disclaimer consent |
| `/forgot-password` & `/reset-password` | Password Recovery | Public | Token request & reset flow |
| `/onboarding` | Smart Onboarding Wizard | Auth | Multi-step goals, experience, schedule, equipment, diet, injuries, units, generated targets |
| `/app` | Dashboard (Command Center) | Auth | Today's readiness score, macro/calorie ring, hydration quick-add, next workout CTA, mood check-in, habit toggles, AI daily brief |
| `/app/workouts` | Workouts & Plans Hub | Auth | Active plan calendar, template library, AI Plan Generator CTA, recent sessions |
| `/app/workouts/session/:id` | Live Workout Logger | Auth | Active timer, rest countdown, set/rep/weight entry, previous-session reference, PR badge |
| `/app/exercises` | Exercise Library | Auth | Search/filter by muscle/equipment/difficulty, form cues, custom exercise creator |
| `/app/nutrition` | Nutrition & Hydration | Auth | Daily macro rings, meal sections, quick log, AI Natural-Language Meal Analyzer, hydration controls |
| `/app/wellness` | Mind, Mood & Sleep | Auth | Daily check-in sliders (mood/stress/energy/soreness), sleep tracker, gratitude/journal log, breathing timer |
| `/app/habits` | Habit & Streak Tracker | Auth | Daily checklist, streak heatmaps, habit creation/archiving |
| `/app/analytics` | Progress & Insights | Auth | Weight/body-fat trend charts, workout volume & PR charts, sleep/mood correlation, AI weekly synthesis |
| `/app/coach` | FitMind AI Coach | Auth | Streaming SSE chat, context modes (Coach / Nutrition / Mind), quick prompts, embedded structured plan cards, quota badge |
| `/app/settings` | Settings & Privacy | Auth | Profile, targets, units, dark/light theme, notifications, data export, delete account |
| `/app/billing` | Subscription & Usage | Auth | Current tier, AI quota meter, upgrade/manage billing portal |
| `/app/admin` | Admin Console | `ADMIN` | Active users, subscription overview, AI latency/token/error dashboard, audit log viewer |

---

## 6. Authentication and Security Approach

- **Password Storage:** `argon2id` (`@node-rs/argon2`) with strong memory/iteration cost; constant-time comparisons.
- **Session Model:**
  - Short-lived **JWT Access Token** (15 min) returned in response JSON and kept **in memory only** (never `localStorage`).
  - Rotating **opaque Refresh Token** (30 days) stored **SHA-256 hashed** in `refresh_tokens`, sent via `HttpOnly; Secure; SameSite=Lax` cookie scoped to `/api/v1/auth`.
  - **Reuse Detection:** Presenting an already-rotated refresh token revokes the entire `family_id`, forcing re-authentication.
- **Authorization (RBAC + Ownership):** Middleware checks role (`USER`, `COACH`, `ADMIN`); every service query scopes by `authenticatedUser.id` (prevents IDOR).
- **Input & Transport Security:** Zod validation on body/query/params; Helmet security headers + strict CSP; explicit CORS origin allowlist; HTTPS-only in production; JSON body size limits; parameterized Prisma queries only (no raw unsafe SQL).
- **Abuse Protection:** Tiered rate limits (tight on `/auth/*`, moderate on standard API, quota-gated on `/ai/*`).
- **Privacy & Compliance:** Explicit non-medical wellness disclaimer; minimal PII sent to Gemini (strip email, real name, IDs — send only anonymized fitness context); GDPR-friendly data export and cascading delete; audit logs for privileged/security events; zero secrets committed to git.

---

## 7. Gemini Integration Architecture

All Gemini usage is encapsulated behind `apps/api/src/modules/ai/`:

```text
Controller -> AiService -> [QuotaGuard + PromptSanitizer + ContextBuilder]
                        -> GeminiProvider (@google/genai)
                        -> [Zod Output Validator + Safety Post-Check]
                        -> AiInteractionLogger (tokens, latency, status, prompt_version)
```

- **Model Routing:**
  - `gemini-2.5-flash` (default): Real-time AI Coach chat (SSE), meal-text macro estimation, daily readiness summary.
  - `gemini-2.5-pro`: Complex multi-week workout/nutrition plan synthesis & deep weekly insight reports.
  - Models configured via env vars (`GEMINI_MODEL_FAST`, `GEMINI_MODEL_PRO`) so upgrades require zero code edits.
- **Structured Outputs:** Plan generation and meal analysis use Gemini JSON mode (`responseSchema`), then pass strict Zod validation before saving or returning. Invalid output triggers one bounded retry, then a safe error/fallback.
- **Context Engineering:** Compact structured JSON snapshot built from the user's last 7–30 days of relevant logs (goals, injuries, recent workouts, sleep avg, macro adherence) — never dumps raw unbounded DB history.
- **Safety & Guardrails:**
  - System instruction enforces scope (fitness, nutrition, recovery, habit coaching) and prohibits medical diagnosis, prescriptions, or eating-disorder encouragement.
  - Detects crisis/self-harm keywords and returns supportive static helpline guidance instead of improvised advice.
  - Prompt-injection hygiene delimits user text as untrusted data.
- **Reliability & Cost Control:** Timeout (`25s` non-stream), exponential backoff for transient 429/5xx, graceful fallback message, per-user daily & monthly quota tracking via `ai_interactions`, token budgeting (`maxOutputTokens`).

---

## 8. Render Deployment Architecture

Managed via `render.yaml` Blueprint connected to `sudhansu97ssp/fitmind-ai`:

| Service | Render Type | Build / Start | Notes |
| --- | --- | --- | --- |
| `fitmind-web` | Static Site | `npm run build -w @fitmind/web` → `apps/web/dist` | Global CDN, SPA rewrite `/* -> /index.html`, security headers, `VITE_API_BASE_URL` |
| `fitmind-api` | Web Service (Node 24) | Build: `npm run build -w @fitmind/api`; Pre-deploy: `npx prisma migrate deploy`; Start: `node apps/api/dist/server.js` | Health check `/health/ready`, auto-deploy on `main`, graceful `SIGTERM` |
| `fitmind-db` | Managed PostgreSQL 16 | Managed | Daily backups, internal private connection string (`DATABASE_URL`) |
| `fitmind-redis` *(Phase 2)* | Key Value | Managed | Shared rate limits, cache, BullMQ queue |
| `fitmind-worker` *(Phase 2)* | Background Worker | `node apps/api/dist/worker.js` | Weekly AI digests, scheduled reminders |

### Operational Details
- **Environments:** Local (`.env.local` + local/Docker Postgres), PR Preview (Render preview envs when enabled), Production (`main`).
- **Required Env Vars (Secrets in Render Dashboard, never committed):**
  - API: `DATABASE_URL`, `JWT_ACCESS_SECRET`, `COOKIE_SECRET`, `CORS_ORIGIN`, `GEMINI_API_KEY`, `GEMINI_MODEL_FAST`, `GEMINI_MODEL_PRO`, `FRONTEND_URL`, plus optional `GOOGLE_CLIENT_ID/SECRET`, `STRIPE_SECRET_KEY/WEBHOOK_SECRET`, `RESEND_API_KEY`.
  - Web: `VITE_API_BASE_URL`, `VITE_APP_ENV`.
- **Cold-start & Cross-origin note:** If deploying API and Web on separate `onrender.com` subdomains, configure `SameSite=None; Secure` (or preferably attach custom subdomains `app.<domain>` + `api.<domain>` so `SameSite=Lax` first-party cookies work cleanly in Safari/ITP!).

---

## 9. Milestone-Wise Implementation Plan

| Milestone | Scope | Exit Criteria (Definition of Done) |
| --- | --- | --- |
| **M0: Spec Reconciliation & Approval** | Read FitMind AI master spec, resolve conflicts, lock final schema/endpoints/UI | User approves architecture |
| **M1: Foundation & Design System** | npm workspaces, TS/ESLint/Prettier, CI, Prisma skeleton, `/health/*`, Render Blueprint, Tailwind v4 tokens, dark/light toggle, core UI kit, responsive SaaS shell | CI green, local stack boots, theme & shell verified |
| **M2: Auth, Security & Onboarding** | Register/login/refresh/logout, reuse detection, RBAC, password reset, onboarding wizard, profile & GDPR export/delete | Auth unit + Supertest integration tests pass, E2E onboarding passes |
| **M3: Core Domain Modules** | Exercises, workout plans, live session logger + PRs, nutrition & hydration, mood/sleep/habits, body measurements, dashboard & analytics | Full CRUD + DB constraints + real charts + tests green |
| **M4: Gemini AI Integration** | `AiService`, quotas, guardrails, streaming Coach chat (SSE), AI workout plan generator, AI meal analyzer, weekly insights, `ai_interactions` logging | Mocked unit tests + live smoke test + error/fallback verified |
| **M5: SaaS Monetization & Admin** | Plan tiers/entitlements, usage meters, Stripe billing (if in spec), Admin console, audit logs | Webhook verification + RBAC negative tests + E2E checks |
| **M6: Hardening & Render Launch** | Security audit, performance checks, accessibility pass, Playwright E2E suite, production Render deploy & smoke verification | Production live, `PROJECT_STATUS.md` fully verified |

---

## 10. Technical Risks and Dependencies

| Risk / Dependency | Impact | Mitigation |
| --- | --- | --- |
| **Missing Master Specification** | High — rework risk | Do not write application code until spec is read & reconciled |
| **Cross-subdomain Cookies on `*.onrender.com`** | High — Safari/Firefox blocks third-party refresh cookies | Use custom sibling subdomains (`app.*` + `api.*`) with `SameSite=Lax` or proxy `/api` |
| **Render Free Tier Spin-Down** | Medium — cold starts break responsiveness & SSE | Use Starter+ instance for production API; keep SSE heartbeat pings |
| **Gemini Cost / Latency / Hallucinations** | High — runaway spend or unsafe nutrition/exercise advice | Model routing, DB quota enforcement, Zod schema validation, bounded retries, safety disclaimers |
| **Medical / Health Data Liability** | High — regulatory & user safety | Clear non-medical disclaimers, crisis keyword handling, data minimization & encryption |
| **Local Environment Missing `pnpm` / `python`** | Low — tooling mismatch | Standardize on npm workspaces + Node/TypeScript end-to-end |
| **External API Keys & Accounts** | Medium — blocks live testing | Gemini API key, Render account, optional Google OAuth / Stripe / Resend credentials |

---

## Missing Requirements & Architectural Conflicts

1. **Missing FitMind AI Master Specification (Primary Blocker):** Cannot verify exact target personas, required MVP features, pricing/tier model, coach/multi-tenant roles, wearable integrations (Apple Health/Google Fit/Fitbit), voice/photo food logging, push notifications, or internationalization rules.
2. **Rendering Strategy Conflict (SPA vs. SSR):** Vite SPA + Render Static Site is optimal for authenticated SaaS speed and cost, but if the master spec demands heavy SEO content pages/blogs, a Next.js App Router frontend or separate marketing site should be chosen instead.
3. **Authentication & Cookie Topology:** Confirm whether Google OAuth, magic links, or 2FA are required in MVP, and whether a custom domain will be attached on Render (affects `SameSite=Lax` vs `SameSite=None`).
4. **Monetization Scope:** Confirm whether Stripe subscriptions/paywalls belong in MVP or a later phase.
5. **Multimodal AI Scope:** Confirm whether Gemini needs only text/JSON coaching or also **image input** (food plate photos, physique/form checks) and **voice input**.
6. **File Storage & Notifications:** Confirm if avatar/progress photos (S3/R2), transactional emails (Resend/Postmark), or PWA push notifications are required in MVP.
7. **Data Residency & Retention:** Confirm HIPAA/GDPR/DPDP expectations and whether health metrics require application-level field encryption beyond TLS + Postgres disk encryption.
