# NexOps AI — AI-Powered IT Operations and Incident Management System

NexOps AI is an enterprise-oriented platform designed to help IT teams investigate application failures, analyse technical logs, retrieve technical knowledge using Retrieval-Augmented Generation (RAG), integrate external tools via the Model Context Protocol (MCP), and manage incidents.

> **Current Phase: Initial Engineering Foundation**
> This repository currently implements only the core infrastructure foundation (Next.js frontend, FastAPI backend, PostgreSQL 17 with `pgvector`, Alembic migrations, and Docker Compose orchestration). AI/Gemini, RAG pipelines, MCP integrations, authentication, and incident management dashboards will be built in subsequent phases.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript (strict mode), Tailwind CSS, ESLint |
| **Backend** | Python 3.12, FastAPI, Pydantic Settings, SQLAlchemy 2, `psycopg` (v3), Alembic, Pytest |
| **Database** | PostgreSQL 17 (`pgvector/pgvector:pg17` Docker image) |
| **Infrastructure** | Docker, Docker Compose, Git |

---

## Folder Structure

```text
NexOps AI/
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── health/route.ts      # Frontend health endpoint (GET /health)
│   │   │   ├── globals.css
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx             # Foundation landing page
│   │   ├── components/
│   │   │   └── SystemHealthPanel.tsx
│   │   ├── lib/
│   │   │   ├── api.ts               # Typed backend health client
│   │   │   └── config.ts            # Central API base URL configuration
│   │   └── types/
│   │       └── health.ts
│   ├── public/
│   ├── Dockerfile
│   ├── eslint.config.mjs
│   ├── next.config.ts
│   ├── package.json
│   ├── package-lock.json
│   └── tsconfig.json
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   └── v1/
│   │   │       ├── endpoints/
│   │   │       │   └── health.py    # /api/v1/health/live & /ready
│   │   │       └── router.py
│   │   ├── core/
│   │   │   ├── config.py            # Pydantic Settings validation
│   │   │   ├── exceptions.py        # Centralised exception handlers
│   │   │   └── logging.py           # Structured JSON logging
│   │   ├── db/
│   │   │   ├── base.py              # SQLAlchemy 2 DeclarativeBase
│   │   │   └── session.py           # Engine, sessionmaker, get_db
│   │   ├── models/                  # ORM models (future phases)
│   │   ├── schemas/
│   │   │   └── health.py
│   │   ├── services/
│   │   │   └── health.py            # DB connectivity check (SELECT 1)
│   │   └── main.py                  # FastAPI entry point
│   ├── migrations/
│   │   ├── versions/
│   │   ├── env.py
│   │   └── script.py.mako
│   ├── tests/
│   │   ├── conftest.py
│   │   └── test_health.py
│   ├── alembic.ini
│   ├── Dockerfile
│   ├── pyproject.toml
│   └── requirements.txt
├── documentation/
│   └── architecture.md
├── .env.example
├── .gitignore
├── docker-compose.yml
└── README.md
```

---

## Prerequisites

- **Docker Desktop** (with Docker Compose v2+)
- **Git**
- **Node.js 22+** and **npm** (optional, for running frontend checks directly on the host)

---

## Docker Desktop Setup

1. Install and start **Docker Desktop**.
2. On Windows, ensure the **WSL 2** backend is enabled in Docker Desktop settings.
3. Verify Docker and Docker Compose are available:
   ```powershell
   docker --version
   docker compose version
   ```

---

## Environment Configuration (`.env`)

1. Copy `.env.example` to `.env` in the repository root:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Update placeholder values (such as `POSTGRES_PASSWORD` and `DATABASE_URL`) in `.env`. If host port `5432` is already in use or reserved on Windows, set `POSTGRES_PORT=5433` in `.env` (internal container communication still uses `db:5432`).
3. Never commit `.env` to Git (it is listed in `.gitignore`).

### Development vs. Production Configuration

This initial setup is tailored for **local development with Docker Desktop** and is **not production-hardened**:
- **Local Development**: Uses `.env` on the host, binds PostgreSQL to `127.0.0.1:5432`, exposes Swagger/ReDoc at `/docs` and `/redoc`, and serves plain HTTP on `localhost:3000` and `localhost:8000`.
- **Production Requirements (Future Phases)**: Must use a secrets manager instead of `.env` files, terminate TLS/HTTPS behind a reverse proxy or ingress, restrict `CORS_ORIGINS` to exact production domains (wildcard `*` is blocked when `ENVIRONMENT=production`), disable or protect public API docs if required, and remove host-exposed database ports.

---

## Running the Application

### Start the Application
Build images and start all three services (`db`, `backend`, `frontend`):
```powershell
docker compose up -d --build
```

### Service URLs
- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:8000
- **Backend OpenAPI Docs**: http://localhost:8000/docs

### Health-Check URLs
- **Frontend Health**: http://localhost:3000/health
- **Backend Liveness**: http://localhost:8000/api/v1/health/live
- **Backend Readiness (verifies PostgreSQL)**: http://localhost:8000/api/v1/health/ready

### View Logs
```powershell
# All services
docker compose logs -f

# Specific service (db, backend, or frontend)
docker compose logs -f backend
```

### Stop Containers
```powershell
docker compose down
```

### Restart the Application
```powershell
docker compose restart
```

---

## Running Tests & Verification Checks

### Backend Tests (Pytest)
Run inside the `backend` container:
```powershell
docker compose exec backend pytest
```

### Frontend Checks (TypeScript, ESLint, Production Build)
Run in `frontend/`:
```powershell
cd frontend
npm run typecheck
npm run lint
npm run build
```

---

## Database Migrations & Enabling `pgvector`

Alembic is configured in `backend/alembic.ini` and `backend/migrations/env.py`.

To check current migration status:
```powershell
docker compose exec backend alembic current
```

To enable the `pgvector` extension in a future migration, generate a new Alembic revision:
```powershell
docker compose exec backend alembic revision -m "enable_pgvector_extension"
```
Then add the following inside `upgrade()` and `downgrade()`:
```python
def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS vector;")

def downgrade() -> None:
    op.execute("DROP EXTENSION IF EXISTS vector;")
```
Apply with:
```powershell
docker compose exec backend alembic upgrade head
```

---

## Resetting the Local Database

> **WARNING — DATA LOSS:** Running `docker compose down -v` permanently deletes the `nexops_pgdata` Docker volume and **all data stored in PostgreSQL**. Only run this when you intend to wipe your local database completely.

```powershell
docker compose down -v
docker compose up -d --build
```

---

## Known Limitations of the Initial Foundation

- No user authentication or role-based access control (RBAC).
- No AI / Gemini, RAG pipeline, or MCP server integrations yet.
- No incident, log, or knowledge base database tables yet.
- No TLS termination or production reverse proxy included in `docker-compose.yml`.
- Designed for local Docker Desktop development; not yet hardened for production deployment.
