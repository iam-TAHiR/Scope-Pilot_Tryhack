# ScopePilot

**Scope, price, and protect client projects before you commit.**

ScopePilot is an AI-assisted project feasibility, pricing, and scope-governance web application built for freelancers, independent developers, and small software teams. It transforms raw, ambiguous client messages into evidence-grounded requirements, computes deterministic effort/pricing/timeline estimates, lets developers simulate trade-offs before quoting, and guards locked project briefs against post-approval scope creep.

---

## Table of Contents

1. [Problem & Solution](#1-problem--solution)
2. [Live Application & Repository](#2-live-application--repository)
3. [Product Features (Eight-Step Workflow)](#3-product-features-eight-step-workflow)
4. [Three Major Round 3 Improvements](#4-the-three-major-round-3-improvements)
5. [Technical Architecture](#5-technical-architecture)
6. [Repository Structure](#6-repository-structure)
7. [Installation & Local Setup](#7-installation--local-setup)
8. [Database Setup & Migrations](#8-database-setup--migrations)
9. [Running the Application](#9-running-the-application)
10. [API Documentation](#10-api-documentation)
11. [Authentication & Security](#11-authentication--security)
12. [Testing & Verification](#12-testing--verification)
13. [Known Limitations](#13-known-limitations)
14. [Future Development Roadmap (Planned)](#14-future-development-roadmap-planned)
15. [Team & Contributions](#15-team--contributions)
16. [License & Acknowledgements](#16-license--acknowledgements)

---

## 1. Problem & Solution

Freelancers and small studios frequently lose margin or enter delivery disputes when accepting projects from unstructured client emails and chat threads. Common failure modes include:

- **Ambiguous client requests** ("modern website", "real-time tracking", "like the usual") assumed as settled scope.
- **Missing technical specifications** (payment gateway selection, user roles/permissions, hosting ownership, non-functional standards).
- **Underestimated development effort** caused by omitting integration glue, QA, deployment, documentation, and revision cycles.
- **Incorrect project pricing** when offered budgets do not cover realistic build hours.
- **Unrealistic delivery deadlines** caused by ignoring weekly capacity and review feedback loops.
- **Unexpected client scope changes** absorbed for free after kickoff due to missing baseline records.
- **Disputes caused by unclear agreements** without documented deliverables, exclusions, or acceptance criteria.

**The ScopePilot Product Journey:** ScopePilot guides a developer from raw client intake through an eight-step structured evaluation: extract quote-verified requirements, surface gaps and contradictions, collect client clarifications with preserved evidence history, compute explainable costs and working-day timelines, simulate trade-offs in real time, export and lock a versioned Project Brief, and evaluate any future client message against that locked baseline before approving changes.

---

## 2. Live Application & Repository

| Resource | Details |
|---|---|
| **Live Deployed Application** | `[DEPLOYED_APP_URL — placeholder: replace with your active Render service URL]` |
| **GitHub Repository** | [`https://github.com/iam-TAHiR/Scope-Pilot_Tryhack`](https://github.com/iam-TAHiR/Scope-Pilot_Tryhack) |
| **Render Blueprint** | [`render.yaml`](./render.yaml) (`scopepilot-api` single-origin web service serving both API and `frontend/`) |
| **Technology Stack** | Python 3.12+ / FastAPI, SQLAlchemy 2, Alembic, PostgreSQL (`psycopg3`) / SQLite, Groq OpenAI-compatible API (`openai/gpt-oss-120b` + `openai/gpt-oss-20b`), Vanilla JS, HTML, Tailwind CSS (CDN) |

### Demo Account Access (Judge Evaluation Sandbox)

When `ENABLE_DEMO_ACCOUNT=true` (enabled by default in [`.env.example`](./.env.example), [`render.yaml`](./render.yaml), and [`backend/app/config.py`](./backend/app/config.py)), reviewers can access ScopePilot immediately without registration:

- **1-Click Access:** Click **Judge Demo** in the top navigation bar or **1-Click Demo Login** in the workspace banner (calls `POST /api/auth/demo-session`).
- **Fixed Demo Credentials** (defined in [`backend/app/routers/auth.py`](./backend/app/routers/auth.py)):
  - **Email:** `demo@scopepilot.app`
  - **Password:** `ScopePilotDemo2026!`
- **Preloaded Workspace:** Signing into the demo account automatically seeds two realistic sample projects (*UrbanWeave E-Commerce Storefront* with a locked Baseline v1 ready for Scope Monitor testing, and *ZenPhysio Clinic Booking Portal* unlocked for editing) inside an isolated user account (`is_demo=True`), separate from registered private accounts.
- **Unauthenticated Sample Previews:** Visitors can also preview three read-only sample projects (`ecommerce`, `saas`, `healthy`) and test non-persistent simulations via the **Example** selector before signing in.

---

## 3. Product Features (Eight-Step Workflow)

All eight steps are currently implemented in [`frontend/index.html`](./frontend/index.html), [`frontend/js/state.js`](./frontend/js/state.js), [`frontend/js/render.js`](./frontend/js/render.js), and [`frontend/js/app.js`](./frontend/js/app.js) backed by the FastAPI API:

1. **Project Details**
   - Captures project name, client name, raw client brief text, offered budget, currency (`INR`, `USD`, `EUR`, `GBP`), target calendar deadline, experience tier (`junior`, `mid`, `senior`), and optional delivery settings (project category, daily working hours, custom hourly rate override, and revision round limit).
   - Validates fields client-side and server-side before saving or triggering analysis.

2. **Requirements**
   - Extracts structured requirements categorized as `functional`, `non_functional`, `feature`, `subfeature`, `deliverable`, `constraint`, `integration`, or `dependency`.
   - Displays exact supporting client quotations with source verification status (`✓ Exact Quote Verified`, `Needs direct quote`, or `Omitted from brief`), confidence percentage, evidence strength, dependencies, constraints, and expandable per-layer effort breakdowns (`frontend`, `backend`, `database`, `integration`, `testing`, `documentation`) plus change history.
   - Highlights detected contradictions and risk conflicts side-by-side (`Quote A` vs. `Quote B`).

3. **Review Gaps**
   - Summarizes `Confirmed`, `Unclear`, and `Missing` requirement counts.
   - Allows manual reclassification (cycling status), complexity adjustment (`low`, `medium`, `high`, `very_high`), build/setup hour tuning, deletion of irrelevant items, and adding missed requirements manually.

4. **Clarify**
   - Generates a prioritized list of clarification questions (`high`, `medium`, `low` impact) derived from unclear/missing requirements and detected contradictions, alongside a copy-ready client message template.
   - Records client replies, preserves the original source quotation untouched, appends a `clarification_answered` entry to requirement history, updates status/hours/confidence, and recalculates feasibility immediately.

5. **Budget & Timeline**
   - Displays suggested quotation range (`min`–`max`), minimum viable quotation, budget surplus/shortfall, realistic working days vs. calendar days vs. requested deadline, timeline feasibility verdict (`Realistic`, `Aggressive`, `Unrealistic`), and a Deal Readiness score (`0–100`).
   - Shows a Feature Effort & Cost Contribution table with cost-share percentages, deduplicated shared integration hours, Testing/QA (15%), deployment/handover, documentation, revision/contingency buffers, ambiguity multiplier, illustrative rate-tier toggles, custom hourly rate override, and plain-language explanations of every assumption.

6. **Simulator (Reality Simulator)**
   - Lets developers toggle deliverables on/off, adjust feature complexity, test adding hypothetical new features, and vary budget, deadline, available hours/day, experience tier, revision buffer, and contingency buffer.
   - Queries the same backend feasibility engine (`calculate_feasibility`) to show live Original Baseline vs. Simulated Scenario deltas and previews achievable scope/budget/timeline alternatives before saving changes to the project.

7. **Project Brief**
   - Compiles an editable project brief covering summary, confirmed v1 deliverables, unresolved items excluded until clarified, explicit exclusions/deferred items, constraints/dependencies, client and developer responsibilities, acceptance criteria, and revision limits.
   - Supports saving edits, exporting as Markdown (`.md`), copying formatted text, exporting JSON (`.json`), browser Print/PDF formatting, and locking an immutable approved baseline version (`ScopeBaseline`).

8. **Scope Monitor**
   - Guards locked baselines against scope creep. Developers paste a new client message and compare it against the latest locked baseline deliverables and exclusions.
   - Classifies the message as `Already Included`, `Clarification`, `Additional Scope`, or `Needs Review` with explanations, supporting evidence, uncertainty notes, additional hours/cost/day impact, revised project totals, copyable client replies, and revised scope proposals.
   - Enforces explicit human decision controls (`Accept & Update Brief`, `Request Clarification`, `Defer to Phase 2`, `Reject`); approving non-included additions creates new `[CR]` requirements and mints a new baseline version (`v1` -> `v2`).

*(No unimplemented features are mixed into the UI; future enhancements are tracked separately in [Section 14](#14-future-development-roadmap-planned).)*

---

## 4. The Three Major Round 3 Improvements

### Improvement 1: Evidence-Grounded Requirement Intelligence

Implemented in [`backend/app/services/llm_service.py`](./backend/app/services/llm_service.py) and [`backend/app/routers/projects.py`](./backend/app/routers/projects.py):

- **Strict Structured Schema:** LLM responses are validated through Pydantic v2 (`LLMExtractionPayload`, `LLMRequirementItem`, `LLMContradictionItem`).
- **Exact Quote Verification (`verify_quote_in_source`):** Every non-missing quotation is normalized for whitespace/casing and checked as a literal substring (or `...`-split segments) against the client's raw text.
- **Conservative Guardrail (`enforce_conservative_classification`):** ScopePilot refuses to mark unverified quotes or vague expressions (`"like the usual"`, `"etc"`, `"and more"`, etc.) as `confirmed`, downgrading them to `unclear` with reduced confidence and `evidence_strength`.
- **Contradiction & Dependency Checks (`detect_contradictions_and_gaps`):** Detects platform mismatches (web-only vs. mobile, iOS/Android vs. Android-only deliverables), unnamed payment providers, undefined real-time latency specs, admin dashboards lacking permission definitions, and wires cross-feature dependencies (e.g., admin/orders depending on Auth/Payment).
- **Evidence History Preservation:** Answering clarifications preserves the original quote verbatim in `quote` while recording both old and new status/hours and client evidence inside `history_json`.

**Why this matters:** Freelancers can verify *why* a requirement exists by reading the exact client quote rather than blindly trusting an AI summary.

### Improvement 2: Intelligent Market-Based Pricing and Timeline Engine

Implemented in [`backend/app/services/feasibility.py`](./backend/app/services/feasibility.py):

- **Deterministic Separation:** The LLM interprets natural-language scope; Python computes 100% of effort hours, shared-setup deductions, buffers, quotations, working-day schedules, and deal scores deterministically.
- **Feature-Level & Infrastructure Accounting:** Sums per-feature `base_hours` and `dep_buffer`, applies a shared infrastructure deduplication when 3+ active items carry setup buffers (`min(25% of integration sum, (active_count - 2) * 1.5h)`), and explicitly adds 15% Testing/QA, deployment/handover (`4h` or `6h`), documentation (`2h` or `4h`), configurable `revision_buffer_pct` (default `10%`), `contingency_buffer_pct` (default `0%`), tier `speed_factor`, category factor, and ambiguity multiplier (`+6%` per active unconfirmed requirement).
- **Working vs. Calendar Days:** Computes `dev_working_days = ceil(expected_hours / daily_hours)`, adds `1–4` QA/feedback working days, and converts to calendar days (`ceil(total_working_days * 7/5)`) before classifying timelines as `Realistic`, `Aggressive`, or `Unrealistic`.
- **Unified Engine Across Main View, Simulator & Scope Changes:** Both `POST /api/projects/{id}/simulate` and `POST /api/projects/{id}/scope-changes` call [`feasibility.py`](./backend/app/services/feasibility.py) directly so simulated and post-approval math never drift.

> **Benchmark Transparency Disclosure:** Built-in regional hourly rates (`INR`, `USD`, `EUR` via `0.92` USD illustrative FX, `GBP` via `0.79` USD illustrative FX) are **illustrative and configurable reference rates**, not a live scraped marketplace dataset. Users can override them anytime with a custom hourly rate.

### Improvement 3: Advanced Scope Change Impact Intelligence

Implemented across [`backend/app/models.py`](./backend/app/models.py), [`backend/app/services/llm_service.py`](./backend/app/services/llm_service.py), [`backend/app/services/feasibility.py`](./backend/app/services/feasibility.py), and [`backend/app/routers/projects.py`](./backend/app/routers/projects.py):

- **Immutable Versioned Baselines (`ScopeBaseline`):** Locking creates an immutable snapshot storing confirmed requirements, deliverables, exclusions, estimation assumptions, dependencies, acceptance criteria, revision limits, budget, working/calendar days, and min/expected/max hours and costs.
- **Semantic Comparison (`analyze_scope_change`):** Compares incoming client messages semantically against locked deliverables and exclusions, returning one of `Already Included`, `Clarification`, `Additional Scope`, or `Needs Review` alongside supporting evidence and uncertainty notes.
- **Deterministic Change Impact (`calculate_scope_change_impact`):** Calculates additional effort (including 15% QA, revision buffer, and tier `speed_factor`), added min/max cost, added working/calendar days, revised project totals, and formatted `REVISED SCOPE PROPOSAL` text.
- **Human-in-the-Loop Governance:** Baselines never change automatically. Only an explicit `approved` decision on non-included scope appends `[CR]` requirements and increments `ScopeBaseline.version` while preserving all earlier versions and decision timestamps.

---

## 5. Technical Architecture

- **Frontend (`frontend/`):** Vanilla HTML, CSS, Tailwind CSS CDN, and four modular browser scripts (`config.js`, `js/api.js`, `js/state.js`, `js/render.js`, `js/app.js`). Stores only the user's JWT session token in `localStorage`—no LLM credentials or secrets ever exist client-side.
- **Backend (`backend/`):** Python FastAPI service (`app/main.py`) with Pydantic v2 validation (`schemas.py`), SQLAlchemy 2 ORM (`models.py`), Alembic migrations (`alembic/`), custom PBKDF2-SHA256 password hashing and HMAC-SHA256 JWT tokens (`security.py`), and owner-scoped authorization (`get_owned_project`).
- **AI Integration (`backend/app/services/llm_service.py`):** Calls Groq's OpenAI-compatible endpoint (`https://api.groq.com/openai/v1/chat/completions`) via `httpx.AsyncClient` with `response_format: {"type": "json_object"}`. Uses `openai/gpt-oss-120b` as primary model and `openai/gpt-oss-20b` as automatic fallback on model unavailability/404, configurable via environment variables (`groq`, `openai`, `custom`, or `disabled`).
  - When `LLM_API_KEY` is **not configured**, extraction and scope comparison fall back transparently to a clearly labeled deterministic heuristic parser (`Heuristic Fallback (No Server LLM Key)`).
  - When `LLM_API_KEY` **is configured** and an API call fails (timeout, 429 rate limit, 401/403 key error, invalid JSON, or repeated 404), structured HTTP errors (`429`/`502`/`504`) are returned rather than fabricating AI success.
- **Database (`backend/app/database.py`):** PostgreSQL in production (`postgres://` and `postgresql://` normalized to `postgresql+psycopg://` with connection pooling) and SQLite for local development.
- **Deployment (`render.yaml` + `app/main.py`):** FastAPI mounts `frontend/` directly at `/` via `StaticFiles(..., html=True)`, serving the UI and `/api/*` + `/health` from the same Render origin. *(Note: [`DEPLOYMENT.md`](./DEPLOYMENT.md) documents an earlier Neon + Render + Netlify split setup, whereas the current repository deploys single-origin on Render via [`render.yaml`](./render.yaml) without a `netlify.toml`.)*

```mermaid
flowchart LR
    U["Freelancer / Judge (Browser)"] --> FE["Frontend UI (frontend/ HTML + Modular JS)"]
    FE -->|"REST JSON + Bearer JWT (/api/*, /health)"| API["FastAPI Backend (backend/app/main.py)"]

    subgraph BE["Backend Core Services"]
        direction TB
        AUTH["Auth & Ownership Isolation (security.py, routers/auth.py)"]
        AI["Requirement & Scope Intelligence (llm_service.py)"]
        FEAS["Deterministic Feasibility & Impact Engine (feasibility.py)"]
        GUARD["Baseline Versioning & Change Guardian (routers/projects.py)"]
    end

    API --> AUTH
    API --> AI
    API --> FEAS
    API --> GUARD

    AI -->|"Structured JSON (when LLM_API_KEY set)"| GROQ["Groq API (openai/gpt-oss-120b / 20b fallback)"]
    AI -->|"Heuristic Fallback (when key unset)"| FEAS
    AI -->|"Verified Quotes & Hours"| FEAS
    GUARD -->|"Computes Impact & Proposals"| FEAS
    API --> DB[("PostgreSQL (Prod) / SQLite (Local)")]
```

---

## 6. Repository Structure

```text
.
├── .env.example                                # Environment variable template (placeholders only)
├── .gitignore                                  # Excludes .env, .venv, *.db, cache files
├── DEPLOYMENT.md                               # Earlier Neon + Render + Netlify setup guide
├── README.md                                   # Project documentation
├── render.yaml                                 # Render Web Service config (single-origin backend + frontend)
├── backend/
│   ├── alembic.ini                             # Alembic configuration
│   ├── requirements.txt                        # Python dependencies
│   ├── alembic/
│   │   ├── env.py                              # Alembic migration runner reading app Settings
│   │   └── versions/
│   │       ├── 0001_initial_schema.py          # Initial users, projects, requirements, baselines, scope changes
│   │       └── 0002_round3_intelligence_and_impact.py  # Round 3 breakdown, contradictions, history & impact columns
│   ├── app/
│   │   ├── __init__.py
│   │   ├── config.py                           # Pydantic Settings + production readiness checks
│   │   ├── database.py                         # SQLAlchemy engine & SessionLocal
│   │   ├── main.py                             # FastAPI entrypoint, /health, error handlers, StaticFiles mount
│   │   ├── models.py                           # User, Project, Requirement, ScopeBaseline, ScopeChangeRecord
│   │   ├── schemas.py                          # Pydantic v2 request/response contracts
│   │   ├── security.py                         # PBKDF2 hashing, HS256 JWT, get_owned_project
│   │   ├── routers/
│   │   │   ├── auth.py                         # /api/auth/* (register, login, demo-session, me)
│   │   │   ├── projects.py                     # /api/projects/* (CRUD, analyze, clarify, sim, brief, lock, scope)
│   │   │   └── samples.py                      # /api/system/status, /api/benchmarks, /api/samples/*
│   │   └── services/
│   │       ├── feasibility.py                  # Deterministic pricing, timeline, simulator & scope impact math
│   │       ├── llm_service.py                  # Groq/OpenAI JSON extraction, quote guardrail & scope comparison
│   │       └── samples.py                      # 3 sample previews & isolated demo workspace seeding
│   └── tests/
│       └── test_scopepilot.py                  # Pytest integration, Round 3 workflow & Groq config tests
└── frontend/
    ├── config.js                               # Runtime API base URL resolver (same-origin in prod, :8000 if local split)
    ├── index.html                              # Responsive SPA shell, header, 8-step bar & modals
    ├── css/
    │   └── styles.css                          # Light SaaS design tokens, focus rings & print rules
    └── js/
        ├── api.js                              # Fetch client with JWT bearer injection & timeout handling
        ├── state.js                            # Client state, step metadata, benchmarks fallback & formatters
        ├── render.js                           # Rendering for overview banner, 8 steps, evidence & impact views
        └── app.js                              # Controllers, form validation, live simulation debounce & exports
```

---

## 7. Installation & Local Setup

### Prerequisites

- **Python:** 3.12+ (configured for `3.12.8` in [`render.yaml`](./render.yaml); verified locally with Python 3.13.17).
- **Git:** For cloning the repository.
- **PostgreSQL** *(optional locally)*: Local development defaults to SQLite; PostgreSQL (e.g., Supabase or Neon) is required when `APP_ENV=production`.
- **Node.js** *(optional)*: Only needed if running `node --check` syntax verification on frontend JavaScript files.

### 1. Clone the Repository

```bash
git clone https://github.com/iam-TAHiR/Scope-Pilot_Tryhack.git
cd Scope-Pilot_Tryhack
```

### 2. Create and Activate a Virtual Environment

**Windows (PowerShell):**
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

**Linux / macOS:**
```bash
python3 -m venv .venv
source .venv/bin/activate
```

### 3. Install Dependencies

```bash
pip install -r backend/requirements.txt
```

### 4. Configure Environment Variables

Copy [`.env.example`](./.env.example) to `.env` at the repository root and customize values (never commit `.env`):

```bash
# Linux / macOS
cp .env.example .env
```
```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

| Variable | Default / Example | Description |
|---|---|---|
| `APP_ENV` | `development` | Set to `production` in deployment to enforce strong `SECRET_KEY` and PostgreSQL `DATABASE_URL`. |
| `SECRET_KEY` | `replace-with-...` | JWT signing key. In `production`, startup blocks keys under 32 chars or starting with `dev-insecure`, `replace-with`, `changeme`, `secret`. Generate via `python -c "import secrets; print(secrets.token_urlsafe(48))"`. |
| `DATABASE_URL` | `sqlite:///./scopepilot.db` | Local SQLite default (relative to `backend/` when running there), or `postgresql+psycopg://...` / `postgresql://...` for PostgreSQL. |
| `CORS_ORIGINS` | `http://localhost:8000,...` | Comma-separated allowed frontend origins. Wildcard `*` is stripped in `production`. |
| `LLM_PROVIDER` | `groq` | Supported values: `groq`, `openai`, `custom`, `disabled`. |
| `LLM_API_KEY` | *(secret)* | Server-side Groq (`gsk_...`) or OpenAI (`sk-...`) key. If empty, deterministic heuristic fallback is used. |
| `LLM_MODEL` | `openai/gpt-oss-120b` | Primary model ID. |
| `LLM_FALLBACK_MODELS` | `openai/gpt-oss-20b` | Comma-separated fallback model(s) used when the primary model returns 404 / unavailable on Groq. |
| `LLM_BASE_URL` | *(empty)* | Required only when `LLM_PROVIDER=custom`. |
| `LLM_TIMEOUT_SECONDS` | `25` | HTTP request timeout in seconds for LLM calls. |
| `ENABLE_DEMO_ACCOUNT` | `true` | Enables `/api/auth/demo-session`, fixed demo credentials login, and UI quick-demo entry. |

---

## 8. Database Setup & Migrations

Alembic configuration ([`backend/alembic.ini`](./backend/alembic.ini)) runs relative to `backend/` and automatically reads `DATABASE_URL` from `app.config.get_settings()`.

Apply all schema migrations (`0001_initial_schema` -> `0002_round3_intelligence`) from the `backend` directory:

```bash
cd backend
alembic upgrade head
```

*(Note: When `APP_ENV=development`, FastAPI's lifespan handler in [`backend/app/main.py`](./backend/app/main.py) also ensures missing tables exist via `Base.metadata.create_all(bind=engine)`, while production startups run `alembic upgrade head` explicitly before launching Uvicorn.)*

---

## 9. Running the Application

Start FastAPI from the `backend/` directory (it serves both the API routes and [`frontend/`](./frontend/) static files on the same port):

```bash
cd backend
uvicorn app.main:app --reload --port 8000
```

- **Web Application UI:** `http://127.0.0.1:8000/`
- **Health Check Endpoint:** `http://127.0.0.1:8000/health` (returns `{"status": "ok", "database": "connected", "llm_configured": <bool>}` or `503` if the database is unreachable)
- **Interactive API Docs (FastAPI OpenAPI):** `http://127.0.0.1:8000/docs` and `http://127.0.0.1:8000/redoc`

---

## 10. API Documentation

All authenticated routes require `Authorization: Bearer <jwt_token>`.

### System, Health & Public Reference Routes

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | No | Service health and database connectivity check (`200` ok / `503` degraded). |
| `GET` | `/api/system/status` | No | Reports environment, `llm_configured`, provider/model availability, and demo status/credentials when enabled. |
| `GET` | `/api/benchmarks` | No | Returns illustrative regional rate benchmarks (`INR`, `USD`, `EUR`, `GBP`) and category multipliers. |
| `GET` | `/api/samples` | No | Lists the three pre-computed read-only sample projects (`ecommerce`, `saas`, `healthy`). |
| `GET` | `/api/samples/{sample_key}` | No | Retrieves a single read-only sample project. |
| `POST` | `/api/samples/{sample_key}/simulate` | No | Runs non-persistent feasibility simulation on a sample using the shared engine. |

### Authentication Routes (`/api/auth`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | No | Registers a new user (`name`, `email`, `password` min 8 chars) and returns JWT + user profile. |
| `POST` | `/api/auth/login` | No | Authenticates user credentials (including fixed demo credentials when enabled) and returns JWT. |
| `POST` | `/api/auth/demo-session` | No | Creates/resumes the isolated `demo@scopepilot.app` account and seeds sample projects. |
| `GET` | `/api/auth/me` | Yes | Returns the authenticated user profile. |

### Projects, Analysis, Simulator, Brief & Scope Guardian (`/api/projects`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/projects` | Yes | Lists all projects owned by the authenticated user. |
| `POST` | `/api/projects` | Yes | Creates a new project evaluation record. |
| `POST` | `/api/projects/from-sample/{sample_key}` | Yes | Clones a read-only sample project into the user's editable workspace. |
| `GET` | `/api/projects/{project_id}` | Yes | Retrieves full project detail, requirements, baselines, scope changes, and live feasibility. |
| `PATCH` | `/api/projects/{project_id}` | Yes | Updates project details, budget, deadline, currency, rate tier, or custom hourly rate. |
| `DELETE` | `/api/projects/{project_id}` | Yes | Deletes an owned project (cascades requirements, baselines, and scope change records). |
| `POST` | `/api/projects/{project_id}/analyze` | Yes | Runs evidence-grounded requirement extraction, quote verification, and contradiction detection. |
| `POST` | `/api/projects/{project_id}/requirements` | Yes | Manually adds a requirement to an owned project. |
| `PATCH` | `/api/projects/{project_id}/requirements/{req_id}` | Yes | Updates status, complexity, build hours, setup buffer, inclusion, or dependencies and logs history. |
| `DELETE` | `/api/projects/{project_id}/requirements/{req_id}` | Yes | Deletes a requirement from an owned project. |
| `POST` | `/api/projects/{project_id}/requirements/{req_id}/answer` | Yes | Saves client clarification reply, preserves the original brief quote, logs history, and recalculates feasibility. |
| `POST` | `/api/projects/{project_id}/simulate` | Yes | Runs simulation (`persist: false` returns deltas vs. original; `persist: true` saves updated terms/features). |
| `PATCH` | `/api/projects/{project_id}/brief` | Yes | Saves edits to summary, constraints, exclusions, responsibilities, acceptance criteria, and revision limit. |
| `GET` | `/api/projects/{project_id}/brief/export` | Yes | Generates downloadable Markdown brief and structured JSON payload. |
| `POST` | `/api/projects/{project_id}/lock` | Yes | Creates a new immutable `ScopeBaseline` snapshot (`version` incremented) and locks the brief. |
| `POST` | `/api/projects/{project_id}/scope-changes` | Yes | Compares a new client message against the latest locked baseline and calculates deterministic impact + proposal. |
| `POST` | `/api/projects/{project_id}/scope-changes/{change_id}/decision` | Yes | Records `approved`, `rejected`, `deferred`, or `clarification_requested`; `approved` additions mint a new baseline version. |

---

## 11. Authentication & Security

Implemented security mechanisms in [`backend/app/security.py`](./backend/app/security.py), [`backend/app/config.py`](./backend/app/config.py), and [`frontend/js/state.js`](./frontend/js/state.js):

- **Password Hashing:** `hash_password` uses `hashlib.pbkdf2_hmac` (SHA-256) with 200,000 iterations, a random 16-byte hex salt per user, and constant-time comparison (`hmac.compare_digest`).
- **Session Tokens:** Custom HMAC-SHA256 signed JWTs (`HS256`) with expiration (`access_token_expire_minutes`, default 7 days).
- **Ownership Isolation:** Every project route calls `get_owned_project(db, project_id, current_user)`, returning HTTP `403` if `project.owner_id != current_user.id`.
- **Server-Side Secrets:** `LLM_API_KEY`, `SECRET_KEY`, and `DATABASE_URL` reside exclusively in backend environment variables; frontend code contains zero secrets and escapes rendered user strings via `esc()`.
- **Production Startup Guard:** When `APP_ENV=production`, startup refuses weak/placeholder `SECRET_KEY` values or `sqlite` database URLs (`validate_production_readiness()`).
- **Demo Account Isolation:** The judge demo workspace uses its own isolated `User` record (`is_demo=True`), sharing no projects with registered user accounts.

*(Note: ScopePilot has not undergone an external third-party security audit or penetration test.)*

---

## 12. Testing & Verification

### Backend Integration & Unit Tests

Run the pytest suite from the repository root:

```bash
pytest -v backend/tests/test_scopepilot.py
```

Latest verified run in this repository (`.\.venv\Scripts\pytest.exe -v backend\tests\test_scopepilot.py`): **6 passed** covering:
1. `test_public_health_benchmarks_samples_and_sample_simulator` — `/health`, `/api/system/status`, `/api/benchmarks`, `/api/samples`, and sample simulator.
2. `test_auth_demo_credentials_seeding_and_cross_user_isolation` — registration, duplicate conflict (409), demo seeding (2 projects), and cross-user 403 isolation.
3. `test_input_validation_errors` — Pydantic schema validation returning 422 on invalid project inputs.
4. `test_round3_evidence_contradictions_pricing_simulator_and_scope_impact` — project creation, contradiction & requirement extraction (heuristic mode), clarification reply preserving original quote & history, simulator preview deltas + persistence, baseline v1 locking, additional scope impact calculation, clarification request, and approval creating baseline v2.
5. `test_live_llm_model_404_fallback_quote_guardrail_and_error_handling` — **mocked `httpx.AsyncClient.post`** verifying Groq chat completions endpoint + `json_object` format, 404 fallback from deprecated model to `openai/gpt-oss-120b`, unverified-quote downgrade guardrail, 429 rate-limit error, 504 timeout error, and 502 invalid JSON error.
6. `test_groq_defaults_and_env_overrides` — verifies `Settings` defaults (`groq`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `25s`) and environment variable overrides.

> **Important Distinction:** Test #5 mocks `httpx.AsyncClient.post`; **live external Groq API HTTP calls were not executed** in the local test suite because no live Groq API key is stored in the repository.

### Frontend Checks

Run JavaScript syntax checks with Node.js:

```bash
node --check frontend/config.js
node --check frontend/js/api.js
node --check frontend/js/state.js
node --check frontend/js/render.js
node --check frontend/js/app.js
```

All 5 frontend JavaScript files passed `node --check` (exit code 0), and FastAPI `TestClient` verified HTTP 200 serving of `/` and all CSS/JS assets alongside handler/ID consistency checks.

---

## 13. Known Limitations

- **Illustrative Pricing Benchmarks:** Default hourly rates (`INR`, `USD`, `EUR`, `GBP`) and FX ratios are configurable reference estimates, not a live verified market pricing feed.
- **External LLM Dependency:** Semantic extraction and semantic scope-change reasoning require a valid server-side `LLM_API_KEY` (Groq/OpenAI). Without a key configured, ScopePilot transparently runs deterministic rule/keyword heuristics (`Heuristic Fallback (No Server LLM Key)`), which have narrower coverage than an LLM.
- **Live Browser & PostgreSQL Verification:** End-to-end tests in [`backend/tests/test_scopepilot.py`](./backend/tests/test_scopepilot.py) run against temporary SQLite databases and mocked LLM HTTP calls; automated live Chrome DevTools visual inspection was unavailable in the final local environment check.
- **Deployment Doc Alignment:** [`DEPLOYMENT.md`](./DEPLOYMENT.md) describes an earlier split Netlify + Render configuration referencing `netlify.toml`, whereas the current codebase configures single-origin Render deployment in [`render.yaml`](./render.yaml) (serving `frontend/` directly via FastAPI `StaticFiles`).
- **Heuristic Scope Rules:** In fallback mode without an LLM key, rare or domain-specific change requests default conservatively to `Needs Review` (+8h placeholder) until reviewed by the developer.

---

## 14. Future Development Roadmap (Planned)

> **Status:** Everything below is **planned future work** and is **not implemented** in the current repository.

### Short Term
- Replace illustrative benchmark tables with verified regional freelance/agency pricing datasets.
- Expand multi-turn requirement intelligence and domain-specific prompt calibration.
- Improve estimation calibration from historical completed project actuals vs. estimates.
- Add automated browser Playwright E2E and PostgreSQL CI test pipelines.

### Medium Term
- Payment milestone integrations (**Stripe** and **Razorpay**) tied directly to approved brief baselines and change requests.
- Issue-tracker synchronization (**Trello**, **Jira**, and **Asana**) exporting confirmed deliverables and approved `[CR]` tasks.
- Contract & e-signature integrations so clients formally sign locked Project Brief versions.
- Direct client collaboration links allowing clients to answer Clarify questions and approve revised scope proposals in-app.

### Long Term
- Freelancer marketplace integrations for pre-bid deal evaluation.
- Freelancer performance analytics comparing estimated vs. actual delivery hours across categories.
- Verified industry pricing intelligence segmented by tech stack and region.
- Expanded multi-region tax, currency, and localization support.
- Portfolio-level project risk analytics and margin forecasting.

---

## 15. Team & Contributions

**Project Team:** **Team BuildX**

- **Tahir:** Frontend development, UI/UX design, product strategy and eight-step workflow design, and frontend/backend integration *(repository remote hosted under [`iam-TAHiR/Scope-Pilot_Tryhack`](https://github.com/iam-TAHiR/Scope-Pilot_Tryhack))*.
- **Rayan:** Backend development and API implementation *(role summary provided by Team BuildX; confirm exact commit/module split with team)*.
- **Prafful:** Research, documentation, and problem analysis *(role summary provided by Team BuildX; confirm exact deliverable split with team)*.

*(All architectural refinements, testing, and documentation represent collaborative work across Team BuildX; per-member attributions above reflect team-reported roles where individual git commit authorship was consolidated.)*

---

## 16. License & Acknowledgements

- **License:** No `LICENSE` file is currently present in the repository root. Contact **Team BuildX** before redistributing or deploying commercially until an explicit open-source or proprietary license is added.
- **Acknowledgements:**
  - Built for the **TryHackingMe Hackathon (Round 3)**.
  - Powered by [FastAPI](https://fastapi.tiangolo.com/), [SQLAlchemy](https://www.sqlalchemy.org/), [Alembic](https://alembic.sqlalchemy.org/), [Pydantic](https://docs.pydantic.dev/), [HTTPX](https://www.python-httpx.org/), [Tailwind CSS](https://tailwindcss.com/), and [Groq](https://groq.com/) (`openai/gpt-oss-120b` & `openai/gpt-oss-20b`).
