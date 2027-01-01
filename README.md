# FitMind AI

> **Status:** Master Specification Received — Architecture reconciled in [ARCHITECTURE_PLAN.md](./ARCHITECTURE_PLAN.md). Awaiting final architecture approval before starting Milestone 1.

FitMind AI is an intelligent personal health, nutrition, and weight management platform built as a multi-user, personal-use-first, SaaS-ready full-stack web application (PWA).

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite, Material UI, React Router, Zustand, TanStack Query, React Hook Form, Zod, Axios, Recharts, Day.js, PWA
- **Backend:** Node.js, NestJS, TypeScript, REST (`/api/v1`), MongoDB Atlas, Mongoose, JWT + Refresh Token Rotation, Swagger/OpenAPI, Helmet, Rate Limiting
- **AI:** Google Gemini API (backend-only, structured JSON, prompt versioning, token/cost tracking, output validation)
- **Infrastructure:** Render Static Site, Render Web Service, Render Cron Jobs, MongoDB Atlas, Private Object Storage / Cloudinary, Firebase Cloud Messaging, GitHub Actions
- **Testing:** Jest, React Testing Library, Playwright

## Key Documentation

- [ARCHITECTURE_PLAN.md](./ARCHITECTURE_PLAN.md) — System architecture, module dependency diagram, 29-collection MongoDB schema, 22-route API contract, MUI Emerald/Teal design system, security, Gemini architecture, Render blueprint, M1–M9 roadmap, and risks/conflicts.
- [PROJECT_STATUS.md](./PROJECT_STATUS.md) — Live implementation tracker (modules, APIs, collections, tests, external integrations, known issues, deployment status).

Features are never marked complete merely because their UI exists.
