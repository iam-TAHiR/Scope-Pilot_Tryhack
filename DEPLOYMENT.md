# ScopePilot Public Deployment Guide (Neon + Render + Netlify)

This guide gives exact, zero-guesswork steps to publish ScopePilot publicly with:
- **Database:** Neon PostgreSQL
- **Backend API:** Render (`backend/`)
- **Frontend:** Netlify (`frontend/`)

> **Why this split?**
> Keeping FastAPI on Render keeps `LLM_API_KEY`, `SECRET_KEY`, and `DATABASE_URL` strictly server-side, while Netlify serves `frontend/index.html` globally and proxies `/api/*` and `/health` to Render cleanly.

---

## 0. Initialize Git & Push to GitHub (If Not Done Yet)

Make sure `.env` and `*.db` are **never** committed (already excluded in `.gitignore`).

```bash
git init
git add .
git status   # Verify .env and *.db are NOT listed
git commit -m "Initial ScopePilot production-ready MVP"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
git push -u origin main
```

---

## 1. Create the Neon PostgreSQL Database

1. Sign in to [Neon Console](https://console.neon.tech) and click **Create a project**.
2. Name the project `scopepilot-prod`, select **PostgreSQL 16** (or latest), and pick a region close to your Render region (e.g., US East / Oregon / Frankfurt).
3. On the **Project Dashboard**, open **Connection Details** (or click **Connect**).
4. Select **Connection string** (choose **Pooled connection** if offered, or standard) and copy the full URL:
   ```
   postgresql://neondb_owner:PASSWORD@ep-your-host.us-east-2.aws.neon.tech/neondb?sslmode=require
   ```
   - Save this value—you will paste it into Render's `DATABASE_URL` environment variable.
   - *(ScopePilot's backend automatically converts `postgresql://` / `postgres://` into `postgresql+psycopg://` for SQLAlchemy + psycopg3.)*

---

## 2. Deploy the FastAPI Backend on Render

1. Sign in to [Render Dashboard](https://dashboard.render.com).
2. Click **New +** -> **Web Service** and connect your GitHub repository.
   - *(Alternatively: click **New +** -> **Blueprint** to auto-import `render.yaml`.)*
3. Enter these exact **Service Configuration** fields:
   - **Name:** `scopepilot-api`
   - **Root Directory:** `backend`
   - **Runtime:** `Python 3`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/health`
4. Open the **Environment** tab in Render and add these exact **Environment Variables**:

| Key | Value | Notes |
|---|---|---|
| `PYTHON_VERSION` | `3.12.8` | Ensures consistent Python runtime |
| `APP_ENV` | `production` | Enables strict production key & Postgres checks |
| `SECRET_KEY` | *(48+ char random secret)* | Generate locally via `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `DATABASE_URL` | *(Neon connection string)* | Pasted from Step 1 |
| `CORS_ORIGINS` | `https://your-site.netlify.app` | Update once Netlify gives you your site URL |
| `LLM_PROVIDER` | `groq` | Or `openai` |
| `LLM_API_KEY` | *(Your fresh Groq `gsk_...` or OpenAI `sk-...` key)* | Revoke any old keys and generate a fresh one |
| `LLM_MODEL` | `openai/gpt-oss-120b` | Or `gpt-4o-mini` if `LLM_PROVIDER=openai` |
| `LLM_FALLBACK_MODELS` | `openai/gpt-oss-20b` | Fallback model(s) on 404 / model unavailability |
| `LLM_TIMEOUT_SECONDS` | `25` | HTTP timeout for LLM calls |
| `ENABLE_DEMO_ACCOUNT` | `true` | Allows 1-click Evaluator Sandbox sign-in |

5. Click **Create Web Service** / **Manual Deploy**.
6. Wait for the build and Alembic migration (`alembic upgrade head`) to complete, then copy your Render URL (e.g., `https://scopepilot-api.onrender.com`).
7. Verify the backend health endpoint in your browser or terminal:
   ```
   GET https://<YOUR_RENDER_URL>/health
   ```
   Expected JSON:
   ```json
   {"status":"ok","database":"connected","llm_configured":true}
   ```

---

## 3. Deploy the Frontend on Netlify

1. Open `netlify.toml` in your repository and replace `https://scopepilot-api.onrender.com` in **both** `[[redirects]]` rules (`/api/*` and `/health`) with your exact Render URL from Step 2.
2. Commit and push the updated `netlify.toml` to GitHub:
   ```bash
   git add netlify.toml
   git commit -m "Point Netlify proxy to Render backend"
   git push
   ```
3. Sign in to [Netlify](https://app.netlify.com) and click **Add new site** -> **Import an existing project** -> **GitHub**.
4. Select your repository and verify these exact settings:
   - **Base directory:** *(leave blank)*
   - **Build command:** *(leave blank)*
   - **Publish directory:** `frontend`
5. Click **Deploy site**. Copy your public Netlify URL (e.g., `https://scopepilot-app.netlify.app`).
6. Go back to **Render Dashboard** -> your service -> **Environment** -> update `CORS_ORIGINS` to your exact Netlify URL (`https://scopepilot-app.netlify.app`, no trailing slash) and trigger a restart/deploy if Render doesn't auto-restart.

---

## 4. Verify the Public Website End-to-End

1. Open `https://<your-site>.netlify.app/health` — verify it proxies to Render and returns `{"status":"ok","database":"connected","llm_configured":true}`.
2. Open `https://<your-site>.netlify.app/` — verify the analyzer reports live AI readiness (not Heuristic Fallback) when `/health` shows `llm_configured: true`.
3. Test **Register** or **1-Click Demo Sandbox Login**.
4. Create a project -> click **Save & Extract Requirements** -> verify quote-grounded requirements appear from the live LLM.
5. Enter a clarification answer -> adjust Reality Simulator -> edit & export Brief (`.md` / `.json` / Print) -> **Lock & Approve Scope Baseline** -> test **Scope Change Guardian** -> approve a change request to create Baseline v2.
6. Refresh the browser page and verify all projects, baselines, and scope changes persist from Neon PostgreSQL.
