# FitMind AI — System Architecture & Implementation Plan

> **Status:** Reconciled with FitMind AI Master Specification — **Awaiting Architecture Approval Before Milestone 1**  
> **Repository:** `https://github.com/sudhansu97ssp/fitmind-ai`  
> **Stack:** React 19 + TypeScript + Vite + Material UI (PWA) · NestJS + TypeScript + Mongoose · MongoDB Atlas · Google Gemini API · Firebase Cloud Messaging · Private Object Storage · Render (Static Site, Web Service, Cron Jobs)

> [!NOTE]
> The earlier draft plan assumed PostgreSQL/Prisma, Express 5, Tailwind/shadcn, and Vitest because the master specification was not yet supplied. This document fully replaces that draft and aligns 100% with the FitMind AI Master Specification.

---

## 1. System Architecture

FitMind AI is designed as a **domain-driven modular monolith** inside an **npm workspaces** TypeScript monorepo. It supports multiple independent users from day one with strict per-user isolation, a personal-use-first UX, and SaaS-ready boundaries — **without premature microservices, Redis, or BullMQ** in the MVP. Background work is abstracted behind a persistent **Transactional Outbox + Scheduled Job** interface powered by MongoDB Atlas and Render Cron Jobs so Redis/BullMQ can be swapped in later with zero domain rewrites.

```mermaid
flowchart TB
    subgraph Client["Browser / Installable PWA"]
        Web["fitmind-web\nReact 19 + Vite + MUI + TS\nTanStack Query · Zustand · Recharts"]
        SW["Service Worker\nPWA Cache + FCM Web Push"]
    end

    subgraph Render["Render Platform"]
        Static["Render Static Site\n(Global CDN + SPA Fallback)"]
        API["fitmind-api (Render Web Service)\nNestJS 11 + TypeScript + Mongoose\n0.0.0.0:$PORT · /api/health · /api/ready"]
        Cron["Render Cron Jobs\n(Standalone NestJS Runner)\nOutbox · Reminders · Weekly Reports · AI Refresh"]
    end

    subgraph External["Managed External Services"]
        Atlas[("MongoDB Atlas\n(Replica Set · ACID Txns · 29 Collections)")]
        Gemini["Google Gemini API\n(@google/genai · Text + Vision + Audio)"]
        FCM["Firebase Cloud Messaging\n(Web Push Delivery)"]
        Storage["Private Object Storage / Cloudinary\n(Signed URLs · Photos · Medical PDFs)"]
        Email["Transactional Email Provider\n(Resend / Postmark — Abstracted)"]
        OAuth["Google OAuth 2.0"]
        FoodDB["Trusted Food Nutrition Sources\n(IFCT 2017 / USDA FDC — Abstracted)"]
    end

    Client --> Static
    Web -->|"HTTPS REST + Bearer JWT\n+ HttpOnly Refresh Cookie"| API
    SW <--> FCM
    API --> Atlas
    Cron --> Atlas
    API --> Gemini
    Cron --> Gemini
    Cron --> FCM
    API --> FCM
    API --> Storage
    API --> Email
    API --> OAuth
    API --> FoodDB
```

### Core Architectural Principles
1. **Deterministic math vs. AI reasoning:** `HealthCalculationService` owns BMI, Mifflin-St Jeor BMR, TDEE, macro splits, safety floors, weight trends, and plateau math. Gemini explains, personalizes, parses, and recommends — never invents verified nutrition data or diagnoses medical conditions.
2. **Zero-trust ownership:** `userId` is always extracted from the verified JWT/session (`@CurrentUser()`), never trusted from request body/query/params.
3. **Provider abstractions:** `AiProvider`, `StorageProvider`, `PushNotificationProvider`, `EmailProvider`, `FoodDatabaseProvider`, `TranscriptionProvider`, `WearableAdapter`, and `JobDispatcher` isolate all external vendors.
4. **Transactional consistency:** Multi-collection mutations (e.g., creating a `FoodLog` + emitting a `HealthEvent` / `OutboxEvent`) use MongoDB Atlas replica-set transactions where supported, plus idempotent reconciliation via Render Cron Jobs.
5. **No Redis/BullMQ in MVP:** Scheduled notifications, daily orchestrator refreshes, outbox dispatch, and weekly reports persist in MongoDB and are atomically claimed (`findOneAndUpdate` with lease lock + `idempotencyKey`) by Render Cron Jobs.

### SaaS Design System & Visual Identity (Material UI)
- **Aesthetic:** Clean, calm, high-precision health-tech SaaS (generous whitespace, 1px hairline borders, rounded cards, subtle elevation, smooth Framer/CSS transitions, dark & light themes with `prefers-color-scheme` + manual toggle).
- **Color Palette (Emerald Primary + Teal Secondary):**

| Token | Light Mode | Dark Mode | Usage |
| --- | --- | --- | --- |
| Primary Main | `#059669` *(WCAG AA w/ `#FFFFFF`)* | `#10B981` *(w/ `#042F2E` ink)* | Primary CTAs, active nav, key progress rings |
| Primary Light / Soft | `#ECFDF5` | `rgba(16,185,129,0.14)` | Highlight chips, active sidebar pills |
| Secondary Main | `#0D9488` | `#2DD4BF` | Hydration, mindfulness, secondary series, accents |
| Secondary Soft | `#F0FDFA` | `rgba(45,212,191,0.14)` | AI insight badges, secondary charts |
| Canvas / Background | `#F6F8F9` | `#0B1117` | App shell background |
| Paper / Surface | `#FFFFFF` | `#121A23` | Cards, drawers, dialogs |
| Elevated Surface | `#F1F5F4` | `#1A2430` | Popovers, nested inputs, table headers |
| Divider / Border | `#E2E8E7` | `rgba(255,255,255,0.08)` | Hairline borders replacing heavy shadows |
| Text Primary / Secondary | `#0F172A` / `#475569` | `#F1F5F9` / `#94A3B8` | High-contrast readable hierarchy |
| Semantic Status | Success `#16A34A` · Warning `#D97706` · Error `#DC2626` · Info `#0284C7` | `#22C55E` · `#F59E0B` · `#EF4444` · `#38BDF8` | Alerts, out-of-range lab flags, reminders |

- **Typography:** `Plus Jakarta Sans` (display & headings), `Inter` (body/UI), `font-variant-numeric: tabular-nums` on every metric, calorie, weight, macro, streak, and timer.
- **Shape & Spacing:** 8px MUI base grid (`theme.spacing`), `16px` card radius, `10px` input/button radius, full-pill status chips, responsive desktop collapsible sidebar + mobile drawer/bottom actions.
- **Accessibility:** Keyboard navigation, focus rings, ARIA labels, WCAG AA contrast verified for both themes, reduced-motion respect.

---

## 2. Folder Structure & Module Dependency Diagram

### Monorepo Layout (npm workspaces)

```text
fitmind-ai/
├── .github/
│   └── workflows/
│       └── ci.yml                          # Lint, typecheck, Jest, RTL, Playwright smoke, builds
├── apps/
│   ├── web/                                # React 19 + TypeScript + Vite + Material UI + PWA
│   │   ├── public/
│   │   │   ├── manifest.webmanifest
│   │   │   ├── icons/
│   │   │   └── firebase-messaging-sw.js
│   │   ├── src/
│   │   │   ├── app/                        # Router, ThemeProvider, QueryClient, AuthGuard, AdminGuard
│   │   │   ├── components/                 # Reusable MUI SaaS widgets (PageHeader, StatCard, EmptyState, ChartCard, ConfirmDialog)
│   │   │   ├── layouts/                    # PublicLayout, OnboardingLayout, AppShell (19 nav items), AdminShell
│   │   │   ├── features/                   # Feature-sliced UI, RHF/Zod forms, TanStack Query hooks, RTL tests
│   │   │   │   ├── auth/
│   │   │   │   ├── onboarding/
│   │   │   │   ├── dashboard/
│   │   │   │   ├── health-profile/
│   │   │   │   ├── weight/
│   │   │   │   ├── diet-planner/
│   │   │   │   ├── food-tracker/
│   │   │   │   ├── food-recognition/
│   │   │   │   ├── voice-logging/
│   │   │   │   ├── water/
│   │   │   │   ├── activity/
│   │   │   │   ├── workouts/
│   │   │   │   ├── sleep/
│   │   │   │   ├── ai-coach/
│   │   │   │   ├── daily-plan/             # AI Daily Health Orchestrator UI
│   │   │   │   ├── timeline/
│   │   │   │   ├── habits/
│   │   │   │   ├── journal/
│   │   │   │   ├── grocery/
│   │   │   │   ├── documents/
│   │   │   │   ├── reports/
│   │   │   │   ├── notifications/
│   │   │   │   ├── settings/
│   │   │   │   └── admin/
│   │   │   ├── lib/                        # Axios client (JWT + refresh queue), Day.js tz utils, FCM helper
│   │   │   ├── stores/                     # Zustand (theme, sidebar, active voice modal, toast state)
│   │   │   ├── theme/                      # MUI light/dark createTheme + component overrides
│   │   │   └── main.tsx
│   │   └── vite.config.ts
│   └── api/                                # NestJS + TypeScript + Mongoose
│       ├── src/
│       │   ├── config/                     # Zod-validated env config & secrets check
│       │   ├── common/                     # Filters, interceptors, correlationId, pagination, decorators, guards
│       │   ├── database/                   # Mongoose connection, txn helper, index checks, seeders
│       │   ├── providers/                  # Vendor abstractions
│       │   │   ├── ai/                     # GeminiProvider + PromptRegistry + OutputValidator + TokenTracker
│       │   │   ├── storage/                # S3/R2 private + Cloudinary signed adapter
│       │   │   ├── notifications/          # FCM Web Push provider
│       │   │   ├── email/                  # Resend/Postmark adapter
│       │   │   ├── food-db/                # IFCT 2017 local seed + USDA FoodData Central adapter
│       │   │   ├── transcription/          # Gemini audio / configurable STT adapter
│       │   │   └── wearables/              # Android Health Connect / future cloud sync interfaces
│       │   ├── modules/                    # Domain-driven NestJS modules
│       │   │   ├── auth/
│       │   │   ├── users/
│       │   │   ├── health/                 # HealthProfile + deterministic HealthCalculationService
│       │   │   ├── weight/
│       │   │   ├── food/                   # FoodItems, FoodLogs, Recipes, Barcode readiness
│       │   │   ├── diet/                   # MealPlans, Odisha/Indian cuisines, Grocery list generation
│       │   │   ├── food-recognition/       # Multimodal food image recognition pipeline
│       │   │   ├── voice/                  # Voice capture → intent extraction → confirmation
│       │   │   ├── water/
│       │   │   ├── activity/
│       │   │   ├── workouts/
│       │   │   ├── sleep/
│       │   │   ├── journal/
│       │   │   ├── habits/
│       │   │   ├── ai-coach/
│       │   │   ├── orchestrator/           # DailyHealthOrchestrator + caching + safety rules
│       │   │   ├── timeline/               # HealthEvents + idempotent projection/reconciliation
│       │   │   ├── notifications/          # Preferences, quiet hours, persistent schedule, history
│       │   │   ├── documents/              # Private PDF upload, text extraction, AI lab insights
│       │   │   ├── analytics/              # Daily/weekly/monthly rollups & DailyHealthSummaries
│       │   │   ├── reports/                # WeeklyReports + PDF/CSV export
│       │   │   ├── outbox/                 # OutboxEvents transactional dispatcher
│       │   │   ├── audit/                  # AuditLogs + sensitive-data redaction
│       │   │   └── admin/                  # Admin stats, users, AI cost/tokens, food catalog, flags
│       │   ├── jobs/                       # Render Cron Job CLI entrypoints (no exposed HTTP cron routes)
│       │   ├── health-check/               # /api/health & /api/ready
│       │   ├── app.module.ts
│       │   └── main.ts                     # Swagger, Helmet, CORS, dynamic PORT, 0.0.0.0, shutdown hooks
│       └── test/                           # Jest unit + e2e integration tests (mongodb-memory-server)
├── packages/
│   └── shared/                             # Shared Zod schemas, enums, units, DTO contracts, API envelope types
├── e2e/                                    # Playwright end-to-end tests
├── docs/                                   # Deep-dive setup, Atlas, Gemini, FCM, security, runbooks
├── render.yaml                             # Render Blueprint (Static Site + Web Service + Cron Jobs)
├── .env.example                            # All required & optional env vars documented
├── ARCHITECTURE_PLAN.md
├── PROJECT_STATUS.md
├── README.md
└── package.json                            # npm workspaces root scripts
```

### Module Dependency Diagram

```mermaid
flowchart TD
    subgraph Core["Foundation Layer"]
        Common["common · config · database · audit"]
        Auth["auth · users"]
        Outbox["outbox · timeline"]
    end

    subgraph Providers["External Provider Abstractions"]
        AI["providers/ai (Gemini)"]
        Storage["providers/storage (S3/R2 · Cloudinary)"]
        Push["providers/notifications (FCM)"]
        Email["providers/email"]
        FoodDB["providers/food-db (IFCT/USDA)"]
        STT["providers/transcription"]
        Wear["providers/wearables"]
    end

    subgraph Domain["Deterministic Health Domains"]
        Health["health (HealthCalculationService)"]
        Weight["weight"]
        Food["food"]
        Water["water"]
        Activity["activity"]
        Workouts["workouts"]
        Sleep["sleep"]
        Journal["journal · habits"]
    end

    subgraph Intelligence["AI & Synthesis Domains"]
        Diet["diet (Planner + Grocery)"]
        FoodRec["food-recognition"]
        Voice["voice"]
        Coach["ai-coach"]
        Orch["orchestrator (DailyHealthOrchestrator)"]
        Docs["documents"]
    end

    subgraph Delivery["Insights, Comms & Admin"]
        Notif["notifications"]
        Analytics["analytics · reports"]
        Admin["admin"]
    end

    Auth --> Common
    Auth --> Email
    Health --> Auth
    Weight --> Health
    Food --> FoodDB
    Activity --> Wear
    Domain --> Outbox
    Diet --> Health
    Diet --> Food
    Diet --> AI
    FoodRec --> Storage
    FoodRec --> Food
    FoodRec --> AI
    Voice --> STT
    Voice --> AI
    Voice --> Domain
    Coach --> Health
    Coach --> Analytics
    Coach --> AI
    Orch --> Health
    Orch --> Domain
    Orch --> AI
    Docs --> Storage
    Docs --> AI
    Notif --> Push
    Notif --> Outbox
    Analytics --> Domain
    Analytics --> Health
    Admin --> Auth
    Admin --> AI
    Admin --> Notif
```

---

## 3. Database Schemas and Relationships (MongoDB Atlas + Mongoose)

All 29 collections specified in Part 23 use:
- **`_id`:** `ObjectId`
- **`userId`:** Indexed `ObjectId` ref to `Users` on every user-owned collection (except global catalog `FoodItems` where `isSystem: true`).
- **`schemaVersion`:** Integer (starting at `1`) for safe zero-downtime migrations.
- **`source` (provenance enum):** `'manual' | 'imported' | 'ai_estimated' | 'external_provider'`
- **Timestamps & units:** Stored in **UTC** (`Date`), rendered in the user's IANA timezone (`HealthProfiles.timezone`). Canonical storage units: `kg`, `cm`, `ml`, `kcal`, `g`, `min`.
- **Soft delete & GDPR:** `deletedAt` for reversible records where needed; full cascading hard delete on GDPR account deletion (preserving anonymized/minimal `AuditLogs`).

```mermaid
erDiagram
    USERS ||--|| HEALTH_PROFILES : has
    USERS ||--o{ WEIGHT_LOGS : logs
    USERS ||--o{ BODY_MEASUREMENTS : logs
    USERS ||--o{ MEAL_PLANS : owns
    USERS ||--o{ FOOD_LOGS : logs
    FOOD_ITEMS ||--o{ FOOD_LOGS : referenced_by
    USERS ||--o{ RECIPES : owns
    USERS ||--o{ WATER_LOGS : logs
    USERS ||--o{ ACTIVITY_LOGS : logs
    USERS ||--o{ WORKOUTS : logs
    USERS ||--o{ SLEEP_LOGS : logs
    USERS ||--o{ HEALTH_JOURNALS : writes
    USERS ||--o{ HABITS : tracks
    HABITS ||--o{ HABIT_LOGS : records
    USERS ||--o{ AI_CONVERSATIONS : starts
    AI_CONVERSATIONS ||--o{ AI_MESSAGES : contains
    USERS ||--o{ AI_RECOMMENDATIONS : receives
    USERS ||--o{ HEALTH_EVENTS : timeline_of
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--|| NOTIFICATION_PREFERENCES : configures
    USERS ||--o{ NOTIFICATION_SUBSCRIPTIONS : registers
    USERS ||--o{ HEALTH_DOCUMENTS : uploads
    USERS ||--o{ VOICE_LOGS : records
    USERS ||--o{ FOOD_RECOGNITION_JOBS : submits
    USERS ||--o{ DAILY_HEALTH_SUMMARIES : aggregates
    USERS ||--o{ WEEKLY_REPORTS : generates
    USERS ||--o{ OUTBOX_EVENTS : emits
    USERS ||--o{ AUDIT_LOGS : triggers
```

### Complete 29-Collection Inventory

| # | Collection | Key Fields | Critical Indexes & Rules |
| --- | --- | --- | --- |
| 1 | `Users` | `email`, `passwordHash`, `googleSub`, `role` (`user\|admin`), `status` (`active\|suspended\|pending_delete`), `emailVerifiedAt`, `refreshSessions[]` (hashed token, familyId, ua, expiresAt, revokedAt), `planTier` (`free\|premium`), `aiQuotaOverride`, `consents{aiProcessing, healthDocs, photoStorage, marketing}`, `lastLoginAt` | Unique `email`, sparse unique `googleSub`, TTL/cleanup on expired sessions |
| 2 | `HealthProfiles` | `userId`, `name`, `dob`, `biologicalSex`, `heightCm`, `currentWeightKg`, `targetWeightKg`, `dietaryPreference` (`veg\|vegan\|egg\|non_veg`), `allergies[]`, `activityLevel`, `workoutSchedule`, `preferredCuisines[]` (incl. `odisha`), `dailyRoutine`, `sleepSchedule`, `healthConsiderations[]`, `goals[]`, `pregnancyStatus` (separately consented), `timezone`, `units`, `calculationSnapshot{version, bmi, bmr, tdee, targetCalories, proteinG, carbsG, fatG, safetyFlags[]}` | Unique `userId` |
| 3 | `WeightLogs` | `userId`, `weightKg`, `loggedAt`, `note`, `photoRef`, `source`, `isDeleted` | `{userId:1, loggedAt:-1}` |
| 4 | `BodyMeasurements` | `userId`, `waistCm`, `chestCm`, `hipCm`, `armCm`, `thighCm`, `neckCm`, `bodyFatPct`, `photoRefs[]`, `recordedAt`, `source` | `{userId:1, recordedAt:-1}` |
| 5 | `MealPlans` | `userId`, `title`, `type` (`daily\|weekly`), `startDate`, `endDate`, `cuisineTags[]`, `budgetLevel`, `targetCalories`, `days[]` (`meals[]` w/ ingredients, macros, fibre, prep, alternatives, nutritionSource, isEstimate), `groceryItems[]`, `promptVersion`, `modelVersion`, `status` (`active\|saved\|archived`) | `{userId:1, status:1, startDate:-1}` |
| 6 | `FoodLogs` | `userId`, `foodItemId?`, `recipeId?`, `mealType` (`breakfast\|lunch\|dinner\|snack`), `name`, `servings`, `servingUnit`, `calories`, `proteinG`, `carbsG`, `fatG`, `fiberG`, `micros{}`, `nutritionSource` (`verified_db\|user_custom\|ai_estimated`), `photoJobId?`, `voiceLogId?`, `loggedAt`, `source` | `{userId:1, loggedAt:-1}`, `{userId:1, mealType:1, loggedAt:-1}` |
| 7 | `FoodItems` | `name`, `aliases[]`, `region` (`odisha\|pan_india\|global`), `barcode?`, `servingSizeG`, `servingLabel`, `calories`, `proteinG`, `carbsG`, `fatG`, `fiberG`, `micros{}`, `nutritionSource` (`ifct_2017\|usda_fdc\|custom`), `isSystem`, `ownerUserId?`, `verified` | Text index `(name, aliases)`, sparse `barcode`, `{isSystem:1, region:1}` |
| 8 | `Recipes` | `userId`, `title`, `cuisine`, `dietType`, `ingredients[]`, `instructions[]`, `servings`, `nutritionPerServing{}`, `estimatedBudgetInr?`, `substitutions[]`, `isFavorite`, `source` | `{userId:1, isFavorite:1, createdAt:-1}` |
| 9 | `WaterLogs` | `userId`, `amountMl`, `loggedAt`, `source` | `{userId:1, loggedAt:-1}` |
| 10 | `ActivityLogs` | `userId`, `dateLocal`, `steps`, `distanceM`, `activeMinutes`, `caloriesBurnedEst`, `externalProvider?`, `externalRecordId?`, `source`, `loggedAt` | Unique sparse `{userId:1, externalProvider:1, externalRecordId:1}`, `{userId:1, dateLocal:-1}` (prevents duplicates!) |
| 11 | `Workouts` | `userId`, `title`, `category` (`gym\|strength\|cardio\|yoga\|walk\|sport`), `status` (`scheduled\|completed\|skipped`), `scheduledFor?`, `startedAt?`, `durationMin`, `caloriesBurnedEst`, `exercises[]` (`name, sets[{reps, weightKg, durationSec}]`), `notes`, `source` | `{userId:1, startedAt:-1}`, `{userId:1, status:1, scheduledFor:1}` |
| 12 | `SleepLogs` | `userId`, `sleepStart`, `wakeTime`, `durationMin`, `qualityScore`, `notes`, `source` | `{userId:1, sleepStart:-1}` |
| 13 | `HealthJournals` | `userId`, `dateLocal`, `mood` (1–5), `energy` (1–5), `stress` (1–5), `hunger` (1–5), `notes`, `achievements[]`, `tags[]`, `source` | `{userId:1, dateLocal:-1}` |
| 14 | `Habits` | `userId`, `title`, `category`, `frequency`, `targetPerPeriod`, `reminderTimeLocal?`, `isActive`, `currentStreak`, `longestStreak` | `{userId:1, isActive:1}` |
| 15 | `HabitLogs` | `userId`, `habitId`, `dateLocal`, `completed`, `value`, `note` | Unique `{habitId:1, dateLocal:1}` |
| 16 | `AIConversations` | `userId`, `title`, `contextType` (`coach\|diet\|sleep\|progress`), `lastMessageAt`, `archived` | `{userId:1, lastMessageAt:-1}` |
| 17 | `AIMessages` | `userId`, `conversationId`, `role` (`user\|assistant`), `content`, `model`, `promptVersion`, `inputTokens`, `outputTokens`, `estimatedCostUsd`, `feedback` (`up\|down\|null`), `createdAt` | `{conversationId:1, createdAt:1}` |
| 18 | `AIRecommendations` | `userId`, `type` (`daily_plan\|weekly_insight\|plateau_note`), `dateLocal`, `status` (`active\|completed\|dismissed`), `summary`, `nutritionRecs[]`, `activityRecs[]`, `hydrationNote`, `recoveryRecs[]`, `habitRecs[]`, `mealRecs[]`, `reminderSuggestions[]`, `safetyWarnings[]`, `dataGaps[]`, `completedItemIds[]`, `feedback`, `modelVersion`, `promptVersion`, `generatedAt`, `expiresAt`, `inputFingerprint` | `{userId:1, type:1, dateLocal:-1}` (prevents regen on every load!) |
| 19 | `HealthEvents` | `userId`, `category`, `eventType`, `sourceCollection`, `sourceId`, `occurredAt`, `dateLocal`, `title`, `summaryMeta{}` (minimal non-sensitive display metadata), `isDeleted` | Unique `{sourceCollection:1, sourceId:1}` (idempotent!), `{userId:1, occurredAt:-1}`, `{userId:1, category:1, occurredAt:-1}` |
| 20 | `Notifications` | `userId`, `type`, `title`, `body`, `channel` (`push\|in_app\|email`), `status` (`scheduled\|claimed\|sent\|failed\|read\|snoozed\|dismissed`), `scheduledFor`, `sentAt`, `readAt`, `snoozedUntil`, `attempts`, `lockOwner`, `lockedUntil`, `idempotencyKey`, `errorMessage?` | Unique `idempotencyKey`, `{status:1, scheduledFor:1}`, `{userId:1, status:1, createdAt:-1}` |
| 21 | `NotificationPreferences` | `userId`, `channels{push, inApp, email}`, `categories{meal, water, workout, sleep, weight, milestone, weeklyReport}`, `quietHours{enabled, startLocal, endLocal}`, `timezone`, `schedules[]` | Unique `userId` |
| 22 | `NotificationSubscriptions` | `userId`, `provider` (`fcm`), `token`, `userAgent`, `deviceLabel`, `isActive`, `lastSeenAt` | Unique `{provider:1, token:1}`, `{userId:1, isActive:1}` |
| 23 | `HealthDocuments` | `userId`, `title`, `docType` (`lab_report\|prescription\|other`), `storageKey`, `mimeType`, `sizeBytes`, `consentAcceptedAt`, `processingStatus` (`uploaded\|extracting\|ready\|failed`), `extractedTextRedacted?`, `structuredResults[]` (`marker, value, unit, refRange, flag`), `doctorQuestions[]`, `disclaimerShown`, `uploadedAt` | `{userId:1, uploadedAt:-1}` |
| 24 | `VoiceLogs` | `userId`, `provider`, `language`, `transcriptRaw`, `transcriptEdited?`, `intent` (`food\|water\|weight\|workout\|activity\|sleep\|journal\|unknown`), `extractedPayload{}`, `confidence`, `status` (`transcribed\|needs_confirmation\|confirmed\|cancelled\|failed`), `committedSourceId?`, `createdAt` | `{userId:1, createdAt:-1}` |
| 25 | `FoodRecognitionJobs` | `userId`, `storageKey?`, `retainImage`, `status` (`uploaded\|analyzing\|needs_confirmation\|confirmed\|failed`), `detectedItems[]` (`name, portionEstimate, confidence, matchedFoodItemId?, macrosEst, source`), `portionUncertaintyNote`, `modelVersion`, `promptVersion`, `confirmedFoodLogIds[]`, `imageDeletedAt?`, `createdAt` | `{userId:1, createdAt:-1}` |
| 26 | `DailyHealthSummaries` | `userId`, `dateLocal`, `caloriesIn`, `proteinG`, `carbsG`, `fatG`, `fiberG`, `waterMl`, `steps`, `activeMinutes`, `workoutCount`, `sleepMin`, `weightKg?`, `habitsCompleted`, `habitsTotal`, `computedAt` | Unique `{userId:1, dateLocal:1}` |
| 27 | `WeeklyReports` | `userId`, `weekStartLocal`, `weekEndLocal`, `metrics{}`, `weightTrend{}`, `aiSummary?`, `exportRefs{}`, `generatedAt` | Unique `{userId:1, weekStartLocal:1}` |
| 28 | `OutboxEvents` | `aggregateType`, `aggregateId`, `eventType`, `userId`, `payload{}`, `status` (`pending\|processing\|done\|dead_letter`), `attempts`, `nextRunAt`, `lockedUntil`, `idempotencyKey`, `lastError?` | Unique `idempotencyKey`, `{status:1, nextRunAt:1}` |
| 29 | `AuditLogs` | `actorUserId?`, `action`, `resourceType`, `resourceId?`, `metadataRedacted{}`, `ipPrefix`, `correlationId`, `createdAt` | `{createdAt:-1}`, `{actorUserId:1, createdAt:-1}` |

---

## 4. API Contract (REST · `/api/v1` · Swagger/OpenAPI)

### Standard Response Envelopes
- **Success:** `{ "success": true, "data": ..., "meta": { "correlationId": "...", "pagination"?: { "page": 1, "limit": 20, "total": 140, "hasNext": true } } }`
- **Error:** `{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details"?: [...] }, "meta": { "correlationId": "..." } }`
- **Auth:** `Authorization: Bearer <accessToken>` (15m JWT in memory) + `HttpOnly; Secure; SameSite` rotating refresh cookie (`/api/v1/auth/refresh`).
- **Health Probes (unversioned as specified):** `GET /api/health` (liveness) and `GET /api/ready` (MongoDB connectivity + env sanity).

### All 22 Route Groups

| Route Prefix | Key Endpoints & Purpose |
| --- | --- |
| `/api/v1/auth` | `POST /register`, `/login`, `/logout`, `/refresh`, `/verify-email`, `/resend-verification`, `/forgot-password`, `/reset-password`, `GET /google`, `GET /google/callback`, `GET /sessions`, `DELETE /sessions/:id` |
| `/api/v1/users` | `GET /me`, `PATCH /me`, `GET /me/consents`, `PATCH /me/consents`, `GET /me/export` (JSON bundle), `DELETE /me` (GDPR deletion + storage cleanup) |
| `/api/v1/health` | `GET /profile`, `PUT /profile`, `POST /onboarding`, `GET /calculations` (BMI/BMR/TDEE/macros + safety flags + version), `GET /calculations/history` |
| `/api/v1/weight` | `GET /logs`, `POST /logs`, `PATCH /logs/:id`, `DELETE /logs/:id`, `GET /summary` (weekly/monthly avg, trend, plateau analysis, conservative scenarios), `GET /measurements`, `POST /measurements`, `POST /photos` (signed upload URL) |
| `/api/v1/diet` | `GET /plans`, `GET /plans/:id`, `POST /plans/generate` (Gemini + IFCT/USDA grounded), `POST /plans/:id/meals/:mealId/regenerate`, `PATCH /plans/:id/meals/:mealId`, `DELETE /plans/:id`, `GET /recipes`, `POST /recipes`, `GET /grocery-lists`, `POST /grocery-lists/from-plan/:planId`, `PATCH /grocery-lists/:id` |
| `/api/v1/food` | `GET /items/search?q=&region=`, `GET /items/barcode/:code` (ready adapter), `POST /items/custom`, `GET /logs?date=`, `POST /logs`, `PATCH /logs/:id`, `DELETE /logs/:id`, `GET /favorites`, `POST /favorites/:foodItemId`, `GET /frequent` |
| `/api/v1/food-recognition` | `POST /analyze` (multipart image → validate → optional private store → Gemini vision → editable result), `GET /jobs/:id`, `POST /jobs/:id/confirm` (creates `FoodLogs` + `HealthEvents`), `DELETE /jobs/:id/image` |
| `/api/v1/voice` | `POST /transcribe-and-parse` (audio or transcript → STT → intent + structured draft), `GET /logs`, `POST /:id/confirm` (dispatches to validated domain service), `POST /:id/cancel` |
| `/api/v1/water` | `GET /logs?date=`, `POST /logs`, `DELETE /logs/:id`, `GET /summary?range=7d\|30d`, `PATCH /goal` |
| `/api/v1/activity` | `GET /logs?range=`, `POST /logs`, `PATCH /logs/:id`, `DELETE /logs/:id`, `POST /sync/:provider` (Health Connect / wearable adapter stub with dedup) |
| `/api/v1/workouts` | `GET /`, `POST /`, `PATCH /:id`, `DELETE /:id`, `GET /schedule`, `POST /custom-exercises` |
| `/api/v1/sleep` | `GET /logs?range=`, `POST /logs`, `PATCH /logs/:id`, `DELETE /logs/:id`, `GET /summary` (consistency & weekly report) |
| `/api/v1/ai-coach` | `GET /conversations`, `POST /conversations`, `GET /conversations/:id`, `POST /conversations/:id/messages`, `DELETE /conversations/:id`, `POST /messages/:id/feedback`, `GET /usage` |
| `/api/v1/orchestrator` | `GET /daily?date=` (cached active plan — never regenerates on load), `POST /daily/refresh` (manual w/ cooldown), `PATCH /recommendations/:id/items/:itemId` (complete/dismiss), `POST /recommendations/:id/feedback`, `GET /history` |
| `/api/v1/timeline` | `GET /?from=&to=&category=&q=&group=day\|week&page=`, `GET /:id`, `GET /export`, `POST /reconcile` (idempotent repair trigger) |
| `/api/v1/notifications` | `GET /`, `PATCH /:id/read`, `POST /:id/snooze`, `POST /:id/dismiss`, `GET /preferences`, `PUT /preferences`, `POST /subscriptions` (FCM token), `DELETE /subscriptions/:id`, `POST /test` (real FCM test push) |
| `/api/v1/journal` | `GET /`, `POST /`, `PATCH /:id`, `DELETE /:id` |
| `/api/v1/habits` | `GET /`, `POST /`, `PATCH /:id`, `DELETE /:id`, `POST /:id/toggle`, `GET /streaks` |
| `/api/v1/analytics` | `GET /daily?date=`, `GET /weekly?weekStart=`, `GET /monthly?month=` |
| `/api/v1/reports` | `GET /weekly`, `POST /weekly/generate`, `GET /export/csv?range=`, `GET /export/pdf?range=` |
| `/api/v1/documents` | `POST /upload` (consent required, private PDF storage), `GET /`, `GET /:id`, `GET /:id/signed-url`, `POST /:id/extract`, `GET /compare`, `DELETE /:id` |
| `/api/v1/admin` | `GET /overview`, `GET /users`, `PATCH /users/:id/status`, `GET /ai-usage`, `GET /notifications/stats`, `GET /food-items`, `POST /food-items`, `PATCH /feature-flags`, `GET /health-metrics` (`ADMIN` role only) |

---

## 5. Frontend Screen Inventory (MUI + 19 Core Nav Items)

### Public, Auth & Onboarding Routes
| Route | Screen | Notes |
| --- | --- | --- |
| `/` | Landing Page | SaaS showcase, features, Gemini safety promise, CTA |
| `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` | Auth Suite | Email/password + Google OAuth + error/loading states |
| `/onboarding` | Smart Onboarding | Multi-step profile, goals, diet/Odisha cuisine, allergies, routine, sleep, sensitive field consents |

### Authenticated App Shell (19 Main Navigation Items)
| # | Nav Item | Route | Primary Scope |
| --- | --- | --- | --- |
| 1 | Dashboard | `/app` | Non-crowded daily summary: calories, protein, water, steps, sleep, active Daily Plan card, quick voice/photo actions |
| 2 | Health Profile | `/app/profile` | Profile, consents, BMI/BMR/TDEE/macros w/ limitations & calculation version |
| 3 | Weight Tracker | `/app/weight` | Entries, trend chart, weekly/monthly averages, plateau analysis, body measurements, progress photos |
| 4 | AI Diet Planner | `/app/diet` | Daily/weekly plans, Indian/Odisha/budget/high-protein filters, meal regeneration, swaps, nutrition diff |
| 5 | Food Tracker | `/app/food` | Search (IFCT/USDA), barcode entry, custom food, favorites, frequent, photo recognition modal |
| 6 | Water Tracker | `/app/water` | Goal ring, quick-add buttons, custom log, weekly hydration chart |
| 7 | Activity Tracker | `/app/activity` | Steps, distance, active mins, wearable/Health Connect sync status |
| 8 | Workout Planner | `/app/workouts` | Strength/cardio/gym scheduling, exercise logger, history |
| 9 | Sleep Tracker | `/app/sleep` | Sleep/wake logs, duration, consistency score, weekly trends |
| 10 | AI Health Coach | `/app/coach` | Conversation list, context-aware Gemini chat, feedback, quota indicator |
| 11 | AI Daily Plan | `/app/daily-plan` | DailyHealthOrchestrator output, data gaps, safety warnings, check-offs, history |
| 12 | Health Timeline | `/app/timeline` | Chronological `HealthEvents`, search, date/category filters, day/week grouping, export |
| 13 | Habit Tracker | `/app/habits` | Habit CRUD, daily toggles, streaks, weekly consistency |
| 14 | Health Journal | `/app/journal` | Mood, energy, stress, hunger sliders, notes, achievements |
| 15 | Grocery Planner | `/app/grocery` | Generated shopping lists, categories, inventory, recipes, budget estimates, substitutions |
| 16 | Health Documents | `/app/documents` | Private PDF upload, consent gate, AI structured lab extraction, out-of-range flags, doctor questions |
| 17 | Reports & Analytics | `/app/reports` | Daily/weekly/monthly charts, CSV & PDF exports |
| 18 | Notifications | `/app/notifications` | History, read/snooze/dismiss, quiet hours, timezone, FCM browser opt-in |
| 19 | Settings | `/app/settings` | Dark/light theme, units, reminders, sessions, consents, GDPR data export, delete account |

- **Global Utility (Modal/FAB):** Voice Logging drawer (`Mic -> Transcript -> Edit -> Confirm -> API`) accessible from the top bar / dashboard.
- **Separate Admin Shell (`/admin/*`, `ADMIN` role only):** Overview, Users, AI Usage & Cost, Notification Stats, Food Database, Feature Config, System Health.

---

## 6. Authentication & Security Approach

- **Password hashing:** `argon2id` (`@node-rs/argon2`).
- **Tokens & sessions:** 15-min JWT access token (in memory only) + 30-day opaque refresh token hashed (SHA-256) inside `Users.refreshSessions` with `HttpOnly; Secure; SameSite` cookie, rotation on every refresh, and reuse-detection family revocation.
- **Session management:** View active devices/sessions and revoke individually or globally.
- **Account lifecycle:** Email verification tokens (hashed, expiring), password reset (single-use, generic response to prevent email enumeration), account suspension check on every auth request, recovery workflow, Google OAuth 2.0.
- **Authorization:** NestJS `JwtAuthGuard` + `RolesGuard` (`user`/`admin`) + strict ownership filtering (`{ _id, userId: currentUser.id }`). Never trust `userId` from payload.
- **API & Transport Security:** Helmet headers, strict CORS allowlist, NestJS `@nestjs/throttler` rate limiting (tight on `/auth`, `/ai-*`, `/documents`), DTO validation (`ValidationPipe` whitelist + `forbidNonWhitelisted`), centralized exception filter with sensitive-data redaction, request correlation IDs (`x-correlation-id`).
- **Privacy & Medical Safety:** Separate opt-in consents for AI processing, health documents, and photo storage; minimal anonymized context sent to Gemini; short-lived signed URLs for private files; explicit non-medical disclaimers on BMI, AI Coach, food estimates, and lab extractions.
- **Auditability:** Security, auth, admin, export, and deletion actions recorded in `AuditLogs`.

---

## 7. Gemini Integration Architecture

All Gemini calls flow strictly through `apps/api/src/providers/ai/` (zero frontend API keys):

1. **Provider abstraction:** `AiProvider` interface → `GeminiProvider` (`@google/genai`), configurable models via env (`GEMINI_MODEL_FAST`, `GEMINI_MODEL_PRO`, `GEMINI_MODEL_VISION`).
2. **Prompt Registry:** Versioned templates (`diet-plan.v1`, `orchestrator.v1`, `coach.v1`, `food-vision.v1`, `voice-intent.v1`, `doc-extract.v1`) persisted alongside every `AIRecommendation` / `AIMessage` / `FoodRecognitionJob`.
3. **Structured Output Validation:** Every JSON call uses Gemini `responseSchema` **and** server-side Zod validation. Malformed responses trigger 1 bounded repair retry, then safe failure (never silent fake data!).
4. **Nutritional Grounding:** Diet Planner & Food Recognition cross-check items against `FoodItems` (IFCT 2017 / USDA FDC) and explicitly tag unverified items as `nutritionSource: 'ai_estimated'` with uncertainty notes.
5. **Token & Cost Tracking:** Every call records `model`, `promptVersion`, `inputTokens`, `outputTokens`, `estimatedCostUsd`, `latencyMs`, and `status` — aggregated in Admin AI metrics and checked against per-user quotas.
6. **Orchestrator Caching:** `DailyHealthOrchestrator` computes an `inputFingerprint` hash and stores active plans in `AIRecommendations` — never regenerates on page load; respects manual refresh cooldowns.
7. **Safety Guardrails:** System prompts forbid diagnosis, prescriptions, and extreme deficits; deterministic safety rules run **before and after** AI calls; self-harm/emergency keywords trigger static helpline guidance.
8. **Testing:** `MockAiProvider` used strictly in Jest/Playwright tests (never enabled in production).

---

## 8. Render Deployment Blueprint (`render.yaml`)

| Service | Type | Config | Purpose |
| --- | --- | --- | --- |
| `fitmind-web` | Static Site | Build: `npm run build -w @fitmind/web` · Publish: `apps/web/dist` · Rewrite `/* -> /index.html` | React 19 + MUI PWA over HTTPS CDN |
| `fitmind-api` | Web Service (Node 24) | Build: `npm run build -w @fitmind/api` · Start: `node apps/api/dist/main.js` · Health: `/api/ready` · Binds `0.0.0.0:$PORT` | NestJS API + Swagger (disabled or protected in prod) |
| `fitmind-cron-outbox` | Cron Job (`*/5 * * * *`) | `node apps/api/dist/jobs/run.js outbox-dispatch` | Dispatches `OutboxEvents` → `HealthEvents` & retries |
| `fitmind-cron-notifications` | Cron Job (`*/5 * * * *`) | `node apps/api/dist/jobs/run.js notifications-dispatch` | Atomically claims due reminders & sends via FCM |
| `fitmind-cron-orchestrator` | Cron Job (`0 */6 * * *`) | `node apps/api/dist/jobs/run.js orchestrator-refresh` | Controlled daily plan refresh in user morning windows |
| `fitmind-cron-weekly-reports` | Cron Job (`0 3 * * 1`) | `node apps/api/dist/jobs/run.js weekly-reports` | Aggregates weekly summaries & reports |

- **External Services (no Render disk persistence, no self-hosted Mongo, no Nginx):**
  - **MongoDB Atlas** (Replica Set URI in `MONGODB_URI`)
  - **Google Gemini API** (`GEMINI_API_KEY`)
  - **Firebase Cloud Messaging** (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, frontend VAPID key)
  - **Private Object Storage / Cloudinary** (`STORAGE_PROVIDER`, bucket/cloud creds)
  - **Email Provider** (`EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`)
  - **Google OAuth** (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, callback URL)
- **CI/CD:** GitHub Actions runs lint, typecheck, Jest (API), RTL (web), build, and Playwright smoke tests on PRs/`main`; Render auto-deploys `main` after green checks.

---

## 9. Implementation Roadmap (Milestones M1–M9)

| Milestone | Scope | Verification Gate |
| --- | --- | --- |
| **M1** | Monorepo foundation, NestJS + MongoDB Atlas/Mongoose, Auth (JWT + rotating refresh + email verify + reset + Google OAuth + sessions), Users/Consents, MUI Emerald/Teal theme + PWA shell, `/api/health` & `/api/ready`, `render.yaml` | Jest auth + isolation tests, RTL login/onboarding tests, clean prod builds |
| **M2** | `HealthCalculationService` (BMI/BMR/TDEE/macros/safety), Health Profile, Weight Tracker, Body Measurements, plateau/trend analysis, progress photo upload, core Dashboard | Unit tests on all formulas + edge cases, DB persistence & UI charts |
| **M3** | `FoodItems` (IFCT 2017/USDA seed), Food Tracker, custom foods/recipes/favorites, AI Diet Planner (Indian/Odisha/veg/vegan/egg/non-veg/budget) | Gemini mocked + live schema validation test, nutrition totals sync w/ dashboard |
| **M4** | AI Health Coach (conversations, history, feedback, quotas) & `DailyHealthOrchestrator` (caching, fingerprint, safety rules, completions) | Quota/error/invalid-AI tests, no regeneration on page load verified |
| **M5** | Voice-based health logging (STT → intent → edit → confirm → API) & AI Food Photo Recognition (multimodal → editable confirm → image delete) | Confirmation gates enforced, ambiguity & failure handling verified |
| **M6** | Unified `HealthTimeline` (`HealthEvents` + `OutboxEvents` + reconciliation) & Notification Engine (FCM Web Push, quiet hours, tz, snooze, Render Cron runner) | Idempotent event sync, atomic cron claim tests, live FCM test or marked pending creds |
| **M7** | Activity (manual + wearable adapter), Workouts, Sleep, Habits & streaks, Health Journal, Health Documents (private PDF + consent + AI lab extraction), Grocery Planner | Document signed-URL privacy, duplicate activity prevention, end-to-end CRUD |
| **M8** | Daily/Weekly/Monthly Analytics, Reports (PDF & CSV exports), Admin console, SaaS readiness (plans/quotas), GDPR export & account deletion | RBAC negative tests, export/delete verification, admin metrics accuracy |
| **M9** | Security & authorization audit, full Jest + RTL + Playwright suite, documentation pack (`docs/*`), Render production deployment & smoke check | All builds green, live Render URLs verified, zero critical mock dependencies |

---

## 10. Technical Risks, Dependencies & Architectural Conflicts

### Technical Risks & Mitigations
| Risk | Impact | Mitigation |
| --- | --- | --- |
| **MongoDB transactions require Replica Set** | High | MongoDB Atlas provides replica set natively; Jest uses `mongodb-memory-server` replset; reconciliation cron handles edge failures |
| **Cloudinary public URLs vs. private medical PDFs** | High | Abstract `StorageProvider`; prefer private S3/R2 bucket with short-lived presigned URLs for `HealthDocuments` & progress photos |
| **Cross-domain refresh cookies on `*.onrender.com`** | High | Use sibling custom subdomains (`app.<domain>` + `api.<domain>`) with `SameSite=Lax`, or configure `SameSite=None; Secure` + CSRF protections if on separate domains |
| **Render Free Web Service sleep / cold starts** | Medium | Use Starter+ instance for production API; Cron Jobs run as standalone CLI processes (no sleeping HTTP wakeup needed) |
| **Android Health Connect is on-device only** | Medium | Web/PWA cannot call Android Health Connect directly; design `WearableAdapter` interface + manual CSV/JSON import now, native Android bridge later |
| **Low-RAM PDF rendering / parsing on Render** | Medium | Use lightweight `pdfkit` for export & `pdf-parse` for text extraction (never bundle Chromium/Puppeteer) |
| **Gemini hallucinations / cost / medical liability** | High | Strict `responseSchema` + Zod validation, IFCT/USDA grounding, explicit `ai_estimated` tags, non-medical disclaimers, token quotas |
| **MUI + Emerald WCAG AA contrast** | Low | Use `#059669` with white text in light mode and `#10B981` with `#042F2E` ink in dark mode |
| **External credentials not yet provisioned** | Medium | Track Atlas, Gemini, Firebase, Storage, Email, and OAuth setup explicitly in `PROJECT_STATUS.md` — never claim untested integrations work |

### Missing Decisions to Confirm Before / During M1
1. **Email provider:** Confirm **Resend** (recommended for Render — HTTPS API, avoids blocked SMTP ports) or another provider.
2. **Private storage provider:** Confirm **Cloudflare R2 / AWS S3** (recommended for private medical PDFs) vs. **Cloudinary** authenticated mode.
3. **Nutrition database strategy:** Confirm seeding curated **IFCT 2017** (Indian/Odisha foods) locally in MongoDB + optional **USDA FoodData Central** API key.
4. **Voice transcription default:** Confirm **Gemini audio** (zero extra vendor) vs. **Deepgram/Whisper**, with browser Web Speech API fallback.
5. **Custom domain:** Confirm whether Render will use custom sibling subdomains (`app.*` / `api.*`) for first-party refresh cookies.
6. **Admin bootstrap & initial AI quotas:** Confirm first admin email env var and default free-tier daily/monthly AI request caps.
7. **External credentials readiness:** Let me know which keys you already have (MongoDB Atlas URI, Gemini API key, Firebase project, Storage, Resend, Google OAuth) so we can prioritize real integration tests vs. marking them pending configuration.
