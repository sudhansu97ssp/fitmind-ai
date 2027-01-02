# FitMind AI — Advanced Platform Enhancement Audit & Roadmap

> **Audit Date:** 2027-01-02  
> **Baseline Commit:** `97d3536` (`main`)  
> **Principle:** Preserve existing FitMind AI modules, authentication, schemas, AI provider, and UI design system. Extend incrementally — never duplicate or rebuild working features.

---

## 1. Existing Repository Audit Summary

### Backend (`apps/api/src/modules/` — 31 Modules Live)
- **Core Auth & SaaS:** `auth` (JWT + rotating HttpOnly refresh cookies + reuse detection + session revoke), `users` (consents, GDPR export v8, cascade delete), `audit`, `admin` (RBAC `user`/`admin`, user suspension, AI usage/token/cost stats, audit logs), `outbox`.
- **Health & Nutrition:** `health` (`HealthCalculationService` w/ BMI, Mifflin-St Jeor BMR/TDEE, safe calorie floors, Deurenberg & US Navy body composition, lean/skeletal muscle/bone ref./metabolic age), `weight`, `food` (33 IFCT/Odisha/USDA seeded items), `water`, `diet` (1/7/15/30/60/90-day rotating plans), `grocery`.
- **Activity, Wellness & Docs:** `activity` (`activity_logs`, `workouts`, `sleep_logs`), `habits-journal`, `documents` (dual-consent Gemini lab text extraction; binary PDF upload returns honest `503`), `reports` (timezone-aware analytics, RFC 4180 CSV, multi-page vector PDF 1.4).
- **AI, Multimodal & Engagement:** `ai-coach` (crisis guard + quotas), `orchestrator` (`inputFingerprint` caching), `voice` (confirmation-gated Web Speech API), `food-recognition` (Gemini Vision), `timeline` (`health_events`, idempotent reconcile), `notifications` (quiet hours, timezone, snooze/dismiss; FCM returns honest `503`).
- **Extension Releases R1–R3 (All 10 Features Implemented):** `digital-twin`, `simulations`, `proactive-assistant`, `patterns`, `pantry`, `restaurant`, `recovery`, `calendar` (Google OAuth returns honest `503`), `social` (`social_groups`, `challenges`, privacy-safe leaderboards), `workout-form` (text coaching cues; binary video returns honest `503`).
- **Central Providers:** `AI_PROVIDER` (`GeminiAiProvider`, `gemini-3.5-flash-lite`), `EMAIL_PROVIDER` (`console`/`resend`), `PUSH_PROVIDER` (`fcm`).

### Frontend (`apps/web/src/features/` — 22 Dirs + Shell)
- React 19 + TypeScript + Vite + Material UI (Emerald `#059669` / Teal `#0D9488`, light/dark theme, `responsiveFontSizes`).
- Collapsible categorized sidebar (3 pinned essentials + 5 accordion groups), desktop compact icon rail (`264px ↔ 76px`), `Ctrl+K` quick-jump Command Palette, centered 5-column mobile bottom bar w/ Voice FAB, show/hide password toggles, full PNG PWA icons (`192`, `512`, `maskable`, `180` Apple touch icon).
- Upgraded Dashboard with Body Composition & Metabolic Estimate panel + 4 comparison charts.

### Shared (`packages/shared/src/`) & Infra
- `enums.ts`, `m2.ts`–`m7.ts`, `ext-r1.ts`, `ext-r2-r3.ts`, `index.ts`.
- Free-tier Render Blueprint (`render.yaml`), `.npmrc` (`legacy-peer-deps=true`), non-incremental API build emit verified.

### Baseline Test & Build Status
- **Builds:** `build:shared`, `typecheck`, `build:api`, `build:web` (PWA `14 entries`) — **PASS**.
- **Tests:** 11 API Jest suites (36+ tests) + 2 Web RTL suites (3 tests) verified green across recent commits (`health-calculation.spec.ts` 7/7, `m8-reports-admin.spec.ts` 2/2, `ext-r1.spec.ts` 3/3, `ext-r2-r3.spec.ts` 7/7, `test:web` 2/2).

### Notable Audit Findings (Debt / Quick Fixes)
1. **Stale gap text in `orchestrator.module.ts` line 211:** Still pushes `"Sleep, steps, and workout modules arrive in Milestone 7."` — should pull real live data from `activity_logs`, `workouts`, `sleep_logs`, `habits`, and `recovery_assessments`!
2. **Inline prompts scattered across services:** `diet`, `ai-coach`, `orchestrator`, `pantry`, `restaurant`, `workout-form`, `documents`, `digital-twin`, `patterns`, `simulations` embed prompt strings directly instead of using a centralized versioned Prompt Registry.
3. **`ai-coach` & `orchestrator` don't share a Tool Registry or multi-agent router yet.**
4. **No B2B multi-org tenancy (`tenantId`/`organizationId`)** — current platform is B2C per-user isolated SaaS (`userId` derived from JWT + `user`/`admin` RBAC).

---

## 2. Feature Dependency Map & Gap Analysis

| Spec Capability | Status | Existing Assets to Reuse | Missing / New Additions |
| --- | --- | --- | --- |
| **3.1 Health Metric Registry & Observations** | **Gap** | `health_profiles`, `weight_logs`, `body_measurements`, `food_logs`, `sleep_logs`, `workouts`, `activity_logs`, `health_journals` | `health_metric_definitions` (catalog for Body Comp, Cardiovascular, Metabolic, Lipids, Kidney, Liver, Micronutrients, Reproductive [opt-in], Records), `health_observations` (user-scoped, versioned, provenance + retained range snapshot) |
| **3.2 Reference Range Engine** | **Gap** | `HealthCalculationService` (standard BMI only) | `health_reference_ranges` (WHO + **South Asian/Asian BMI thresholds** 23.0/27.5, age/sex/lab-specific ranges, ICMR-NIN / clinical guideline metadata & versions) |
| **3.3 Personalized Health Target Engine** | **Partial** | `HealthCalculationService` (BMI, BMR, TDEE, macros, safe floors, body comp) | Extend with WHR/WHtR, Asian BMI screening category, clinician-provided overrides, fibre/water/activity/sleep targets |
| **3.4 Health Scorecard** | **Gap** | `reports`, `digital-twin`, `recovery`, `health` | Domain-grouped Scorecard API + UI (never averages unrelated domains into a misleading single score; missing = `not_measured`, never normal) |
| **4.x Extensions 01–10 (Twin, Sim, Proactive, Patterns, Form, Pantry, Restaurant, Recovery, Calendar, Challenges)** | **Already Built (R1–R3)** | All 10 backend modules + UI pages live | Deepen integration into Tool Registry, Scorecard, and Orchestrator as phases advance |
| **5.x Central AI Orchestrator & 8 Specialist Agents** | **Partial** | `orchestrator`, `ai-coach`, `AI_PROVIDER` | Centralized `PromptRegistry`, `AiToolRegistry` (typed, ownership-checked, confirmation-gated, audited), `AgentRouter` (8 specialist agent configs sharing 1 `AI_PROVIDER`) |
| **6.x Multimodal AI** | **Partial** | Voice (`voice`), Food Vision (`food-recognition`), Lab Text (`documents`), Form Text (`workout-form`) | External S3/R2 storage for medical report images/PDFs/progress photos + CV pose worker for workout video (currently honest `503`) |
| **7.x AI Tool Calling & Action Execution** | **Gap** | Existing domain services (`Health`, `Weight`, `Food`, `Water`, `Diet`, `Pantry`, `Calendar`, `Reports`, etc.) | Controlled `AiToolRegistry` wrapping approved read/write service methods + `ai_execution_records` audit trail + explicit confirmation tokens for mutations |
| **8.x AI Personalization & Memory** | **Gap** | `health_profiles`, `users.consents`, `ai_conversations` | `user_ai_context` (separated into authoritative facts, approved preferences, summaries, observations; review/edit/delete/expiry UI) |
| **9.x RAG & Knowledge Engine** | **Gap** | `documents`, `food_items` | Chunking/metadata retrieval service (start with structured keyword/tag index over user docs & trusted guidelines; Atlas Vector Search optional later) |
| **10.x Predictive AI & Analytics** | **Partial** | `simulations`, `patterns`, `weight` (plateau/scenarios) | Unified baseline deviation & confidence envelope metadata across domains |
| **11.x Proactive Automation** | **Partial** | `proactive-assistant`, `outbox`, `notifications`, `jobs/run.ts` | Approval-gated workflow runner (`ai_workflow_runs`) linked to `AiToolRegistry` (paid cron needed on Render for unattended execution) |
| **12–15.x Model Router, Prompt Mgmt, Safety, Eval & Observability** | **Partial** | `ai_usage_logs`, `admin`, crisis guard, Zod output validation | Centralized `ModelRouter`, `PromptRegistry` (versioned files + DB metadata), automated eval test datasets, Admin AI observability breakdown |
| **16.x Frontend AI Experiences** | **Partial** | `AiCoachPage`, `DailyPlanPage`, `DashboardPage`, `Release1Pages` | Add **AI Command Centre** (preview + confirm actions), **Health Scorecard**, **Health Metrics / Labs Log** (with Asian BMI & Reference Ranges), **AI Memory Manager** |

---

## 3. Recommended 8-Phase Execution Plan (Incremental, Non-Breaking)

1. **Phase 1 — Foundation: Metric Registry, Reference Range Engine, Central Prompt Registry, AI Tool Registry & Orchestrator Fix — COMPLETE**
   - `packages/shared/src/metrics.ts` (12 metric domains, observation/range/prompt/tool/execution DTOs).
   - `metrics` module (`health_metric_definitions` — 47 seeded definitions, `health_reference_ranges` w/ WHO + South Asian BMI `23.0`/`27.5` + ADA + AHA + KDIGO + ICMR-NIN, `health_observations` w/ retained range snapshots + `sensitiveHealthFields` consent gate + cross-user isolation).
   - `ai-core` module (`PromptRegistryService` + `AiToolRegistryService` w/ Zod schemas, JWT ownership injection, confirmation gate on `createReminder` reusing `createReminderSchema`, `ai_execution_records`).
   - Upgraded `orchestrator.module.ts` to `orchestrator.v2` using live `activity_logs`, `workouts`, `sleep_logs`, `habits`, `recovery_assessments`, and `health_observations` (stale Milestone 7 string removed).
   - Frontend `HealthMetricsPage` (`/app/metrics`, mobile-responsive, domain tabs, custom lab ranges).
   - GDPR export bumped to `version: 9` + cascade deletion.
   - Verified: `phase1-metrics-aicore.spec.ts` **4/4 passing**; full regression **12/12 API suites (41/41 tests)** green.
2. **Phase 2 — Health Intelligence Layer — COMPLETE**
   - Extended `HealthCalculationService` w/ **Asian/South Asian BMI screening (`23.0` / `27.5` — WHO Asia-Pacific / ICMR-NIN)**, **WHtR**, and **WHR**.
   - Added `ScorecardModule` (`/api/v1/scorecard`) + `HealthScorecardPage` (`/app/scorecard`) grouped across Body Composition, Cardiovascular, Metabolic, Lipid Profile, Nutrition & Hydration, Fitness & Activity, Sleep & Recovery, Mental Wellness, and consent-gated Reproductive Health (never averages unrelated domains into a single misleading score; `not_measured` != normal).
   - Verified: `phase2-scorecard.spec.ts` + `phase1-metrics-aicore.spec.ts` + `health-calculation.spec.ts` (**3/3 suites, 13/13 tests** passing) + full builds green.
3. **Phase 3 — Multi-Agent Router (8 Specialist Agents) — COMPLETE**
   - `packages/shared/src/agents.ts` (`SpecialistAgentIdEnum` across all 8 specialists, `agentAnalyzeRequestSchema`, epistemic synthesis schema separating `confirmedFacts`, `possibleExplanations`, `missingInformation`, and `actionPlan`).
   - Consolidated `AgentRouterService` inside `apps/api/src/modules/ai-core/ai-core.module.ts` (zero circular deps, reuses single `AI_PROVIDER`, `PromptRegistryService`, and audited `AiToolRegistryService`). Exposed `GET /api/v1/ai-core/agents` and `POST /api/v1/ai-core/agents/analyze`.
   - Integrated `MultiAgentPanel` directly inside `AiCoachPage.tsx` (`/app/coach` — zero duplicate chat screens).
   - Verified: `phase3-agent-router.spec.ts` + `phase1-metrics-aicore.spec.ts` (**2/2 suites, 6/6 tests**) + full builds green.
4. **Phase 4 — Memory, Personalization & RAG Foundation — COMPLETE**
   - `packages/shared/src/memory-rag.ts` + `AiMemoryModule` (`/api/v1/ai-memory` CRUD, expiry filtering, clear-all, strict `userId` isolation; `/api/v1/rag/search` hybrid retrieval across versioned WHO/ICMR-NIN/ADA/AHA guidelines, approved memory, recipes, and consent-gated `health_documents` with citations).
   - Wired into `AgentRouterService` so specialist agents honor user preferences and cite guidelines automatically.
   - Mounted `AiMemoryCard` inside `SettingsPage.tsx` (review/add/delete/clear + live knowledge search).
   - GDPR export bumped to `version: 10` (`aiMemoryItems`) + cascade delete.
   - Verified: `phase4-memory-rag.spec.ts` + `phase3-agent-router.spec.ts` + `phase1-metrics-aicore.spec.ts` (**3/3 suites, 8/8 tests**) + full builds green.
5. **Phase 5 — AI Command Centre & Enhanced Frontend — COMPLETE**
   - Built `CommandCentrePage.tsx` (`/app/command-centre`) with quick workflow actions, **Preview → Confirm → Execute** dialogs for mutating actions (`createReminder`, `sync-grocery`), read-only tool runners (`calculateHealthMetrics`, `getLatestMetrics`, `recovery/assess`, PDF report download), full **Approved Tool Registry** explorer, and live **Execution Audit Trail** (`ai_execution_records`).
   - Added to **Insights & AI Tools** sidebar group & `Ctrl+K` Command Palette.
   - Verified: `build:shared`, `typecheck -w @fitmind/web`, `build:web` (PWA `14 entries`) green.
6. **Phase 6 — Multimodal Hardening & External Adapters — COMPLETE (Adapter Ready; Credentials Pending)**
   - Added global `StorageModule` (`STORAGE_PROVIDER` / `ConfigurableStorageProvider`) with `GET /api/v1/storage/capabilities` and `POST /api/v1/storage/presign-upload`.
   - Enforces strict MIME allowlists & max size limits per category (`progress_photo`, `food_photo`, `health_document`, `workout_video`), generates user-scoped object keys (`users/{userId}/{category}/{uuid}.{ext}`), and returns honest `503 STORAGE_NOT_CONFIGURED` until S3/R2 or Cloudinary creds exist.
   - Verified: `phase6-storage.spec.ts` (**PASS**), `typecheck`, `build:api`.
7. **Phase 7 — Proactive Approval-Gated Workflows — COMPLETE**
   - `WorkflowsModule` (`/api/v1/workflows`, `ai_workflow_runs`): idempotent daily condition detection (`pantry_low_stock_sync`, `hydration_reminder`, `recovery_rest_day_reminder`), `pending_approval` → `approve` (executes once via `AiToolRegistryService` / `PantryService`; blocks double execution!) or `dismiss`, strict `userId` isolation.
   - Mounted `WorkflowsSection` inside `CommandCentrePage.tsx` (`/app/command-centre`).
8. **Phase 8 — AI Evaluation, Observability & Full Regression — COMPLETE**
   - `AiObservabilityModule` (`/api/v1/admin/ai-observability/overview`, `@Roles('admin')`): aggregates real `ai_usage_logs` (requests, failures, error rate %, latency, tokens, estimated USD cost by feature & model) + `ai_execution_records` (`blockedConfirmations`, tool stats).
   - GDPR export bumped to `version: 11` (`aiWorkflowRuns`) + cascade delete.
   - **Full Regression Verified:** `build:shared`, `typecheck`, `build:api`, `build:web` (PWA `14 entries`), **17/17 API Jest suites (50/50 tests)** passing with zero regressions.

---

## 4. Security, Privacy & External Dependencies
- **Zero duplicate AI clients:** Every specialist agent and tool routes through `AI_PROVIDER` (`GeminiAiProvider`) with backend-only keys and strict `aiProcessing` consent enforcement.
- **Data minimization:** Context builders send only the minimum domain slice required for each task — never dump the entire user DB to the LLM.
- **Sensitive domains:** Reproductive health, medical history, medications, and lab records require explicit separate consent (`sensitiveHealthFields` / `healthDocs`).
- **Pending external credentials (unchanged, honest status):** MongoDB Atlas prod URI, Resend, Google OAuth, Google Calendar OAuth, S3/R2 private object storage, Firebase FCM, pose-estimation CV worker, and paid Render Cron Jobs.
