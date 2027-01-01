# NexOps AI — Architecture

This document describes the architecture of **NexOps AI** as of Phase 6.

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

backend ──► volumes nexops_incident_logs, nexops_knowledge_documents
backend ──► https://generativelanguage.googleapis.com (embeddings and answers, if configured)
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
  - `app/core/request_context.py` gives every request an ID, which appears in its log records and in the `X-Request-ID` response header.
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

Tables: `users`, `revoked_tokens`, `applications`, `application_users`, `application_services`, `incidents`, `incident_comments`, `incident_history`, `incident_logs`, `knowledge_documents`, `document_chunks`, `conversations`, `chat_messages`, `chat_message_sources`.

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

## 7. Knowledge Base

The code is in `app/services/knowledge/`.

```text
Upload ─► validate ─► store file ─► knowledge_documents (Pending)
                                          │ claimed by the worker (Processing)
                                          ▼
          extract ─► clean ─► chunk ─► embed ─► document_chunks (Completed)
                                          └─► any error (Failed, can be retried)
```

| Module | Responsibility |
| --- | --- |
| `documents.py` | Upload validation and document lifecycle |
| `access.py` | The access rules, as one SQL condition used by every query |
| `storage.py` | `DocumentStorage` interface and local implementation |
| `extraction.py`, `pdf_extractor.py` | One extractor per format |
| `chunking.py` | Cleaning and chunking, without database or network access |
| `embeddings.py` | `EmbeddingProvider` interface and Gemini implementation |
| `processing.py` | Background worker |
| `search.py` | Permission-filtered vector search |

### Upload and storage

- The backend checks the extension, declared content type, size, and content: a PDF header, or readable text. The same file can be uploaded only once per application.
- Files are stored under random names in the `nexops_knowledge_documents` volume and are served only through the authorized download endpoint. APIs never return storage paths.

### Processing

- The worker is a thread in the backend, and the `knowledge_documents` table is its queue. Redis or Celery is unnecessary at this volume. `FOR UPDATE SKIP LOCKED` keeps multiple backend instances safe.
- A claim is a 15-minute lease with a random token. If the backend stops, the document is claimed again after the lease expires, at most three times. Results are saved only while the token matches, so a run for a replaced or deleted document has no effect.
- PDFs are parsed in a child process with memory, CPU, and time limits, and without access to application secrets.
- "Uploaded" is not a separate status: a stored document is immediately `Pending`.

### Chunking

- The defaults are 800 tokens per chunk and an overlap of 150. Gemini has no offline tokenizer, so a token counts as 4 characters, as Google documents.
- Chunks end at a heading, paragraph, line, sentence, or word boundary where possible. There is no overlap across a chunk that ends at a heading.
- Each chunk stores its index, page range (PDF), and heading (Markdown).

### Embeddings and search

- The model is `gemini-embedding-2` with **768 dimensions**, stored as `vector(768)`. Another dimension requires a migration and processing all documents again. The model name is stored with every chunk, and search compares only vectors of the configured model.
- Requests are batched. Rate limits, server errors, and connection errors are retried with exponential backoff, following the delay the API asks for. Vectors are validated before they are stored.
- Search uses exact cosine distance. There is no HNSW index because approximate search can drop results when a permission filter applies. Consider one, with `hnsw.iterative_scan`, if search becomes slow, typically beyond about 100,000 chunks.
- Permissions are part of the similarity query, so unauthorized chunks are never loaded.

### Access

- `readable_documents()` derives access from the role and `application_users`, so no separate access table is needed. Changes to assignments apply immediately.
- Registration is open. Organization-wide documents therefore require at least one application assignment.

---

## 8. AI Assistant (RAG)

The code is in `app/services/assistant/`, and retrieval is in `app/services/knowledge/search.py`.

```text
Question ─► authenticate, check conversation owner and scope
         ─► embed question (same model as the documents)
         ─► permission-filtered vector search ─► nothing relevant? fixed "not found" answer
         ─► build context ─► Gemini (JSON output) ─► validate citations
         ─► check permissions again ─► save question and answer
```

| Module | Responsibility |
| --- | --- |
| `answering.py` | Runs the steps for one question |
| `context.py` | System instruction, output schema, and context size |
| `generation.py` | `TextGenerator` interface and Gemini implementation |
| `citations.py` | Citation checks and excerpts |
| `conversations.py` | Ownership, history, and storage |

### Retrieval

- Up to 8 chunks with a similarity of at least 0.62 are used. In tests with `gemini-embedding-2`, relevant text scored 0.68 to 0.84 and unrelated text at most 0.65. The threshold is specific to the model.
- For a follow-up question, the previous question and the new one are also embedded together, in the same request. Each chunk keeps its best score.
- Gemini is not called for an answer when no chunk qualifies.

### Generation

- Answers use the Gemini Interactions API through the `google-genai` SDK, with `store=false` and without tools.
- The default model is `gemini-3.5-flash-lite`. In December 2026, larger models on the free tier mostly timed out or returned `503`. The fallback, `gemini-helium`, is tried once after a timeout or failed retries.
- The model returns JSON with `sources_sufficient`, `answer`, and `general_guidance`. Any other output is an error.

### Grounding and citations

- Sources are labelled `S1`, `S2`, and so on. IDs that were not supplied are removed. The rest are numbered by first appearance.
- An answer without a valid citation is replaced by the "not found" answer. Advice that does not come from the documents is shown separately and labelled.
- Pages, sections, and excerpts come from the stored chunk, never from the model.

### Untrusted content

- The question, history, and sources are sent as JSON values, so document text cannot pose as another part of the input. The system instruction tells the model to treat them as data. This reduces prompt injection but cannot rule it out.
- The model has no tools and no database access. It receives only chunks the user can read, so an injected instruction cannot reach anything else.
- The frontend does not render images or links from answers, because injected text could use them to send data to another site.

### Conversations and permissions

- Only the owner can access a conversation. Other users, including Administrators, get `404`.
- Permissions are checked for each question, and again before the answer is saved.
- `chat_message_sources` records every chunk the model received. An answer is hidden, and left out of later requests, while its owner cannot read all of those documents, or once a cited document is deleted. The user's own questions stay visible.
- Titles come from the current document. Sources whose file was replaced after the answer are marked.

### Logging

Records contain the request, user, and conversation IDs, chunk and citation counts, durations, the model, and an error category. Questions, answers, document text, and keys are not logged.

---

## 9. Docker Compose Communication

- `db` is reachable from `backend` at hostname `db:5432`.
- `backend` is reachable from `frontend` server-side code at `http://backend:8000`.
- Startup order is enforced via `depends_on` with `condition: service_healthy`:
  `db` (healthy) -> `backend` (healthy) -> `frontend` (healthy).
