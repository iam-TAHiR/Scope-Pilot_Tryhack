# ScopePilot

**Know the scope. Evaluate the deal. Build with confidence.**

ScopePilot helps freelancers, independent developers, and small agencies evaluate client project requests before committing to fixed prices or deadlines.

## Architecture

- **Frontend (`frontend/`)**: Responsive SaaS web interface (HTML/Tailwind/modular JavaScript) with zero API keys in the browser.
- **Backend (`backend/`)**: FastAPI + SQLAlchemy + Alembic migrations + Pydantic v2 validation + PBKDF2/JWT user workspace isolation.
- **AI + Deterministic Separation**:
  - **Server-Side LLM (`backend/app/services/llm_service.py`)**: Extracts requirements, deliverables, dependencies, and constraints with verbatim quote verification, plus Scope Change Guardian semantic comparison. Falls back transparently to a clearly labeled deterministic heuristic parser if no `LLM_API_KEY` is configured.
  - **Deterministic Engine (`backend/app/services/feasibility.py`)**: Calculates dev hours, integration buffers, 15% QA/testing, deployment/handover, 10% revisions, ambiguity risk multipliers, illustrative reference rates (with custom rate override), timeline classifications (`Realistic`, `Aggressive`, `Unrealistic`), and Reality Simulator alternatives.
- **Database**: PostgreSQL (Neon in production) or SQLite (local development default).

## Quick Local Run

1. Create and activate the virtual environment (or use the included `.venv`), then install dependencies:
   ```bash
   cd backend
   pip install -r requirements.txt
   ```
2. Copy `.env.example` to `.env` at the repo root and set `SECRET_KEY` (and optionally `LLM_API_KEY`).
3. Run database migrations and start the server:
   ```bash
   cd backend
   alembic upgrade head
   uvicorn app.main:app --reload --port 8000
   ```
4. Open `http://127.0.0.1:8000` in your browser.

For full public deployment instructions (Neon PostgreSQL + Render + Netlify), see [`DEPLOYMENT.md`](./DEPLOYMENT.md).
