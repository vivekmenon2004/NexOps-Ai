# NexOps AI — Architecture

This document describes the architecture of **NexOps AI** as of Phase 4.

## 1. High-Level Overview

NexOps AI is structured as a containerized monorepo with three isolated services communicating over a dedicated Docker bridge network (`nexops_network`):

```text
Browser (Host)
  │
  ├──► http://localhost:3000 ──► [frontend: Next.js 15]
  │                                  │
  │                                  │ (Server-side via Docker DNS: http://backend:8000)
  │                                  ▼
  └──► http://localhost:8000 ──► [backend: FastAPI + Uvicorn]
                                     │
                                     │ (SQLAlchemy 2 + psycopg via Docker DNS: db:5432)
                                     ▼
                                 [db: PostgreSQL 17 + pgvector]
                                     │
                                     ▼
                             (Volume: nexops_pgdata)
```

---

## 2. Frontend Architecture (`frontend/`)

- **Framework**: Next.js 15 App Router with React 19 and strict TypeScript (`"strict": true`, `noUncheckedIndexedAccess`, `noImplicitReturns`).
- **Styling**: Tailwind CSS with a dark enterprise operations theme.
- **Health Endpoint**: `src/app/health/route.ts` exposes `GET /health` returning HTTP `200` with service status JSON for container health checks and load balancers.
- **API Configuration**: `src/lib/config.ts` centralizes backend URL resolution:
  - `API_BASE_URL` (default `http://backend:8000`) is used by Server Components inside the Docker network.
  - `NEXT_PUBLIC_API_BASE_URL` (default `http://localhost:8000`) is used by browser-side requests.
- **Containerization**: Multi-stage `Dockerfile` (`deps` -> `builder` -> `runner`) using `output: "standalone"` and running as non-root user `nextjs` (`uid 10001`).

---

## 3. Backend Architecture (`backend/`)

- **Entry Point**: `app/main.py` initializes the FastAPI application via `create_app()`, configures structured JSON logging, registers CORS middleware from environment variables, attaches centralised exception handlers, and mounts `/api/v1`.
- **Configuration**: `app/core/config.py` uses `pydantic-settings` (`BaseSettings`) to validate required environment variables on startup (including PostgreSQL URL format validation and rejecting wildcard `*` CORS in `production`).
- **Logging & Error Handling**:
  - `app/core/logging.py` outputs single-line structured JSON logs to `stdout`.
  - `app/core/exceptions.py` catches `HTTPException`, `RequestValidationError`, and unhandled `Exception` instances, returning sanitized JSON responses without exposing stack traces, internal hostnames, or database credentials.
- **Database Layer**:
  - `app/db/base.py` defines the SQLAlchemy 2 `DeclarativeBase` with standardized constraint naming conventions.
  - `app/db/session.py` manages the SQLAlchemy `Engine` (`pool_pre_ping=True`), `sessionmaker`, and the `get_db` request-scoped dependency.
- **Health Endpoints**:
  - `GET /api/v1/health/live`: Liveness probe confirming the FastAPI process is responsive.
  - `GET /api/v1/health/ready`: Readiness probe executing `SELECT 1` via `app/services/health.py`, returning `200` when PostgreSQL is reachable and `503` otherwise.
- **Migrations**: Alembic is configured in `alembic.ini` and `migrations/env.py`, reading `DATABASE_URL` from `app.core.config.get_settings()`.
- **Containerization**: Multi-stage `Dockerfile` building a Python 3.12 virtual environment and running `uvicorn` as non-root user `appuser` (`uid 10001`).

---

## 4. Database Architecture (`db`)

- **Image**: `pgvector/pgvector:pg17` (PostgreSQL 17 with `pgvector` binaries pre-installed).
- **Persistence**: Named Docker volume `nexops_pgdata` mounted at `/var/lib/postgresql/data`.
- **Health Check**: `pg_isready -U ${POSTGRES_USER} -d ${POSTGRES_DB}` ensures `backend` only starts once PostgreSQL is accepting connections.
- **Network Exposure**: Port `5432` is bound strictly to `127.0.0.1:5432` on the host for local development tools, preventing exposure on external network interfaces.

---

Tables: `users`, `revoked_tokens`, `applications`, `application_users`, `application_services`, `incidents`, `incident_comments`, `incident_history`, `incident_logs`.

---

## 5. Authentication and Authorization

- Passwords are hashed with Argon2id. Login issues a JWT, and logout records its ID in `revoked_tokens`.
- Every request reloads the user, so role and account changes apply immediately.
- Administrators can access all applications. Developers and Viewers can access only applications listed for them in `application_users`; Viewers cannot modify anything.
- Object-level checks live in `app/services/authorization.py`. The frontend hides unavailable actions for usability only.

---

## 6. Operational Analytics

`app/services/analytics.py` computes metrics with aggregate SQL queries on existing tables. Phase 4 added no tables or indexes. The application scope is part of every query, and filtering by an application the caller cannot access returns `403`.

| Metric | Definition |
| --- | --- |
| Applications, Services | Active records only; services must belong to an active application |
| Unresolved / resolved | Open or Investigating / Resolved or Closed |
| Critical incidents (headline) | Critical severity **and** unresolved |
| Average resolution time | Mean of `resolved_at - created_at` for resolved incidents with valid timestamps; `null` when there are none |
| Trends | Incidents by creation date in UTC; weeks start on Monday; empty periods are included; at most 366 periods |

- **Dates:** filters are inclusive UTC days applied to incident creation. In the activity feed they apply to the time of the event. Individual timestamps in the UI use the viewer's timezone.
- **Filter scope:** application and service totals respond only to the application filter.
- **Activity feed:** combines `incident_history` with the creation and latest-update times of applications and services. Comment text, root causes, and email addresses are left out.
- **Charts:** built with HTML and CSS using the existing design tokens, so no chart library is required.

---

## 7. Docker Compose Communication

- `db` is reachable from `backend` at hostname `db:5432`.
- `backend` is reachable from `frontend` server-side code at `http://backend:8000`.
- Startup order is enforced via `depends_on` with `condition: service_healthy`:
  `db` (healthy) -> `backend` (healthy) -> `frontend` (healthy).
