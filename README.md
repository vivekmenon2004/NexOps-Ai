# NexOps AI — AI-Powered IT Operations and Incident Management System

NexOps AI is an enterprise-oriented platform designed to help IT teams investigate application failures, analyse technical logs, retrieve technical knowledge using Retrieval-Augmented Generation (RAG), integrate external tools via the Model Context Protocol (MCP), and manage incidents.

> **Current status: Phase 4 complete (Dashboard and Operational Analytics)**
> Implemented: authentication and role-based access control, application and service management, incident management with comments, audit history and log files, and an analytics dashboard. The knowledge base, RAG, MCP integrations, and Gemini-based investigation are planned for later phases.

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
├── backend/
│   ├── app/
│   │   ├── api/v1/endpoints/   # auth, users, applications, services, incidents, logs, analytics, health
│   │   ├── api/dependencies/   # Authentication and role guards
│   │   ├── cli/create_admin.py # Creates or promotes an Administrator
│   │   ├── core/               # Settings, security, logging, exception handlers
│   │   ├── db/                 # SQLAlchemy base and session
│   │   ├── models/  schemas/   # ORM models and API schemas
│   │   └── services/           # Business rules, authorization, analytics queries
│   ├── migrations/             # Alembic revisions
│   └── tests/
├── frontend/src/
│   ├── app/                    # Next.js routes (login, register, dashboard/...)
│   ├── components/             # auth, dashboard, layout, operations, ui
│   ├── context/  hooks/        # Auth and toast providers, data-loading hooks
│   ├── lib/                    # Typed API clients and formatters
│   └── types/
├── documentation/architecture.md
└── docker-compose.yml
```

---

## Roles

| Role | Access |
| --- | --- |
| **Administrator** | Everything, including users, assignments, and account totals |
| **Developer** | Reads and updates the applications assigned to them, with their services and incidents |
| **Viewer** | Read-only access to the applications assigned to them |

New registrations are Viewers. Create the first Administrator with (it prompts for a password):
```powershell
docker compose exec backend python -m app.cli.create_admin --email admin@example.com --full-name "Admin Name"
```

---

## Dashboard and Analytics API

All endpoints are read-only, require a Bearer token, and count only the caller's authorized applications.

| Endpoint (`/api/v1/analytics`) | Returns |
| --- | --- |
| `GET /overview` | Application, service, and incident totals; severity, status, and resolution metrics |
| `GET /incident-trends` | Incidents created per `granularity` = `day`, `week`, or `month` |
| `GET /application-overview` | Services and incident counts per application (paginated) |
| `GET /recent-activity` | Incident history plus application and service changes (paginated) |

Shared filters: `date_from`, `date_to` (inclusive UTC days), `application_id`, `severity`, `status`, `assigned_to_me`. Metric definitions are in [documentation/architecture.md](documentation/architecture.md).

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

Tests use in-memory SQLite by default. To run them on PostgreSQL, set `TEST_DATABASE_URL` to a **disposable** database whose name ends in `_test`; its tables are dropped after every test.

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

## Known Limitations

- No knowledge base, RAG pipeline, MCP integration, or Gemini features yet.
- Application and service status is set manually; there is no live health monitoring.
- Application and service records do not store who updated them, so those activity entries show no name and only the latest update.
- Role, account status, and application assignment changes are written to the backend log but not to an audit table.
- Login has no rate limiting, and there is no password change or reset.
- There are no automated frontend tests or CI pipeline yet.
- No TLS termination or production reverse proxy is included in `docker-compose.yml`.
