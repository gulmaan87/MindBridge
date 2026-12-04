# MindBridge Web Frontend (`apps/web`)

[![Next.js 14](https://img.shields.io/badge/Next.js-14.2-000000?logo=nextdotjs&logoColor=white)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.4-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?logo=tailwindcss&logoColor=white)](tailwind.config.ts)
[![Playwright E2E](https://img.shields.io/badge/Playwright-E2E_%2B_A11y-2EAD33)](e2e/)

**Patient-first, WCAG 2.1 AA accessible web application** built with Next.js 14 App Router, TypeScript, Tailwind CSS, and an **HttpOnly-cookie Backend-for-Frontend (BFF) proxy** that keeps JWT credentials out of browser JavaScript.

---

## Persona Workspaces

| Route | Audience | Core Experience |
| :--- | :--- | :--- |
| `/` | Public | Warm-neutral landing page, verification walkthrough, and role-aware workspace routing |
| `/elder` | Elder & Child | **3-Action Patient Home** (*Talk to Me*, *Play a Game*, *My Memories*) + *I need help*, Web Speech voice I/O, read-aloud, and reading comfort controls (`?view=talk`, `memories`, `help`, `settings`) |
| `/games` | Elder, Child, Caregiver | Calm interactive UI for `memory_sequence`, `attention_target`, and `rule_switching` with server-authoritative scoring |
| `/caregiver` | Caregiver | Dependent switcher, memory verification queue (`VERIFY` / `CONTEST` / `ARCHIVE`), progress & emotional adaptation insights, safety event feed, consent controls, and 6-digit family pairing |
| `/pair` | Patient / Device | Passwordless 6-digit family pairing code sign-in |
| `/research` | Researcher / Admin | De-identified dataset catalog, preview, CSV export, AI evaluation summary, and live system diagnostics |

---

## Architecture & Security Highlights

* **Zero-Token-Exposure BFF (`app/api/*`)**: All client mutations and reads pass through Next.js Route Handlers that read/write `mb_access_token` and `mb_refresh_token` as `HttpOnly` cookies.
* **Silent Refresh Middleware (`middleware.ts`)**: Proactively rotates expiring access tokens (`<= 120s` remaining) transparently before Server Component rendering.
* **Patient-First Cognitive Ergonomics**:
  * Dedicated patient header hides technical metadata (emails, latent metrics, research links) to minimize cognitive load.
  * `min-h-touch-elder` (`>= 48px`) tap targets, high-contrast warm-neutral palette (`earth`, `sand`, `terracotta`, `olive`, `beige`), and skip-to-content keyboard landmarking.

---

## Running Locally

### Prerequisites
* Node.js `20+` (`npm 10+`)
* Running MindBridge API on `http://localhost:8000` (configured via `API_INTERNAL_URL` / `NEXT_PUBLIC_API_URL`)

### Commands
```bash
cd apps/web
npm install

# Start development server (http://localhost:3000)
npm run dev

# Production build & server
npm run build
npm run start
```

---

## Verification & Accessibility Testing

| Check | Command | Coverage |
| :--- | :--- | :--- |
| **ESLint** | `npm run lint` | Next.js & accessibility lint rules |
| **TypeScript** | `npm run type-check` | Strict `tsc --noEmit` verification |
| **Playwright E2E + A11y** | `npm run test:e2e` | [`frontend-ui-a11y.spec.ts`](e2e/frontend-ui-a11y.spec.ts) (4 viewports: `390px`, `768px`, `1024px`, `1440px`, skip-links, zero console errors) & [`fullstack-flows.spec.ts`](e2e/fullstack-flows.spec.ts) (end-to-end caregiver + elder RBAC flows) |
