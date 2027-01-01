# NexOps AI — AI-Powered IT Operations and Incident Management System

NexOps AI is an enterprise-oriented platform designed to help IT teams investigate application failures, analyse technical logs, retrieve technical knowledge using Retrieval-Augmented Generation (RAG), integrate external tools via the Model Context Protocol (MCP), and manage incidents.

> **Current status: Phase 6 complete (RAG Assistant with Gemini)**
> Implemented: authentication and role-based access control, application and service management, incident management with comments, audit history and log files, an analytics dashboard, a knowledge base with semantic search, and an AI assistant that answers questions from it with citations. AI log analysis and MCP integrations are planned for later phases.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript (strict mode), Tailwind CSS, ESLint |
| **Backend** | Python 3.12, FastAPI, Pydantic Settings, SQLAlchemy 2, `psycopg` (v3), Alembic, Google Gen AI SDK, Pytest |
| **Database** | PostgreSQL 17 (`pgvector/pgvector:pg17` Docker image) |
| **Infrastructure** | Docker, Docker Compose, Git |

---

## Folder Structure

```text
NexOps AI/
├── backend/
│   ├── app/
│   │   ├── api/v1/endpoints/   # auth, users, applications, services, incidents, logs, analytics, knowledge, assistant, health
│   │   ├── api/dependencies/   # Authentication and role guards
│   │   ├── cli/create_admin.py # Creates or promotes an Administrator
│   │   ├── core/               # Settings, security, logging, exception handlers
│   │   ├── db/                 # SQLAlchemy base and session
│   │   ├── models/  schemas/   # ORM models and API schemas
│   │   └── services/           # Business rules, authorization, analytics; knowledge/ (documents) and assistant/ (answers)
│   ├── migrations/             # Alembic revisions
│   └── tests/
├── frontend/src/
│   ├── app/                    # Next.js routes (login, register, dashboard/...)
│   ├── components/             # assistant, auth, dashboard, knowledge, layout, operations, ui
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

## Knowledge Base

Upload PDF (`.pdf`), text (`.txt`), and Markdown (`.md`) files of up to 20 MB. A background worker extracts the text, splits it into chunks, generates embeddings with Google Gemini, and stores them in PostgreSQL with pgvector.

### Configure Gemini embeddings

1. Create an API key at https://aistudio.google.com/apikey.
2. Set it in `.env`, which is never committed: `GEMINI_API_KEY=your-key`
3. Recreate the backend container:
   ```powershell
   docker compose up -d backend
   ```
4. Open any failed document and select **Process again**.

Without a key, files are stored but processing fails with a clear message, and search is unavailable. With a key, the text of uploaded documents and search queries is sent to Google. Check the [Gemini API terms](https://ai.google.dev/gemini-api/terms) for your plan before you upload confidential documents.

### Permissions

| Action | Administrator | Developer | Viewer |
| --- | --- | --- | --- |
| Read, search, download | All documents | Documents of assigned applications | Documents of assigned applications |
| Upload | Any active application or organization-wide | Assigned active applications | No |
| Rename, replace, retry, delete | All documents | Own uploads to assigned applications | No |
| Change a document's application | Yes | No | No |

Organization-wide documents can be read by anyone assigned to at least one application. New accounts without an assignment see no documents.

### API

| Endpoint (`/api/v1/knowledge`) | Purpose |
| --- | --- |
| `GET /overview` | Totals per processing status |
| `POST /documents` | Upload a document |
| `GET /documents` | List with `search`, `application_id`, `organization_wide`, `status`, `file_type`, and pagination |
| `GET /documents/{id}` | Details and text preview |
| `PATCH /documents/{id}` | Rename or change the application |
| `PUT /documents/{id}/file` | Replace the file with a new version |
| `POST /documents/{id}/retry` | Process a failed or outdated document again |
| `GET /documents/{id}/download` | Download the original file |
| `DELETE /documents/{id}` | Delete the document, its chunks, and its file |
| `POST /search` | Find relevant chunks with their sources |

Settings are listed in [.env.example](.env.example). The design is described in [documentation/architecture.md](documentation/architecture.md).

---

## AI Assistant

**AI Assistant** in the sidebar answers technical questions from the documents the user can read. Every answer cites its sources. If the documents do not contain the answer, the assistant says so. It is read-only: it cannot change data or run commands.

It uses the same `GEMINI_API_KEY` as the knowledge base. The question, up to six earlier messages, and the retrieved excerpts are sent to Google, with storage of the request switched off. How Google may use this data depends on your plan; see the [Gemini API terms](https://ai.google.dev/gemini-api/terms).

### API

| Endpoint (`/api/v1/ai`) | Purpose |
| --- | --- |
| `GET /status` | Whether a Gemini key is configured |
| `POST /conversations` | Start a conversation, optionally limited to one `application_id` |
| `GET /conversations` | List your conversations (paginated) |
| `GET /conversations/{id}` | A conversation with its messages and sources |
| `DELETE /conversations/{id}` | Delete a conversation permanently |
| `POST /conversations/{id}/messages` | Ask a `question` and get the answer |

Conversations are private. Nobody else can open them, including Administrators.

| Status | Meaning |
| --- | --- |
| `403` | The conversation is limited to an application you can no longer access |
| `404` | The conversation does not exist or is not yours |
| `409` | The conversation is full (200 messages), or its documents changed while the answer was prepared |
| `503` | Gemini is not configured, unavailable, too slow, or over its quota |

After an error, neither the question nor an answer is saved.

### Settings

All are optional. The defaults are in [.env.example](.env.example).

| Variable | Purpose |
| --- | --- |
| `GEMINI_GENERATION_MODEL` | Model that writes answers |
| `GEMINI_FALLBACK_MODEL` | Tried once when the main model fails; empty switches it off |
| `GEMINI_THINKING_LEVEL` | `minimal`, `low`, `medium`, or `high` |
| `GEMINI_TEMPERATURE` | Sent only when set |
| `GEMINI_MAX_OUTPUT_TOKENS` | Output limit, including thinking |
| `GEMINI_GENERATION_TIMEOUT_SECONDS`, `GEMINI_GENERATION_MAX_RETRIES` | Limits per attempt and for retries |
| `RAG_RESULT_LIMIT` | Chunks retrieved per question |
| `RAG_MIN_SIMILARITY` | Lowest similarity to use a chunk. Raise it if answers use unrelated documents, lower it if relevant ones are missed |
| `RAG_MAX_CONTEXT_CHARACTERS` | Total document text sent to Gemini |
| `RAG_HISTORY_MESSAGES` | Earlier messages used to understand follow-up questions |

Apply changes to `.env` with `docker compose up -d backend`.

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

Tests use in-memory SQLite by default. To run them on PostgreSQL, set `TEST_DATABASE_URL` to a **disposable** database whose name ends in `_test`; its tables are dropped after every test. Vector search and migration tests run only on PostgreSQL. Gemini is mocked, so no key is needed.

### Frontend Checks (TypeScript, ESLint, Production Build)
Run in `frontend/`:
```powershell
cd frontend
npm run typecheck
npm run lint
npm run build
```

---

## Database Migrations

Migrations are not applied automatically. Run this after the first start and after every update:
```powershell
docker compose exec backend alembic upgrade head
```

To check the current revision:
```powershell
docker compose exec backend alembic current
```

Revision `20261229_0003` enables the `vector` extension, which requires a database superuser. The default Docker setup meets this requirement.

---

## Resetting the Local Database

> **WARNING — DATA LOSS:** Running `docker compose down -v` permanently deletes the Docker volumes with **all data stored in PostgreSQL, uploaded documents, and incident logs**. Only run this when you intend to wipe your local database completely.

```powershell
docker compose down -v
docker compose up -d --build
```

---

## Known Limitations

- No AI log analysis, incident investigation, or MCP integration yet.
- AI answers can be wrong. A citation proves that the source exists and was supplied, not that the statement matches it.
- Answers arrive as a whole, not word by word. When Gemini is overloaded, they can take a minute or fail.
- There is no limit on questions per user, so one user can use up the Gemini quota.
- Retrieval uses semantic similarity only. Exact terms, such as error codes, may be missed.
- Scanned PDFs are rejected because there is no OCR. Complex PDF layouts, such as tables, may lose their structure.
- Documents are processed one at a time, and chunk sizes are estimated at 4 characters per token.
- Back up the `nexops_knowledge_documents` volume together with the database.
- Application and service status is set manually; there is no live health monitoring.
- Application and service records do not store who updated them, so those activity entries show no name and only the latest update.
- Role, account status, and application assignment changes are written to the backend log but not to an audit table.
- Login has no rate limiting, and there is no password change or reset.
- There are no automated frontend tests or CI pipeline yet.
- No TLS termination or production reverse proxy is included in `docker-compose.yml`.
