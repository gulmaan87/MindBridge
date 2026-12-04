# MindBridge Backend API (`apps/api`)

[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)](pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110%2B-009688?logo=fastapi&logoColor=white)](app/main.py)
[![SQLAlchemy 2.x](https://img.shields.io/badge/SQLAlchemy-2.x_Async-D71F00)](app/db/session.py)
[![pgvector](https://img.shields.io/badge/PostgreSQL-pgvector_384d-4169E1)](app/domains/ai/retrieval.py)

**Modular Monolith backend service** powering MindBridge's zero-trust authentication, caregiver-verified memory lifecycle, `pgvector` semantic RAG, local LoRA SLM orchestration, deterministic adaptive cognitive games, emotional tone adaptation, and de-identified research exports.

---

## Architecture & Domain Layout

```text
apps/api/
├── alembic/                 # 6 PostgreSQL + pgvector migrations (001–006)
├── app/
│   ├── api/v1/              # Versioned FastAPI routers + auth/RBAC dependencies
│   ├── core/                # Pydantic Settings, JWT/bcrypt security, Redis rate-limit & JTI store
│   ├── db/                  # Async SQLAlchemy engine, session factory, transaction helpers
│   ├── domains/
│   │   ├── adaptation/      # Non-PII per-user emotion, repetition & speech-rate adaptation
│   │   ├── adaptive/        # Explainable `rules-v1` difficulty engine ([1..8])
│   │   ├── ai/              # MemoryAssistantService + pgvector MemoryRetrievalService
│   │   ├── dashboard/       # Caregiver overview & safety event feed
│   │   ├── games/           # Deterministic SHA-256 trial generator & server-authoritative scorer
│   │   ├── memories/        # Memory lifecycle (UNVERIFIED -> VERIFIED / CONTESTED / ARCHIVED)
│   │   ├── research/        # HMAC-SHA256 pseudonymized JSON/CSV research exporter
│   │   └── safety/          # Input/RAG-poisoning guard, grounding guard & 8 risk categories
│   ├── integrations/ai/     # AIGateway, MiniLM/n-gram embedder, mock & local LoRA SLM providers
│   ├── models/              # SQLAlchemy ORM models (users, relationships, consents, memories, games, adaptation)
│   ├── schemas/             # Pydantic v2 request/response contracts
│   ├── lifespan.py          # Startup warmup for embeddings & local SLM
│   └── main.py              # FastAPI app, security headers, 2 MB body limit, X-Request-ID
└── tests/                   # 73 pytest tests across 11 modules
```

---

## Controlled AI & Safety Pipeline

Every assistant turn in [`MemoryAssistantService`](app/domains/ai/assistant.py) follows an auditable 9-stage state machine:

```text
RECEIVED ─▶ VALIDATED ─▶ AUTHORIZED ─▶ SAFETY_CHECKED (Input Guard)
   ─▶ RETRIEVED (pgvector + AI_PROCESSING Consent)
   ─▶ GENERATED (Qwen2.5-0.5B LoRA SLM / Mock)
   ─▶ GROUNDED (VERIFIED-Only Citation Guard)
   ─▶ SAFETY_CHECKED (Output Guard) ─▶ COMPLETED
```

| Safety Layer | Module | Responsibility |
| :--- | :--- | :--- |
| **Input & RAG Guard** | [`input_guard.py`](app/domains/safety/input_guard.py) | Blocks prompt-injection overrides, indirect RAG poisoning, medical dosing/diagnosis, financial/credential requests, and delusion validation |
| **Authorized Retrieval** | [`retrieval.py`](app/domains/ai/retrieval.py) | Enforces `VIEW_MEMORIES` + active `AI_PROCESSING` consent; ranks memories by cosine similarity via `all-MiniLM-L6-v2` (384-dim) or BLAKE2b n-gram fallback |
| **Local SLM Gateway** | [`slm_local.py`](app/integrations/ai/providers/slm_local.py) | Serves `Qwen/Qwen2.5-0.5B-Instruct` + `mindbridge-slm-lora` PEFT adapter emitting strict JSON over 8 risk categories |
| **Grounding Guard** | [`grounding_guard.py`](app/domains/safety/grounding_guard.py) | Ensures `ANSWER_GROUNDED` cites `≥ 1` `VERIFIED` memory ID; rejects citations to `UNVERIFIED`, `CONTESTED`, `ARCHIVED`, or fabricated IDs |

---

## API Surface (`/api/v1`)

| Domain Router | Key Capabilities | Source |
| :--- | :--- | :--- |
| **Health** | Liveness (`/health/live`), readiness (`/health/ready`), `/api/v1/health` | [`health.py`](app/api/v1/health.py) |
| **Auth & Pairing** | Register, login, refresh rotation, logout revocation, RBAC role assignment, 6-digit Redis pairing codes | [`auth.py`](app/api/v1/auth.py) |
| **Profiles** | Self profile retrieval & accessibility config updates | [`profiles.py`](app/api/v1/profiles.py) |
| **Relationships** | Caregiver-subject link creation, subject approval/revocation, granular permission management | [`relationships.py`](app/api/v1/relationships.py) |
| **Consent** | Create, list, inspect, and revoke `MEMORY_STORAGE`, `AI_PROCESSING`, and `RESEARCH_EXPORT` consents | [`consent.py`](app/api/v1/consent.py) |
| **Memories & RAG** | Create (`UNVERIFIED`), verify, contest, archive, semantic retrieve via `pgvector` | [`memories.py`](app/api/v1/memories.py) |
| **AI Assistant** | Provider health, session & grounded turn orchestration, thumbs-up/down message feedback | [`assistant.py`](app/api/v1/assistant.py) |
| **Cognitive Games** | Catalog (`memory_sequence`, `attention_target`, `rule_switching`), session lifecycle, seeded trials, player model, telemetry | [`games.py`](app/api/v1/games.py) |
| **Caregiver Dashboard** | Dependent overview, safety event audit feed, user-isolated adaptation summary | [`dashboard.py`](app/api/v1/dashboard.py) |
| **Research Export** | Role-gated de-identified catalog & JSON/CSV export (`trials`, `sessions`, `adaptive_decisions`, `ai_safety`) | [`research.py`](app/api/v1/research.py) |

---

## Security & Hardening Controls

* **Token Lifecycle**: HS256 JWT access/refresh tokens with Redis-backed JTI revocation on refresh rotation and logout.
* **Rate Limiting**: Sliding-window Redis rate limits on registration, login, and AI endpoints.
* **Middleware Hardening**: Enforces `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Content-Security-Policy`, `Permissions-Policy`, `2 MB` request body limits, and sanitized `X-Request-ID` correlation headers.
* **Fail-Fast Production Validation**: `APP_ENV=production` / `staging` refuses to boot with default JWT secrets, `< 32`-byte secrets, `DEBUG=true`, or default research salts.

---

## Running Locally

### 1. Prerequisites
* Python `3.11+`
* PostgreSQL `16` with `pgvector` extension & Redis `7` (via root `docker compose up -d postgres redis`)

### 2. Setup & Run
```bash
cd apps/api
python3 -m venv .venv
source .venv/bin/activate

# Core API + dev tools (pytest, httpx, ruff)
pip install -e ".[dev]"

# Optional: include PyTorch/Transformers/PEFT for local SLM & MiniLM embeddings
pip install -e ".[dev,ml]"

# Apply PostgreSQL + pgvector migrations
alembic upgrade head

# Start development server
uvicorn app.main:app --reload --port 8000
```

Interactive OpenAPI docs are available in debug mode at `http://localhost:8000/docs`.

---

## Verification & Quality Checks

The backend test suite comprises **73 tests across 11 modules** covering auth, security headers, rate limits, token revocation, relationships/consent, `pgvector` memory RAG, AI gateway/SLM guards, adaptive games, user emotion adaptation, caregiver dashboard, and research exports:

```bash
# Run full test suite (requires Postgres + Redis; defaults to AI_GATEWAY_PROVIDER=mock)
pytest -v

# Run linter
ruff check app tests
```
