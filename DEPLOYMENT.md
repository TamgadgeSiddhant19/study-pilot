# StudyPilot AI — Production Deployment Guide (Phase 10 Readiness)

## 1. Architecture Components
- **Frontend:** Next.js 16 (TypeScript, Tailwind CSS)
- **Backend:** FastAPI (Python 3.12+, Uvicorn/Gunicorn)
- **Database:** Neon PostgreSQL with `pgvector` extension enabled
- **AI / LLM:** Google Gemini (`LangChainGeminiProvider`) + LangGraph
- **Media Storage:** Cloudinary (private/user-scoped home wallpapers)
- **Code Execution Sandbox:** Remote Judge0 CE / RapidAPI instance (never run user code on the FastAPI host)

---

## 2. Required Backend Environment Variables (`backend/.env`)
Use strong, unique secrets in production (never commit `.env` to Git):

```env
APP_NAME="StudyPilot AI"
APP_VERSION="0.3.0"
ENVIRONMENT="production"
DEBUG=false

# Neon PostgreSQL (pooled for app traffic, direct for Alembic migrations)
DATABASE_URL="postgresql+asyncpg://<user>:<password>@ep-<project>-pooler.<region>.aws.neon.tech/<dbname>?ssl=require"
DIRECT_DATABASE_URL="postgresql://<user>:<password>@ep-<project>.<region>.aws.neon.tech/<dbname>?sslmode=require"

# Security (>=32 chars random secret; startup blocks default placeholder in production)
SECRET_KEY="<replace-with-cryptographically-random-64-char-secret>"
ALGORITHM="HS256"
ACCESS_TOKEN_EXPIRE_MINUTES=10080
COOKIE_NAME="studypilot_token"
CSRF_COOKIE_NAME="studypilot_csrf"

# Approved Frontend Origins (HTTPS in production)
CORS_ORIGINS=["https://app.yourdomain.com"]

# Gemini AI
LLM_PROVIDER="gemini"
GEMINI_API_KEY="<your-gemini-api-key>"
GEMINI_MODEL="gemini-3.5-flash-lite"
LLM_TIMEOUT_SECONDS=30
LLM_MAX_OUTPUT_TOKENS=2048
LLM_RATE_LIMIT_PER_MINUTE=20

# RAG & Embeddings
EMBEDDING_PROVIDER="gemini"
EMBEDDING_MODEL="models/text-embedding-004"
EMBEDDING_DIMENSION=768
DOCUMENT_STORAGE_DIR="storage/documents"
MAX_DOCUMENT_SIZE_BYTES=15728640

# CodeLab Remote Judge0 Execution
JUDGE0_API_URL="https://ce.judge0.com"
JUDGE0_API_HOST="ce.judge0.com"
JUDGE0_API_KEY="<your-judge0-or-rapidapi-key-if-required>"
JUDGE0_TIMEOUT_SECONDS=15

# Cloudinary
CLOUDINARY_CLOUD_NAME="<your-cloud-name>"
CLOUDINARY_API_KEY="<your-api-key>"
CLOUDINARY_API_SECRET="<your-api-secret>"
```

---

## 3. Required Frontend Environment Variables (`frontend/.env.local`)
Never put private secrets in `NEXT_PUBLIC_*` variables.

```env
NEXT_PUBLIC_API_BASE_URL="https://api.yourdomain.com"
```

---

## 4. Database Migrations
Run Alembic migrations against `DIRECT_DATABASE_URL` before starting the backend:
```bash
cd backend
alembic upgrade head
```

---

## 5. Build & Startup Commands
- **Backend:**
  ```bash
  cd backend
  uvicorn app.main:app --host 0.0.0.0 --port 8001 --workers 2
  ```
- **Frontend:**
  ```bash
  cd frontend
  npm ci
  npm run build
  npm run start
  ```

---

## 6. Health & Security Checks
- `GET /health` returns database connectivity status and app version.
- Swagger (`/docs`, `/redoc`, `/openapi.json`) and `/api/v1/auth/demo` are automatically disabled when `ENVIRONMENT="production"`.
- HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security` in production) are applied by middleware.
