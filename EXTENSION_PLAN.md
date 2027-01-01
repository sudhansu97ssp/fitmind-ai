# FitMind AI — 10-Feature Extension Audit & Implementation Plan

> **Audit Baseline:** Commit `092af0a` (`main`) — 19/19 core modules + Admin Console live, 9/9 API Jest suites (26/26 tests) passing, `build:shared`, `typecheck`, `build:api`, and `build:web` (PWA) all green.  
> **Principle:** **Preserve first. Extend second. Improve third. Never break existing functionality.**

---

## 1. Verified Repository Audit Summary

- **Monorepo:** npm workspaces (`packages/shared`, `apps/api`, `apps/web`).
- **Backend:** NestJS 11 + TypeScript + Mongoose + MongoDB Atlas (ephemeral `mongodb-memory-server` fallback strictly in non-prod `dev-inmemory.ts`). Global `JwtAuthGuard`, `RolesGuard`, `ThrottlerGuard`, `ResponseEnvelopeInterceptor`, `AllExceptionsFilter`, `CorrelationIdMiddleware`, Swagger at `/api/docs`.
- **Existing Providers (Reused — NO duplicates):**
  - `AI_PROVIDER` (`GeminiAiProvider` via `@google/genai`, `gemini-3.5-flash-lite`, structured JSON + vision, Zod validation, retries, `ai_usage_logs`).
  - `PUSH_PROVIDER` (`FcmPushProvider` — honest `503` until Firebase creds exist).
  - `EMAIL_PROVIDER` (`ConfigurableEmailProvider` — honest `console_not_sent` until Resend creds exist).
- **Existing Background Infrastructure:** Persistent MongoDB `outbox_events` + `notifications` + standalone CLI runner `apps/api/src/jobs/run.ts` + Render Cron Jobs in `render.yaml` (no Redis/BullMQ).
- **Frontend:** React 19 + TypeScript + Vite + Material UI (Emerald/Teal dark & light theme, `Plus Jakarta Sans` / `Inter` / `tabular-nums`), Zustand (`authStore`, `uiStore`), TanStack Query v5, React Hook Form + Zod, Axios w/ single-flight refresh queue, Recharts, Day.js, PWA (`vite-plugin-pwa`), mobile bottom nav bar w/ Voice FAB.

---

## 2. Feature-to-Existing-Module Dependency Map & Gap Analysis

| # | Extension Feature | Existing Modules Reused | New Collection(s) | New Route Prefix | Release |
| --- | --- | --- | --- | --- | --- |
| **01** | **Personal Health Digital Twin** | `health` (`HealthCalculationService`, `health_profiles`), `weight`, `food`, `water`, `activity` (`workouts`, `sleep`), `habits-journal`, `reports`, `ai` | `digital_twin_snapshots` | `/api/v1/digital-twin` | **R1** |
| **02** | **What-if Health Simulator** | `health` (`HealthCalculationService`), `weight`, `food`, `water`, `activity`, `ai` | `health_scenarios` | `/api/v1/simulations` | **R1** |
| **03** | **Proactive AI Assistant** | `orchestrator`, `notifications` (quiet hours, timezone, snooze/dismiss), `ai-coach`, `food`, `water`, `weight`, `activity`, `habits-journal`, `ai`, `jobs/run.ts` | *Reuses `ai_recommendations` & `notifications`* (optional `proactive_insights` meta) | `/api/v1/proactive-assistant` | **R1** |
| **04** | **Health Pattern Detection** | `weight`, `food`, `water`, `activity` (`workouts`, `sleep`), `habits-journal`, `ai` | `health_pattern_insights` | `/api/v1/patterns` | **R1** |
| **05** | **Smart Pantry** | `food` (`food_items`, `food_logs`), `diet` (`meal_plans`), `grocery` (`grocery_items`, `recipes`), `ai` | `pantry_items`, `pantry_transactions` | `/api/v1/pantry` | **R2** |
| **06** | **Restaurant Meal Assistant** | `food` (`food_items`, `food_logs`), `food-recognition` (Gemini Vision pattern), `ai` | `restaurant_meals` | `/api/v1/restaurant-meals` | **R2** |
| **07** | **Recovery Intelligence** | `activity` (`sleep_logs`, `workouts`, `activity_logs`), `habits-journal` (`health_journals`), `ai` | `recovery_assessments` | `/api/v1/recovery` | **R2** |
| **08** | **Smart Calendar Integration** | `notifications` (preferences, timezone, reminders), `activity` (`workouts`), `users` | `calendar_connections`, `calendar_events` | `/api/v1/calendar` | **R3** |
| **09** | **Friends & Couple Challenges** | `users`, `habits-journal` (`habits`), `activity`, `water`, `weight` (opt-in summary only — ZERO private data leaked!) | `social_groups`, `group_memberships`, `challenges`, `challenge_participants`, `challenge_progress` | `/api/v1/social-groups`, `/api/v1/challenges` | **R3** |
| **10** | **AI Workout Form Assistant** | `activity` (`workouts`), `ai`, `storage` abstraction (honest `503` when binary video storage unconfigured) | `workout_form_analyses` | `/api/v1/workout-form` | **R3** |

---

## 3. External Integration & Safety Notes

- **Digital Twin / What-if / Pattern Detection / Recovery:** Pure **deterministic math & statistical correlation** in the backend (Pearson correlation, trend slopes, rolling windows, missing-data coverage ratios — **missing records are NEVER treated as zero!**). Gemini strictly explains validated JSON snapshots when `aiProcessing` consent is enabled.
- **Google Calendar (R3):** Abstracted behind `CalendarProvider`; returns honest `503 CALENDAR_OAUTH_NOT_CONFIGURED` until Google Calendar OAuth credentials are provisioned. Never creates external events without explicit user authorization.
- **Workout Form Assistant (R3):** Abstracted behind `PoseAnalysisProvider` (landmarks/pose-estimation interface — honest about LLM limitations for frame-by-frame biomechanics and never diagnoses injuries).

---

## 4. Rollout & Verification Sequence (ALL COMPLETE)

1. **Release 1 (Core Intelligence) — COMPLETE:** Digital Twin → What-if Simulator → Proactive AI Assistant → Health Pattern Detection → `ext-r1.spec.ts` (3/3 passing) + Vite build + GitHub push (`2279518`).
2. **Release 2 (Nutrition & Recovery) — COMPLETE:** Smart Pantry → Restaurant Meal Assistant → Recovery Intelligence (timezone-aware) → `ext-r2-r3.spec.ts` + Vite build.
3. **Release 3 (Advanced Experience) — COMPLETE:** Smart Calendar → Friends & Couple Challenges (privacy-safe opt-in leaderboard + safe daily goals) → Workout Form Assistant (text cues + honest video `503`) → `ext-r2-r3.spec.ts` (7/7 passing) + full regression (11/11 suites, 36/36 tests total).

All new collections include `userId` ownership scoping (or explicit opt-in group membership), indexes, timestamps, and are cascaded into `GET /api/v1/users/me/export` (`version: 8`) and `DELETE /api/v1/users/me`.
