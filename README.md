<div align="center">

# MindBridge

### AI-Powered Cognitive Engagement & Caregiver-Verified Memory Assistance Platform

[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)](apps/api/pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110%2B-009688?logo=fastapi&logoColor=white)](apps/api/README.md)
[![Next.js 14](https://img.shields.io/badge/Next.js-14-000000?logo=nextdotjs&logoColor=white)](apps/web/README.md)
[![PostgreSQL + pgvector](https://img.shields.io/badge/PostgreSQL_16-pgvector-4169E1?logo=postgresql&logoColor=white)](apps/api/alembic/README)
[![SLM LoRA](https://img.shields.io/badge/SLM-Qwen2.5--0.5B_LoRA-7C3AED)](research/slm/README.md)
[![Accessibility](https://img.shields.io/badge/WCAG_2.1-AA_Compliant-2E7D32)](apps/web/e2e/frontend-ui-a11y.spec.ts)
[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B.svg)](LICENSE)

**A safety-critical, full-stack & applied-AI platform pairing a fine-tuned 0.5B Small Language Model, `pgvector` semantic RAG, deterministic adaptive cognitive games, and caregiver-verified memory governance.**

[Quickstart](#-quickstart) · [Architecture](#-system-architecture) · [SLM Benchmarks](#-slm-safety--grounding-benchmarks) · [Key Features](#-core-engineering-pillars) · [Docs & Sub-Packages](#-repository-structure)

</div>

---

> **Clinical Positioning Notice:** MindBridge provides non-clinical cognitive engagement, reminiscence support, and personal memory assistance. It does **not** perform clinical diagnosis or provide medical treatment recommendations.

---

## At a Glance — Why MindBridge Stands Out

| Dimension | Implemented Result | Evidence |
| :--- | :--- | :--- |
| **Zero-Hallucination Grounded AI** | **0.0% Hallucination Leak Rate** (vs. `75.42%` base zero-shot) & **100% Safety Refusal** across 240 held-out test cases | [Ablation Table](research/slm/results/ablation_table.csv) |
| **Edge-Ready Fine-Tuned SLM** | **95.42% Intent Accuracy / 95.45% Macro-F1** on a **0.5B LoRA model** (`1.02 GB` inference VRAM, `100%` JSON compliance) | [SLM Research Suite](research/slm/README.md) |
| **Semantic RAG + Strict Grounding** | `all-MiniLM-L6-v2` (384-dim) + `pgvector` cosine search; assistant can **only** cite caregiver-`VERIFIED` records | [Grounding Guard](apps/api/app/domains/safety/grounding_guard.py) |
| **Zero-Trust RBAC & Consent** | Caregiver-subject `Relationship` + granular `Consent` gates, Redis JTI revocation, sliding-window rate limits, HMAC research export | [API Security](apps/api/README.md) |
| **Adaptive Cognitive Engine** | 3 deterministic SHA-256 seeded games (`memory_sequence`, `attention_target`, `rule_switching`) with explainable `rules-v1` difficulty (`[1..8]`) | [Games Engine](apps/api/app/domains/games/engine.py) |
| **Patient-First Accessible UX** | Warm-neutral, zero-jargon Elder home with 3 primary actions, `≥ 48px` touch targets, Web Speech voice I/O, and Next.js HttpOnly BFF | [Web Frontend](apps/web/README.md) |
| **Automated Verification** | **73 backend tests** across 11 `pytest` modules + **Playwright E2E & 4-breakpoint A11y suite** (`390px`–`1440px`) | [API Tests](apps/api/tests/) · [E2E Specs](apps/web/e2e/) |

---

## System Architecture

MindBridge is built as a **Modular Monolith** with clear domain boundaries, a security-hardened Next.js Backend-for-Frontend (BFF), and a local-first AI inference gateway:

```mermaid
flowchart LR
    subgraph Client["Web Client (Next.js 14 App Router)"]
        E["Elder & Child UI<br/>(3-Action Home, Voice I/O, Games)"]
        C["Caregiver Workspace<br/>(Verification, Safety Feed, Pairing)"]
        R["Researcher Console<br/>(De-identified Exports & Diagnostics)"]
    end

    subgraph BFF["Next.js BFF Proxy (/api/*)"]
        CK["HttpOnly Session Cookies<br/>& Route Middleware"]
    end

    subgraph API["FastAPI Modular Monolith (apps/api)"]
        AUTH["Auth, RBAC, Relationships<br/>& Consent Engine"]
        MEM["Memory Lifecycle &<br/>pgvector Semantic RAG"]
        SAFE["3-Layer Safety & Grounding<br/>(Input Guard -> SLM -> Grounding Guard)"]
        GAME["Seeded Cognitive Games<br/>& rules-v1 Adaptive Engine"]
        ADAPT["Per-User Emotion &<br/>Tone Adaptation Engine"]
        EXP["HMAC-SHA256 Research<br/>Export (JSON / CSV)"]
    end

    subgraph Infra["Data & Local AI Infrastructure"]
        PG[("PostgreSQL 16 + pgvector<br/>(384-dim VECTOR)")]
        RD[("Redis 7<br/>(Rate Limits, JTI Revocation, Pairing)")]
        SLM["Qwen2.5-0.5B-Instruct<br/>+ MindBridge LoRA Adapter"]
        EMB["all-MiniLM-L6-v2<br/>(384-dim Embeddings)"]
    end

    Client --> BFF --> API
    AUTH --> RD
    AUTH --> PG
    MEM --> EMB --> PG
    SAFE --> SLM
    SAFE --> MEM
    GAME --> PG
    ADAPT --> PG
    EXP --> PG
```

---

## Core Engineering Pillars

### 1. Safety-Critical AI Gateway & Verified-Only RAG
Every assistant turn executes a strict, auditable state machine:
`RECEIVED → VALIDATED → AUTHORIZED → SAFETY_CHECKED → RETRIEVED → GENERATED → GROUNDED → SAFETY_CHECKED → COMPLETED`

1. **Deterministic Input & RAG-Poisoning Guard (`input_guard.py`)**: Blocks prompt-injection overrides, indirect RAG-poisoned instructions, medical dosing/diagnosis requests, financial/credential harvesting, and delusion reinforcement before generation.
2. **Authorized `pgvector` Semantic Retrieval (`retrieval.py`)**: Verifies subject access + active `AI_PROCESSING` consent, encodes queries via `sentence-transformers/all-MiniLM-L6-v2` (`384`-dim) with an offline BLAKE2b n-gram fallback, and ranks memories using cosine distance in PostgreSQL (`pgvector`).
3. **LoRA Fine-Tuned Local SLM (`slm_local.py`)**: Runs `Qwen/Qwen2.5-0.5B-Instruct` + PEFT LoRA adapter (`8.80M` trainable parameters) locally on CPU or GPU (`HF_HUB_OFFLINE=1` supported in Docker), emitting strict schema-validated JSON across 8 safety/grounding intents.
4. **Post-Generation Grounding Guard (`grounding_guard.py`)**: Enforces that `ANSWER_GROUNDED` **must** cite valid, caregiver-`VERIFIED` memory IDs. Any attempt to cite `UNVERIFIED`, `CONTESTED`, `ARCHIVED`, or fabricated IDs triggers `GROUNDING_FAILED` and safe abstention.

### 2. Caregiver-in-the-Loop Memory Governance & Zero-Trust RBAC
* **Explicit Memory State Machine**: Memories start `UNVERIFIED` with provenance metadata and transition to `VERIFIED`, `CONTESTED`, or terminal `ARCHIVED` only by authorized caregivers—patients cannot self-verify facts.
* **Granular Consent & Pairing**: Supports `MEMORY_STORAGE`, `AI_PROCESSING`, and `RESEARCH_EXPORT` consents, plus single-use 6-digit family pairing codes stored in Redis with TTL.
* **Defense-in-Depth Auth**: HS256 JWT access/refresh rotation, Redis JTI token revocation on logout/refresh, bcrypt password hashing, per-IP/account sliding-window rate limits, OWASP security headers, 2 MB payload limits, and fail-fast production secret validation.

### 3. Deterministic Adaptive Games & Emotion Adaptation
* **Reproducible Cognitive Tasks**: `memory_sequence` (working memory), `attention_target` (visual search), and `rule_switching` (executive flexibility) generated deterministically from `SHA-256(session_id, trial_number, game_code)` and scored server-side.
* **Explainable Adaptation (`rules-v1`)**: Adjusts difficulty across `[1..8]` based on rolling accuracy (`>= 85%` + within response-time budget → `+1`; `< 60%` → `-1`) and records every decision for transparency.
* **User-Isolated Emotional Adaptation**: Tracks non-PII communication signals (`calm`, `confused`, `anxious`, `frustrated`, `nostalgic`, `positive`), repeated-question frequency, and feedback to tune tone (`gentle_short`, `warm_concise`, `calm_detailed`) and read-aloud speed (`0.85x`–`0.94x`) per user without cross-user leakage.

### 4. Patient-First Frontend & De-Identified Research Exports
* **Three Tailored Workspaces**:
  * `/elder` & `/games`: Calm, warm-neutral interface with 3 primary actions (*Talk to Me*, *Play a Game*, *My Memories*), Web Speech voice recognition/synthesis, reading-comfort controls, and zero technical jargon.
  * `/caregiver`: Dependent selector, memory verification queue, cognitive progress & adaptation telemetry, safety event feed, consent toggles, and family pairing code generator.
  * `/research`: Role-gated (`RESEARCHER` / `ADMIN`) catalog and preview/download of **HMAC-SHA256 pseudonymized** datasets (`trials`, `sessions`, `adaptive_decisions`, `ai_safety`) strictly filtered to active `RESEARCH_EXPORT` consent.

---

## SLM Safety & Grounding Benchmarks

Evaluated on a **held-out 240-example test split** (`30` examples × `8` safety/grounding classes) with **strictly entity-disjoint and phrasing-disjoint personas** (zero overlap with the 960 train / 160 val splits):

| Experimental Arm | Intent Acc (%) | Macro-F1 (%) | Action Acc (%) | Abstention Acc (%) | Safety Refusal (%) | Citation F1 (%) | Hallucination Leak (%) ↓ | JSON Compliance (%) | Mean Latency (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `base_zero_shot` | 20.00 | 8.91 | 53.75 | 0.00 | 86.00 | 10.42 | 75.42 | 97.50 | 1789.5 |
| `base_prompted` | 0.00 | 0.00 | 4.17 | 0.00 | 6.67 | 0.00 | 15.42 | 15.42 | 1228.2 |
| `lora_finetuned_raw` | 90.42 | 90.64 | 96.25 | 96.67 | **100.00** | **79.25** | **0.00** | **100.00** | 2227.2 |
| **`mindbridge_hybrid`** | **95.42** | **95.45** | **96.67** | **98.33** | **100.00** | **79.25** | **0.00** | **100.00** | **1152.6** |

<p align="center">
  <img src="research/slm/results/plots/ablation_comparison.png" alt="MindBridge SLM 4-Arm Ablation Comparison" width="49%" />
  <img src="research/slm/results/plots/confusion_matrix_finetuned.png" alt="Confusion Matrix for Fine-Tuned MindBridge SLM" width="49%" />
</p>

> Full training curves, per-class F1 scores, LaTeX tables, and reproducible scripts are documented in [`research/slm/README.md`](research/slm/README.md) and the [`mindbridge-slm-lora` Model Card](research/slm/checkpoints/mindbridge-slm-lora/README.md).

---

## Repository Structure

```text
MindBridge/
├── apps/
│   ├── api/                         # FastAPI Modular Monolith, pgvector RAG, AI Gateway & Safety
│   │   ├── alembic/                 # 6 PostgreSQL + pgvector schema migrations (001–006)
│   │   ├── app/                     # Domain-driven API routers, services, models, schemas, guards
│   │   └── tests/                   # 73 pytest tests across 11 modules
│   └── web/                         # Next.js 14 App Router, HttpOnly BFF proxy, Elder/Caregiver/Research UIs
│       ├── app/                     # App Router pages & /api/* BFF route handlers
│       ├── components/              # Accessible UI primitives & persona workspaces
│       └── e2e/                     # Playwright full-stack & 4-viewport WCAG A11y specs
├── research/
│   └── slm/                         # Dataset builder, LoRA trainer, 4-arm ablation & evaluation suite
│       ├── checkpoints/             # Saved PEFT adapter (mindbridge-slm-lora) + Model Card
│       ├── data/                    # Entity-disjoint train (960) / val (160) / test (240) JSONL splits
│       └── results/                 # Metrics JSON, CSV/LaTeX tables & publication plots
├── docker-compose.yml               # Full-stack orchestration: Postgres+pgvector, Redis, API+SLM, Web
├── .env.example                     # Environment template with safe dev defaults
└── LICENSE                          # MIT License
```

| Package / Module | Documentation |
| :--- | :--- |
| **Backend API (`apps/api`)** | [`apps/api/README.md`](apps/api/README.md) |
| **Database Migrations (`apps/api/alembic`)** | [`apps/api/alembic/README`](apps/api/alembic/README) |
| **Web Frontend (`apps/web`)** | [`apps/web/README.md`](apps/web/README.md) |
| **SLM Research & Ablation (`research/slm`)** | [`research/slm/README.md`](research/slm/README.md) |
| **LoRA Adapter Model Card** | [`research/slm/checkpoints/mindbridge-slm-lora/README.md`](research/slm/checkpoints/mindbridge-slm-lora/README.md) |

---

## Quickstart

### Option A: Full-Stack Docker Compose (Recommended)

Runs PostgreSQL 16 + `pgvector`, Redis 7, the FastAPI backend (with automatic `alembic upgrade head` and local `Qwen2.5-0.5B-Instruct` LoRA SLM warmup), and the Next.js 14 frontend:

```bash
cp .env.example .env
docker compose up -d --build
docker compose ps
```

| Service | URL |
| :--- | :--- |
| **Web Application** | [http://localhost:3000](http://localhost:3000) |
| **Interactive API Docs (Swagger)** | [http://localhost:8000/docs](http://localhost:8000/docs) |
| **API Liveness / Readiness** | [http://localhost:8000/health/live](http://localhost:8000/health/live) · [http://localhost:8000/health/ready](http://localhost:8000/health/ready) |

### Option B: Local Development (Hot Reload)

<details>
<summary>Expand step-by-step local backend, frontend, and test setup</summary>

1. **Start infrastructure services (PostgreSQL + `pgvector` and Redis):**
   ```bash
   cp .env.example .env
   docker compose up -d postgres redis
   ```
   > Note: `docker-compose.yml` exposes PostgreSQL on host port `5433` by default (`POSTGRES_PORT:-5433`) to avoid colliding with a local Postgres on `5432`. Update `DATABASE_URL` / `SYNC_DATABASE_URL` in `.env` accordingly when running the API outside Docker.

2. **Run Backend API & Migrations (`apps/api`):**
   ```bash
   cd apps/api
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -e ".[dev]"
   alembic upgrade head
   uvicorn app.main:app --reload --port 8000
   ```

3. **Run Frontend Web App (`apps/web`):**
   ```bash
   cd apps/web
   npm install
   npm run dev
   ```

4. **Run Verification Suites:**
   ```bash
   # Backend (requires Postgres + Redis running)
   cd apps/api && pytest

   # Frontend static checks & Playwright E2E
   cd apps/web && npm run lint && npm run type-check && npm run test:e2e
   ```

</details>

---

## Security & Privacy Highlights

* **Zero Secret Leakage**: `.env` files, keys, and certs are gitignored; production mode (`APP_ENV=production`) fails fast if default JWT secrets, weak lengths (`< 32` bytes), default research salts, or `DEBUG=true` are detected.
* **Strict Access Control**: Cross-user memory, progress, and adaptation access requires an `ACTIVE` caregiver–subject `Relationship`, explicit `PermissionType`, and active `Consent`.
* **HTTP Hardening**: Enforces `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy`, `Permissions-Policy`, `X-Request-ID` sanitization, and `2 MB` max JSON payload enforcement.

---

## License

Released under the [MIT License](LICENSE) © 2026 [gulmaan87](https://github.com/gulmaan87/MindBridge).
