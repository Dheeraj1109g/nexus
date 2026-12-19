# Nexus

A full-stack team collaboration platform combining real-time channels, Kanban project boards, collaborative notes, and privacy-scoped RAG AI search & Q&A.

## Features

- **Workspaces & Invites** — Role-based workspaces (`owner`, `admin`, `member`), one-time invite tokens, and workspace member management.
- **Real-time Channels** — Public and private channels over WebSockets (backed by Redis pub/sub), typing indicators, unread counts, message edits/deletes, emoji reactions, pinned messages, and authenticated file/image attachments (5 MB limit).
- **Projects & Tasks** — Project boards with task status/priority/assignee filters, due dates, and task comments.
- **Notes** — Rich workspace notes with optimistic version locking, autosave, and live WebSocket update notifications.
- **Privacy-Safe RAG & Ask AI** — Dedicated AI assistant supporting both workspace-scoped and cross-workspace Q&A over workspaces, members, projects, tasks, task comments, and notes (using `pgvector` semantic retrieval + Gemini), while strictly excluding channel chat messages. Includes semantic note search (`GET /ai/search`) and manual/automatic background indexing.
- **Authentication** — Email/password registration and login (Argon2 password hashing, JWT access tokens + HTTP-only refresh token cookies, rate-limited login) plus Google Sign-In.

## Tech Stack

- **Backend:** Python 3.14, FastAPI, SQLAlchemy 2 (async) + `asyncpg`, Alembic, PostgreSQL 17 with `pgvector`, Redis 8
- **AI / RAG:** Voyage AI embeddings (`voyage-4-lite`, 1024-dim) + Gemini (`gemini-3.5-flash-lite`)
- **Frontend:** React 19, Vite 8, Oxlint

## Project Structure

```text
nexus/
├── backend/
│   ├── alembic/              # Database migrations
│   ├── app/
│   │   ├── core/             # Config, DB engine, Redis, JWT/password security
│   │   └── modules/          # auth, workspaces, messaging, tasks, docs, ai, health
│   ├── tests/                # Pytest test suite
│   ├── dockerfile
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── components/       # Sidebar, ChannelFeed, NotesEditor, ProjectBoard, AskAiPanel, ...
│       ├── api.js
│       ├── App.jsx
│       └── utils.js
├── docs/                     # Architecture decisions & development logs
├── docker-compose.yml        # Local PostgreSQL (pgvector) + Redis
└── .github/workflows/ci.yml  # Backend & frontend CI
```

## Local Setup

### 1. Start PostgreSQL (`pgvector`) and Redis

```bash
docker compose up -d
```

This exposes `pgvector/pgvector:pg17` on `127.0.0.1:15432` and `redis:8` on `127.0.0.1:16379`.

### 2. Configure & Run Backend

```bash
cd backend
python -m venv venv
# Windows: venv\Scripts\activate
# macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
alembic upgrade head
uvicorn app.main:app --reload
```

Required backend environment variables (see [`backend/.env.example`](backend/.env.example)):

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | Async Postgres URL (`postgresql+asyncpg://...`) |
| `JWT_SECRET` | Signing secret (at least 32 characters) |
| `REDIS_URL` | Redis connection URL (defaults to `redis://127.0.0.1:16379/0`) |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins |
| `COOKIE_SECURE` | Set `false` for local HTTP, `true` in HTTPS production |
| `VOYAGE_API_KEY` | Voyage AI API key for note embeddings & semantic search |
| `GEMINI_API_KEY` | Google Gemini API key for Ask AI responses |
| `GOOGLE_CLIENT_ID` | Optional Google OAuth client ID |

### 3. Configure & Run Frontend

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Frontend runs at `http://localhost:5173` and points to `VITE_API_URL` (`http://127.0.0.1:8000` by default).

## Verification & CI

```bash
# Backend checks
cd backend
alembic check
pytest -v

# Frontend checks
cd frontend
npm run lint
npm run build
```
