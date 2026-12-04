# NEXCODE — University Coding Competition Platform

NEXCODE is an individual, beginner-friendly university coding competition platform built with **Next.js**, **FastAPI**, **MongoDB**, **WebSockets**, and an isolated **Docker-based code execution judge** supporting **Python, C, C++, C#, Java, JavaScript, and Rust**.

## Key Competition Mechanics

- **Individual-only format**: 90-minute server-controlled competition timer per participant.
- **Strict sequential progression**: Problems unlock strictly in organizer-defined order; participants cannot skip ahead or return to previous problems.
- **5-minute decaying scoring**:
  - Each problem starts at **500 points** and drops by **100 points** every completed minute (`score = max(0, 500 - 100 * floor(elapsed_seconds / 60))`).
  - First-open timestamps are persisted in MongoDB on the server so refreshing, logging out, or reconnecting never resets the timer.
  - Only the first `ACCEPTED` submission awards points; once the 5-minute window expires, available points become `0` and the next problem unlocks.
- **Real-time leaderboard**: Powered by WebSockets with a polling fallback and deterministic tie-breaking (earlier achievement of final score ranks higher).
- **Human-reviewed anti-cheat signals**: Tab visibility, focus loss, fullscreen exits, paste events, submission anomalies, and code similarity are logged for organizer review — never for automated disqualification.

## Technology Stack

- **Frontend**: Next.js, React, TypeScript, Tailwind CSS, Monaco Editor, Recharts, WebSockets
- **Backend**: Python 3.12, FastAPI, Pydantic, PyMongo, JWT + RBAC (`ADMIN`, `ORGANIZER`, `PARTICIPANT`)
- **Database**: MongoDB with unique/compound indexes and atomic updates
- **Judge**: Isolated Docker-based execution (Judge0 CE / sandboxed language containers)

## Project Structure

```text
NEXCODE/
├── .env.example
├── .gitignore
├── README.md
├── docs/
│   ├── architecture.md
│   ├── mongodb-schema.md
│   └── ubuntu-setup.md
├── scripts/
│   └── verify_phase1.sh
├── backend/       # Phase 2+ (FastAPI + PyMongo)
├── frontend/      # Phase 3+ (Next.js + TypeScript + Tailwind)
└── judge/         # Phase 7+ (Isolated Docker judge & 7-language tests)
```

## Documentation

- [System Architecture](docs/architecture.md)
- [MongoDB Schema & Indexing](docs/mongodb-schema.md)
- [Ubuntu 24.04 Setup Guide](docs/ubuntu-setup.md)
- [REST API](docs/api.md)

## Running the Tests

```bash
cd backend && python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
python -m pytest -q                          # real MongoDB if reachable, else in-memory mongomock
NEXCODE_TEST_BACKEND=mongo python -m pytest  # require real MongoDB (recommended before a contest)

cd ../frontend && npm ci && npm run typecheck && npm run lint && npm run build
```

## Development Roadmap Status

- [x] **Phase 1**: Workspace inspection, GitHub setup, architecture, MongoDB schema docs, environment template
- [x] **Phase 2**: Backend foundation (FastAPI, MongoDB, auth, RBAC)
- [x] **Phase 3**: Frontend foundation (Next.js, design system, auth, participant dashboard)
- [x] **Phase 4**: Competition management
- [x] **Phase 5**: Problems and persistent timers (admin problem editor, ordered workspace, 5-minute timers)
- [x] **Phase 6**: Dynamic scoring & concurrency guards (exactly-once awards, tie-break ranking)
- [ ] **Phase 7**: Isolated code judge (7 languages)
- [ ] **Phase 8**: Live leaderboard (WebSockets + polling fallback)
- [ ] **Phase 9**: Anti-cheat monitoring & audit logs
- [ ] **Phase 10**: End-to-end tests, security/performance review, deployment guide
