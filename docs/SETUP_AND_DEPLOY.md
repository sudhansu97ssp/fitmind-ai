# FitMind AI — Setup, Security, Operations & Render Deployment Guide

## 1. Local Setup

Requirements: **Node.js >= 22**, **npm >= 10**.

```bash
npm install --legacy-peer-deps
cp .env.example apps/api/.env
# Add your GEMINI_API_KEY and MONGODB_URI to apps/api/.env

# Start API (auto-uses ephemeral MongoDB if MONGODB_URI is empty/placeholder)
npm run start:dev:mem -w @fitmind/api

# Start Web (separate terminal)
npm run dev:web
```

- Frontend: `http://localhost:5173`
- API: `http://localhost:4000` (Readiness: `/api/ready`, Swagger: `/api/docs`)

---

## 2. Environment Variables

See `.env.example` for the complete list:

| Variable | Required In Prod | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB Atlas replica set connection string |
| `JWT_ACCESS_SECRET` | Yes | >= 32-byte random hex secret for 15m JWTs |
| `COOKIE_SECRET` | Yes | >= 32-byte random hex secret for cookies |
| `FRONTEND_URL` / `CORS_ORIGINS` | Yes | Allowed web origins |
| `COOKIE_SECURE` / `COOKIE_SAME_SITE` | Yes | `true` / `lax` (use custom sibling subdomains `app.*` + `api.*`) |
| `GEMINI_API_KEY` | For AI features | Backend-only Google Gemini key (**never expose in frontend**) |
| `GEMINI_MODEL_FAST/PRO/VISION` | No | Default: `gemini-3.5-flash-lite` |
| `RESEND_API_KEY` / `EMAIL_FROM` | For live email | Email verification & password reset |
| `GOOGLE_CLIENT_ID/SECRET/CALLBACK_URL` | Optional | Google OAuth 2.0 |
| `FIREBASE_PROJECT_ID/CLIENT_EMAIL/PRIVATE_KEY` | Optional | FCM Web Push |
| `S3_*` or `CLOUDINARY_*` | Optional | Private progress photos & medical PDFs |
| `INITIAL_ADMIN_EMAIL` | Optional | Promotes matching newly registered email to `admin` |

---

## 3. External Services Setup

1. **MongoDB Atlas:** Create an M0+ replica set cluster, add a least-privilege DB user, allowlist Render outbound IPs, enable continuous/daily backups, copy the `mongodb+srv://...` URI into `MONGODB_URI`.
2. **Google Gemini API:** Create a key in Google AI Studio. Note: rotate any key previously shared in chat before deploying to production. Use `gemini-3.5-flash-lite` (verified live).
3. **Firebase Cloud Messaging (M6):** Create a Firebase project, generate a service account JSON, and configure Web Push VAPID key. Until configured, `POST /api/v1/notifications/test` returns an honest `503 FCM_NOT_CONFIGURED`.
4. **Private Object Storage:** Use Cloudflare R2 or AWS S3 with private buckets and short-lived presigned URLs for progress photos and medical PDFs. Never persist user files on the Render local filesystem.
5. **Resend (Email):** Verify your sender domain and set `EMAIL_PROVIDER=resend` + `RESEND_API_KEY`.

---

## 4. Render Deployment Blueprint (`render.yaml`)

Connect `https://github.com/sudhansu97ssp/fitmind-ai` in Render → **New → Blueprint**:

- **`fitmind-api`** (Web Service): `buildCommand: npm ci && npm run build:shared && npm run build:api`, `startCommand: node apps/api/dist/main.js`, `healthCheckPath: /api/ready`, binds `0.0.0.0:$PORT`.
- **`fitmind-web`** (Static Site): `staticPublishPath: apps/web/dist`, SPA rewrite `/* -> /index.html`, security headers.
- **`fitmind-cron-outbox`** (`*/5 * * * *`): `node apps/api/dist/jobs/run.js outbox-dispatch`.
- **`fitmind-cron-notifications`** (`*/5 * * * *`): `node apps/api/dist/jobs/run.js notifications-dispatch`.

No Nginx, no Redis/BullMQ, and no self-hosted MongoDB required for MVP.

---

## 5. Testing Commands

```bash
npm run build:shared
npm run typecheck
npm run build:api
npm run build:web
npm run test:api   # 9 Jest suites (auth, isolation, math, weight, food, water, diet, coach, orchestrator, voice, photo, timeline, notifications, M7, reports, admin)
npm run test:web   # Jest + React Testing Library
```

---

## 6. Security, Backup & Recovery Checklist

- Rotate `GEMINI_API_KEY`, `JWT_ACCESS_SECRET`, and `COOKIE_SECRET` before going live.
- Disable Swagger (`SWAGGER_ENABLED=false`) in strict production environments (already set in `render.yaml`).
- Enable MongoDB Atlas automated snapshots & test point-in-time restore quarterly.
- Never trust `userId` from frontend requests — all APIs derive identity strictly from JWT.
- Keep `autoIndex: false` in production and manage indexes explicitly during deployments.
- Verify HTTPS + custom sibling domains (`app.<domain>` + `api.<domain>`) so `HttpOnly; Secure; SameSite=Lax` refresh cookies work across Safari/Firefox/Chrome.
